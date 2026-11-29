import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import handler from "../../api/trumpet-guests.js";
import { signToken } from "../../api/_lib/auth.js";

const ENV = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service", SESSION_SECRET: "secret" };
const USERS = {
  1: { id: 1, name: "Admin", sys_role: "admin", sys_roles: ["admin"], church: "", churches: [], ga_ids: [] },
  2: { id: 2, name: "Líder", sys_role: "ga_leader", sys_roles: ["ga_leader"], church: "Newark", churches: [], ga_ids: ["GA1"] },
  3: { id: 3, name: "Sem GA", sys_role: "ga_leader", sys_roles: ["ga_leader"], church: "Newark", churches: [], ga_ids: [] },
  4: { id: 4, name: "Sec", sys_role: "clerk", sys_roles: ["clerk"], church: "Newark", churches: [], ga_ids: [] },
  5: { id: 5, name: "Sec Geral", sys_role: "clerk", sys_roles: ["clerk"], church: "Newark", churches: ["*"], ga_ids: [] },
  6: { id: 6, name: "Pr", sys_role: "pastor", sys_roles: ["pastor"], church: "", churches: [], ga_ids: [] },
  7: { id: 7, name: "Líder 2 GAs", sys_role: "ga_leader", sys_roles: ["ga_leader"], church: "Newark", churches: [], ga_ids: ["GA1", "GA3"] },
};
const GAS = [
  { id: "GA1", name: "GA Central", church: "Newark, NJ - EUA" },
  { id: "GA2", name: "GA Norte", church: "Newark, NJ - EUA" },
  { id: "GA3", name: "GA Kearny", church: "Kearny, NJ - EUA" },
];
const G1 = { id: "11111111-1111-1111-1111-111111111111", year: 2026, church: "Newark, NJ - EUA", ga_id: "GA1", name: "Rita", phone: "9735550101", email: null, invited_by_member_id: null, attended_at: null, notes: null, created_at: "c", updated_at: "u" };
const G2 = { ...G1, id: "22222222-2222-2222-2222-222222222222", ga_id: "GA2", name: "Beto" };

function fakeDb({ guests = [G1, G2], editions = [], links = [] } = {}) {
  const calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url, opts = {}) => {
    const path = decodeURIComponent(url.replace("https://db.test/rest/v1/", ""));
    const method = opts.method || "GET";
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    calls.push({ path, method, body });
    let out = [];
    const id = Number((path.match(/^app_users\?id=eq\.(\d+)/) || [])[1]);
    if (path.startsWith("app_users?")) out = USERS[id] ? [USERS[id]] : [];
    else if (path.startsWith("assistance_groups?")) out = GAS;
    else if (path.startsWith("trumpet_guests?") && method === "GET" && path.includes("year=in.(")) {
      out = [
        { year: 2026, church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", attended_at: null, created_at: "2026-11-07T15:00:00Z" },
        { year: 2025, church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", attended_at: "t", created_at: "2025-11-07T15:00:00Z" },
      ];
    }
    else if (path.startsWith("trumpet_guests?") && method === "GET") {
      const one = path.match(/id=eq\.([0-9a-f-]+)/);
      const inGa = path.match(/ga_id=in\.\(([^)]*)\)/);
      const eqGa = path.match(/ga_id=eq\.([^&]+)/);
      out = guests.filter((g) => (!one || g.id === one[1]) && (!inGa || inGa[1].split(",").includes(g.ga_id)) && (!eqGa || g.ga_id === eqGa[1]));
    } else if (path.startsWith("trumpet_guests") && method === "POST") out = [{ ...G1, ...body, id: "33333333-3333-3333-3333-333333333333" }];
    else if (path.startsWith("trumpet_guests?") && method === "PATCH") {
      const one = path.match(/id=eq\.([0-9a-f-]+)/)[1];
      const g = guests.find((x) => x.id === one);
      out = g ? [{ ...g, ...body }] : [];
    } else if (path.startsWith("trumpet_guests?") && method === "DELETE") {
      const one = path.match(/id=eq\.([0-9a-f-]+)/)[1];
      out = guests.filter((x) => x.id === one).map((x) => ({ id: x.id }));
    }
    else if (path.startsWith("trumpet_goals?") && method === "GET") out = [{ church: "", goal: 50 }];
    else if (path.startsWith("trumpet_goals") && method === "POST") out = [body];
    else if (path.startsWith("trumpet_goals?") && method === "DELETE") out = [{ year: 2026 }];
    else if (path.startsWith("members?")) out = [{ id: "M1", name: "Ana" }];
    else if (path.startsWith("trumpet_share_links?") && method === "GET") {
      const tok = path.match(/token=eq\.([^&]+)/);
      out = tok ? links.filter((l) => l.token === tok[1]) : links.filter((l) => path.includes(`ga_id=eq.${l.ga_id}`));
    }
    else if (path.startsWith("trumpet_share_links") && method === "POST") out = [{ token: body.token, created_at: body.created_at }];
    else if (path.startsWith("trumpet_share_links?") && method === "DELETE") out = [];
    else if (path.startsWith("trumpet_editions?") && method === "GET") out = editions;
    else if (path.startsWith("trumpet_editions") && method === "POST") out = [body];
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
  }));
  return calls;
}

function call(body, as = 1) {
  const t = signToken({ sub: String(as) }, "secret", 3600);
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  return handler({ method: "POST", body, headers: { authorization: `Bearer ${t}` } }, res).then(() => res);
}
const auditOf = (calls) => calls.filter((c) => c.path === "audit_log").map((c) => c.body);

beforeEach(() => { for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("/api/trumpet-guests", () => {
  it("rejects callers with no token", async () => {
    fakeDb();
    const res = { statusCode: 0, status(c) { this.statusCode = c; return this; }, json() { return this; } };
    await handler({ method: "POST", body: { action: "list", year: 2026 }, headers: {} }, res);
    expect(res.statusCode).toBe(401);
  });

  it("lists only the GA leader's GAs", async () => {
    fakeDb();
    const res = await call({ action: "list", year: 2026 }, 2);
    expect(res.statusCode).toBe(200);
    expect(res.body.guests.map((g) => g.name)).toEqual(["Rita"]);
    expect(res.body.guests[0]).toMatchObject({ gaId: "GA1", phone: "9735550101" });
  });

  it("a GA leader with no GAs gets an empty list without querying guests", async () => {
    const calls = fakeDb();
    const res = await call({ action: "list", year: 2026 }, 3);
    expect(res.body.guests).toEqual([]);
    expect(calls.some((c) => c.path.startsWith("trumpet_guests"))).toBe(false);
  });

  it("staff never get the list: clerk, pastor and admin get [] without reading guests", async () => {
    for (const as of [4, 5, 6, 1]) {
      const calls = fakeDb();
      const res = await call({ action: "list", year: 2026 }, as);
      expect(res.body.guests).toEqual([]);
      expect(calls.some((c) => c.path.startsWith("trumpet_guests"))).toBe(false);
    }
  });

  it("staff cannot add guests", async () => {
    fakeDb();
    expect((await call({ action: "create", year: 2026, gaId: "GA1", name: "X", phone: "9735550101" }, 4)).statusCode).toBe(403);
    expect((await call({ action: "create", year: 2026, gaId: "GA1", name: "X", phone: "9735550101" }, 1)).statusCode).toBe(403);
  });

  it("rejects a bad year", async () => {
    fakeDb();
    expect((await call({ action: "list", year: "x" })).statusCode).toBe(400);
  });

  it("creates in scope, copies the church from the GA and audits without contact values or the guest's name", async () => {
    const calls = fakeDb();
    const res = await call({ action: "create", year: 2026, gaId: "GA1", name: "Nova", phone: "9735550199", email: "n@x.com" }, 2);
    expect(res.statusCode).toBe(200);
    const insert = calls.find((c) => c.path.startsWith("trumpet_guests") && c.method === "POST");
    expect(insert.body).toMatchObject({ year: 2026, ga_id: "GA1", church: "Newark, NJ - EUA", name: "Nova", created_by: "Líder" });
    const audit = JSON.stringify(auditOf(calls));
    expect(audit).toContain("trumpet_guest_created");
    expect(audit).not.toContain("9735550199");
    expect(audit).not.toContain("n@x.com");
    expect(audit).not.toContain("Nova");
  });

  it("forbids creating in a GA outside scope", async () => {
    fakeDb();
    expect((await call({ action: "create", year: 2026, gaId: "GA2", name: "X", phone: "9735550101" }, 2)).statusCode).toBe(403);
  });

  it("returns 400 on an invalid phone", async () => {
    fakeDb();
    const res = await call({ action: "create", year: 2026, gaId: "GA1", name: "X", phone: "abc" }, 2);
    expect(res).toMatchObject({ statusCode: 400, body: { error: "invalid_phone" } });
  });

  it("forbids moving a guest to a GA outside scope, and rewrites church when moving inside", async () => {
    fakeDb();
    expect((await call({ action: "update", id: G1.id, gaId: "GA3", name: "Rita", phone: "9735550101" }, 2)).statusCode).toBe(403);
    const calls = fakeDb();
    await call({ action: "update", id: G1.id, gaId: "GA3", name: "Rita", phone: "9735550101" }, 7);
    const patch = calls.find((c) => c.method === "PATCH");
    expect(patch.body).toMatchObject({ ga_id: "GA3", church: "Kearny, NJ - EUA" });
  });

  it("forbids touching a guest of another GA", async () => {
    fakeDb();
    expect((await call({ action: "attend", id: G2.id, attended: true }, 2)).statusCode).toBe(403);
  });

  it("marks and clears attendance", async () => {
    const calls = fakeDb();
    const res = await call({ action: "attend", id: G1.id, attended: true }, 2);
    expect(res.body.guest.attendedAt).toBeTruthy();
    await call({ action: "attend", id: G1.id, attended: false }, 2);
    expect(calls.filter((c) => c.method === "PATCH").map((c) => c.body.attended_at === null)).toEqual([false, true]);
  });

  it("404 when the guest does not exist", async () => {
    fakeDb({ guests: [] });
    expect((await call({ action: "delete", id: G1.id }, 2)).statusCode).toBe(404);
  });

  it("deletes in scope", async () => {
    fakeDb();
    expect((await call({ action: "delete", id: G1.id }, 2)).body).toEqual({ ok: true });
  });

  it("pages past PostgREST's 1000-row cap", async () => {
    const many = Array.from({ length: 1001 }, (_, i) => ({ ...G1, id: `${String(i).padStart(8, "0")}-1111-1111-1111-111111111111`, name: `G${i}` }));
    const calls = fakeDb({ guests: many });
    // the fake ignores limit/offset, so make it honour them for this test
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      const r = await base(url, opts);
      const m = decodeURIComponent(url).match(/limit=(\d+)&offset=(\d+)/);
      if (!m) return r;
      const all = JSON.parse(await r.text());
      return { ok: true, status: 200, text: async () => JSON.stringify(all.slice(Number(m[2]), Number(m[2]) + Number(m[1]))) };
    }));
    const res = await call({ action: "list", year: 2026 }, 2);
    expect(res.body.guests).toHaveLength(1001);
    expect(calls.filter((c) => c.path.startsWith("trumpet_guests?")).length).toBe(2);
  });
});

describe("/api/trumpet-guests goals and stats", () => {
  it("stats (the dashboard) is for admin, pastor and the Secretaria — not for GA leaders", async () => {
    fakeDb();
    expect((await call({ action: "stats", year: 2026 }, 2)).statusCode).toBe(403);
    expect((await call({ action: "stats", year: 2026 }, 4)).statusCode).toBe(200);
  });

  it("the Secretaria's dashboard covers only their church's GAs and opens on it; admin may filter by church", async () => {
    let calls = fakeDb();
    const sec = await call({ action: "stats", year: 2026 }, 4);
    expect(sec.body.stats).toMatchObject({ church: "Newark, NJ - EUA", churches: ["Newark, NJ - EUA"] });
    let read = calls.find((c) => c.path.includes("year=in.("));
    expect(read.path).toMatch(/ga_id=in\.\(GA1,GA2\)/);
    expect(read.path).toMatch(/church=eq\.Newark, NJ - EUA/);
    expect(await call({ action: "stats", year: 2026, church: "Kearny, NJ - EUA" }, 4)).toMatchObject({ statusCode: 403, body: { error: "forbidden" } });

    calls = fakeDb();
    const all = await call({ action: "stats", year: 2026 }, 1);
    expect(all.body.stats).toMatchObject({ church: "", churches: ["Kearny, NJ - EUA", "Newark, NJ - EUA"], goal: 50 });
    read = calls.find((c) => c.path.includes("year=in.("));
    expect(read.path).not.toMatch(/ga_id=in|church=eq/);
    calls = fakeDb();
    const one = await call({ action: "stats", year: 2026, church: "Kearny, NJ - EUA" }, 6);
    expect(one.body.stats.church).toBe("Kearny, NJ - EUA");
    expect(calls.find((c) => c.path.includes("year=in.(")).path).toMatch(/church=eq\.Kearny, NJ - EUA/);
  });

  it("stats aggregates this year and last year, with names but no contacts", async () => {
    const calls = fakeDb();
    const res = await call({ action: "stats", year: 2026 }, 1);
    expect(res.statusCode).toBe(200);
    expect(res.body.stats).toMatchObject({ invited: 1, goal: 50, prev: { invited: 1, attended: 1 }, topInviters: [{ name: "Ana", invited: 1 }] });
    const read = calls.find((c) => c.path.includes("year=in.("));
    expect(read.path).not.toMatch(/phone|email|name/);
  });

  it("goals are readable in scope; setGoal is admin / pastor only", async () => {
    fakeDb();
    expect((await call({ action: "goals", year: 2026 }, 2)).body).toEqual({ goals: [{ church: "", goal: 50 }] });
    expect((await call({ action: "goals", year: 2026 }, 3)).body).toEqual({ goals: [] });
    expect((await call({ action: "setGoal", year: 2026, church: "", goal: 80 }, 4)).statusCode).toBe(403);
  });

  it("setGoal upserts, and 0 removes the goal", async () => {
    const calls = fakeDb();
    expect((await call({ action: "setGoal", year: 2026, church: "", goal: 80 }, 1)).body).toEqual({ ok: true });
    expect(calls.find((c) => c.path.startsWith("trumpet_goals") && c.method === "POST").body).toMatchObject({ year: 2026, church: "", goal: 80 });
    await call({ action: "setGoal", year: 2026, church: "", goal: 0 }, 1);
    expect(calls.some((c) => c.path.startsWith("trumpet_goals?") && c.method === "DELETE")).toBe(true);
  });

  it("setGoal rejects a negative or fractional goal", async () => {
    fakeDb();
    expect((await call({ action: "setGoal", year: 2026, church: "", goal: -1 }, 1)).body).toEqual({ error: "invalid_goal" });
    expect((await call({ action: "setGoal", year: 2026, church: "", goal: 1.5 }, 1)).body).toEqual({ error: "invalid_goal" });
  });
});

describe("/api/trumpet-guests summary and motivos", () => {
  it("summary gives numbers in scope, never guest names or contacts", async () => {
    const calls = fakeDb({ guests: [{ ...G1, invited_by_member_id: "M1" }, G2] });
    const res = await call({ action: "summary", year: 2026 }, 4);
    expect(res.statusCode).toBe(200);
    expect(res.body.summary).toMatchObject({ invited: 2 });
    expect(res.body.summary.churches.map((c) => c.church)).toEqual(["Newark, NJ - EUA"]);
    expect(JSON.stringify(res.body)).not.toMatch(/Rita|Beto|9735550101/);
    const read = calls.find((c) => c.path.startsWith("trumpet_guests?"));
    expect(read.path).not.toMatch(/phone|email|name/);
  });

  it("a clerk with \"*\" gets every church; a GA leader only their GA", async () => {
    fakeDb();
    const all = await call({ action: "summary", year: 2026 }, 5);
    expect(all.body.summary.churches.map((c) => c.church).sort()).toEqual(["Kearny, NJ - EUA", "Newark, NJ - EUA"]);
    const own = await call({ action: "summary", year: 2026 }, 2);
    expect(own.body.summary.churches[0].gas.map((g) => g.gaId)).toEqual(["GA1"]);
  });

  it("no scope: empty summary without reading guests", async () => {
    const calls = fakeDb();
    const res = await call({ action: "summary", year: 2026 }, 3);
    expect(res.body.summary).toMatchObject({ invited: 0, churches: [] });
    expect(calls.some((c) => c.path.startsWith("trumpet_guests"))).toBe(false);
  });

  it("edition returns the motivos, or empty strings when none", async () => {
    fakeDb();
    expect((await call({ action: "edition", year: 2026 }, 4)).body).toEqual({ edition: { reasons: "", reasonsEn: "", selfOpen: false } });
    fakeDb({ editions: [{ reasons: "# Motivo", reasons_en: "# Reason" }] });
    expect((await call({ action: "edition", year: 2026 }, 2)).body).toEqual({ edition: { reasons: "# Motivo", reasonsEn: "# Reason", selfOpen: false } });
  });

  it("setEdition is pastor / admin only, upserts and caps the length", async () => {
    fakeDb();
    expect((await call({ action: "setEdition", year: 2026, reasons: "x" }, 4)).statusCode).toBe(403);
    const calls = fakeDb();
    expect((await call({ action: "setEdition", year: 2026, reasons: "Orar", reasonsEn: "Pray" }, 6)).body).toEqual({ ok: true });
    expect(calls.find((c) => c.path.startsWith("trumpet_editions") && c.method === "POST").body).toMatchObject({ year: 2026, reasons: "Orar", reasons_en: "Pray" });
    expect((await call({ action: "setEdition", year: 2026, reasons: "x".repeat(4001) }, 6)).body).toEqual({ error: "invalid_reasons" });
  });

  it("pages over a unique order (ties broken by id) so no row repeats or goes missing", async () => {
    let calls = fakeDb();
    await call({ action: "list", year: 2026 }, 2);
    expect(calls.find((c) => c.path.startsWith("trumpet_guests?")).path).toMatch(/order=name,id&/);
    calls = fakeDb();
    await call({ action: "summary", year: 2026 }, 1);
    expect(calls.find((c) => c.path.startsWith("trumpet_guests?")).path).toMatch(/order=ga_id,id&/);
    calls = fakeDb();
    await call({ action: "stats", year: 2026 }, 1);
    expect(calls.find((c) => c.path.startsWith("trumpet_guests?")).path).toMatch(/order=created_at,id&/);
  });
});

describe("/api/trumpet-guests import", () => {
  const row = (over = {}) => ({ gaId: "GA1", name: "Nova", phone: "(973) 555-0110", email: "", invitedByMemberId: "", notes: "", ...over });

  it("inserts the GA leader's rows in one request, skipping guests already on file and repeats", async () => {
    const calls = fakeDb();
    const res = await call({ action: "import", year: 2026, guests: [row(), row({ name: "rita", phone: "+1 973 555 0101" }), row({ name: "NOVA" })] }, 2);
    expect(res.statusCode).toBe(200);
    expect(res.body.skipped).toBe(2);
    const inserts = calls.filter((c) => c.path.startsWith("trumpet_guests") && c.method === "POST");
    expect(inserts).toHaveLength(1);
    expect(inserts[0].body).toEqual([expect.objectContaining({ name: "Nova", ga_id: "GA1", year: 2026, church: "Newark, NJ - EUA", created_by: "Líder" })]);
  });

  it("audits counts per GA, never names or phones", async () => {
    const calls = fakeDb();
    await call({ action: "import", year: 2026, guests: [row()] }, 2);
    const [entry] = auditOf(calls);
    expect(entry).toMatchObject({ action: "trumpet_guests_imported", details: { year: 2026, count: 1 } });
    expect(JSON.stringify(entry)).not.toMatch(/Nova|555/);
  });

  it("rejects the whole batch when one row is outside the leader's GAs or invalid", async () => {
    let calls = fakeDb();
    let res = await call({ action: "import", year: 2026, guests: [row(), row({ gaId: "GA2" })] }, 2);
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: "forbidden", row: 1 });
    expect(calls.some((c) => c.method === "POST" && c.path.startsWith("trumpet_guests"))).toBe(false);

    calls = fakeDb();
    res = await call({ action: "import", year: 2026, guests: [row({ phone: "12" })] }, 2);
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "invalid_phone", row: 0 });
    expect(calls.some((c) => c.method === "POST" && c.path.startsWith("trumpet_guests"))).toBe(false);
  });

  it("staff without a GA list can't import; empty or oversized batches are refused", async () => {
    fakeDb();
    expect((await call({ action: "import", year: 2026, guests: [row()] }, 1)).statusCode).toBe(403);
    expect((await call({ action: "import", year: 2026, guests: [] }, 2)).body.error).toBe("invalid_import");
    const many = Array.from({ length: 501 }, (_, i) => row({ name: `G${i}` }));
    expect((await call({ action: "import", year: 2026, guests: many }, 2)).body.error).toBe("invalid_import");
  });

  it("returns nothing new when every row is already on file", async () => {
    const calls = fakeDb();
    const res = await call({ action: "import", year: 2026, guests: [row({ name: "Rita", phone: "9735550101" })] }, 2);
    expect(res.body).toEqual({ guests: [], skipped: 1 });
    expect(calls.some((c) => c.method === "POST" && c.path.startsWith("trumpet_guests"))).toBe(false);
  });
});

describe("/api/trumpet-guests without a phone", () => {
  it("create and import save a guest with no phone as null", async () => {
    let calls = fakeDb();
    let res = await call({ action: "create", year: 2026, gaId: "GA1", name: "Sem fone" }, 2);
    expect(res.statusCode).toBe(200);
    expect(calls.find((c) => c.method === "POST" && c.path.startsWith("trumpet_guests")).body).toMatchObject({ name: "Sem fone", phone: null });
    calls = fakeDb();
    res = await call({ action: "import", year: 2026, guests: [{ gaId: "GA1", name: "Sem fone" }] }, 2);
    expect(res.statusCode).toBe(200);
    expect(calls.find((c) => c.method === "POST" && c.path.startsWith("trumpet_guests")).body).toEqual([expect.objectContaining({ name: "Sem fone", phone: null })]);
  });
});

describe("/api/trumpet-guests shareable link (migration 057)", () => {
  const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWx";
  const LINK = { year: 2026, ga_id: "GA1", token: TOKEN, created_at: "2026-11-22T12:00:00Z" };

  it("the public page needs no sign-in and gets names, inviter and attendance only", async () => {
    const calls = fakeDb({ guests: [{ ...G1, invited_by_member_id: "M1", email: "r@x.com", notes: "secret", attended_at: "t" }, G2], links: [LINK] });
    const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await handler({ method: "POST", body: { action: "shared", token: TOKEN }, headers: {} }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.list).toEqual({ year: 2026, ga: "GA Central", church: "Newark, NJ - EUA", guests: [{ name: "Rita", invitedBy: "Ana", status: "in_person", attended: true }] });
    expect(JSON.stringify(res.body)).not.toMatch(/9735550101|r@x\.com|secret/);
    expect(calls.some((c) => c.path.startsWith("app_users"))).toBe(false);
  });

  it("an unknown, turned-off or malformed token is 404", async () => {
    fakeDb({ links: [] });
    for (const token of ["ZZZZZZZZZZZZZZZZZZZZZZZZ", "short", "bad token with spaces!!", undefined]) {
      const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
      await handler({ method: "POST", body: { action: "shared", token }, headers: {} }, res);
      expect(res.statusCode).toBe(404);
      expect(res.body.error).toBe("link_not_found");
    }
  });

  it("only the GA's leader gets, creates or turns off the link; each change is audited", async () => {
    fakeDb({ links: [LINK] });
    expect((await call({ action: "shareGet", year: 2026, gaId: "GA1" }, 2)).body.link).toEqual({ token: TOKEN, createdAt: LINK.created_at });
    expect((await call({ action: "shareGet", year: 2026, gaId: "GA2" }, 2)).statusCode).toBe(403);
    expect((await call({ action: "shareCreate", year: 2026, gaId: "GA1" }, 4)).statusCode).toBe(403); // secretary: numbers only
    expect((await call({ action: "shareCreate", year: 2026, gaId: "GA1" }, 1)).statusCode).toBe(403); // admin has no GA list

    const calls = fakeDb({ links: [LINK] });
    const created = await call({ action: "shareCreate", year: 2026, gaId: "GA1" }, 2);
    expect(created.body.link.token).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(created.body.link.token).not.toBe(TOKEN);
    const upsert = calls.find((c) => c.path.startsWith("trumpet_share_links") && c.method === "POST");
    expect(upsert.path).toContain("on_conflict=year,ga_id");
    expect(upsert.body).toMatchObject({ year: 2026, ga_id: "GA1", created_by: "Líder" });

    const off = await call({ action: "shareRevoke", year: 2026, gaId: "GA1" }, 2);
    expect(off.body).toEqual({ ok: true });
    expect(calls.some((c) => c.method === "DELETE" && c.path.startsWith("trumpet_share_links?year=eq.2026&ga_id=eq.GA1"))).toBe(true);
    expect(auditOf(calls).map((a) => a.action)).toEqual(["trumpet_share_link_created", "trumpet_share_link_revoked"]);
    expect(JSON.stringify(auditOf(calls))).not.toContain(created.body.link.token);
  });
});

describe("/api/trumpet-guests guest status (migration 058)", () => {
  const patchOf = (calls) => calls.find((c) => c.method === "PATCH" && c.path.startsWith("trumpet_guests?")).body;

  it("sets the status; joining (in person / Zoom / YouTube) stamps attended_at, other statuses clear it", async () => {
    let calls = fakeDb();
    const zoom = await call({ action: "status", id: G1.id, status: "zoom" }, 2);
    expect(zoom.statusCode).toBe(200);
    expect(patchOf(calls)).toMatchObject({ status: "zoom", updated_by: "Líder" });
    expect(patchOf(calls).attended_at).toEqual(expect.any(String));
    expect(auditOf(calls)[0]).toMatchObject({ action: "trumpet_guest_status", details: { from: "invited", to: "zoom" } });

    calls = fakeDb({ guests: [{ ...G1, status: "in_person", attended_at: "2026-11-20T00:00:00Z" }] });
    await call({ action: "status", id: G1.id, status: "youtube" }, 2);
    expect(patchOf(calls)).toMatchObject({ status: "youtube", attended_at: "2026-11-20T00:00:00Z" }); // first join kept

    calls = fakeDb({ guests: [{ ...G1, status: "in_person", attended_at: "t" }] });
    await call({ action: "status", id: G1.id, status: "confirmed" }, 2);
    expect(patchOf(calls)).toMatchObject({ status: "confirmed", attended_at: null });
  });

  it("rejects an unknown status and another GA's guest; the older attend form still works", async () => {
    fakeDb();
    expect((await call({ action: "status", id: G1.id, status: "maybe" }, 2)).body.error).toBe("invalid_status");
    expect((await call({ action: "status", id: G2.id, status: "zoom" }, 2)).statusCode).toBe(403);
    const calls = fakeDb();
    await call({ action: "attend", id: G1.id, attended: true }, 2);
    expect(patchOf(calls)).toMatchObject({ status: "in_person" });
  });
});
