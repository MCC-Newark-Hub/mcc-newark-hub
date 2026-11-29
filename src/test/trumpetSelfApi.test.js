import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import handler from "../../api/trumpet-guests.js";
import { signToken } from "../../api/_lib/auth.js";

// The members' page (/trombetas/convidar, migration 059): no sign-in. A member finds their own name, sees their GA and
// its leader, and adds guests. Those guests wait as "a confirmar" (pending) until the GA's leader confirms them, and
// only confirmed guests count anywhere. The page only works while pastor / admin have it open for the year.
const ENV = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service", SESSION_SECRET: "secret" };
const YEAR = Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }).slice(0, 4));
const USERS = {
  1: { id: 1, name: "Admin", sys_role: "admin", sys_roles: ["admin"], church: "", churches: [], ga_ids: [] },
  2: { id: 2, name: "Líder", sys_role: "ga_leader", sys_roles: ["ga_leader"], church: "Newark", churches: [], ga_ids: ["GA1"] },
  4: { id: 4, name: "Sec", sys_role: "clerk", sys_roles: ["clerk"], church: "Newark", churches: [], ga_ids: [] },
};
const GAS = [
  { id: "GA1", name: "GA Central", church: "Newark, NJ - EUA", leader_id: "L1" },
  { id: "GA3", name: "GA Kearny", church: "Kearny, NJ - EUA", leader_id: null },
];
const MEMBERS = {
  M1: { id: "M1", name: "Ana Souza", church: "Newark, NJ - EUA", ga_id: "GA1" },
  M2: { id: "M2", name: "Sem Grupo", church: "Newark, NJ - EUA", ga_id: null },
  L1: { id: "L1", name: "Carlos Lima", church: "Newark, NJ - EUA", ga_id: "GA1" },
};
const PENDING = { id: "44444444-4444-4444-4444-444444444444", year: YEAR, church: "Newark, NJ - EUA", ga_id: "GA1", name: "Visita", phone: null, email: null, invited_by_member_id: "M1", attended_at: null, notes: null, status: "invited", pending: true, created_at: "c", updated_at: "u" };
const CONFIRMED = { ...PENDING, id: "55555555-5555-5555-5555-555555555555", name: "Rita", phone: "9735550101", pending: false };

function fakeDb({ open = true, guests = [CONFIRMED, PENDING], memberPending = 0, keyRecent = 0 } = {}) {
  const calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url, opts = {}) => {
    const path = decodeURIComponent(url.replace("https://db.test/rest/v1/", ""));
    const method = opts.method || "GET";
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    calls.push({ path, method, body });
    let out = [];
    if (path.startsWith("app_users?")) {
      const id = Number((path.match(/^app_users\?id=eq\.(\d+)/) || [])[1]);
      out = USERS[id] ? [USERS[id]] : [];
    } else if (path.startsWith("trumpet_editions?") && method === "GET") out = [{ self_open: open, reasons: "Orar", reasons_en: "Pray" }];
    else if (path.startsWith("trumpet_editions") && method === "POST") out = [body];
    else if (path.startsWith("rpc/census_member_search")) out = [{ id: "M1", name: "Ana Souza" }];
    else if (path.startsWith("members?")) {
      const one = path.match(/id=eq\.([^&]+)/);
      out = one ? (MEMBERS[one[1]] ? [MEMBERS[one[1]]] : []) : Object.values(MEMBERS);
    } else if (path.startsWith("assistance_groups?")) {
      const one = path.match(/id=eq\.([^&]+)/);
      out = one ? GAS.filter((g) => g.id === one[1]) : GAS;
    } else if (path.startsWith("trumpet_guests?") && method === "GET" && path.includes("submit_key=eq.")) out = Array.from({ length: keyRecent }, (_, i) => ({ id: String(i) }));
    else if (path.startsWith("trumpet_guests?") && method === "GET" && path.includes("pending=is.true") && path.includes("invited_by_member_id=eq.")) out = Array.from({ length: memberPending }, (_, i) => ({ id: String(i) }));
    else if (path.startsWith("trumpet_guests?") && method === "GET") {
      const one = path.match(/[?&]id=eq\.([0-9a-f-]+)/);
      const by = path.match(/invited_by_member_id=eq\.([^&]+)/);
      out = guests.filter((g) => (!one || g.id === one[1]) && (!by || g.invited_by_member_id === by[1]));
      if (path.includes("pending=is.false")) out = out.filter((g) => !g.pending);
    } else if (path.startsWith("trumpet_guests") && method === "POST") out = (Array.isArray(body) ? body : [body]).map((b, i) => ({ ...PENDING, ...b, id: `6666666${i}-6666-6666-6666-666666666666` }));
    else if (path.startsWith("trumpet_guests?") && method === "PATCH") {
      const one = path.match(/id=eq\.([0-9a-f-]+)/)[1];
      const g = guests.find((x) => x.id === one);
      out = g ? [{ ...g, ...body }] : [];
    } else if (path.startsWith("trumpet_guests?") && method === "DELETE") {
      const one = path.match(/id=eq\.([0-9a-f-]+)/)[1];
      out = guests.filter((x) => x.id === one).map((x) => ({ id: x.id }));
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
  }));
  return calls;
}

const resOf = () => ({ statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, setHeader() {} });
function pub(body, ip = "203.0.113.7") {
  const res = resOf();
  return handler({ method: "POST", body, headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } }, res).then(() => res);
}
function call(body, as = 1) {
  const res = resOf();
  return handler({ method: "POST", body, headers: { authorization: `Bearer ${signToken({ sub: String(as) }, "secret", 3600)}` } }, res).then(() => res);
}
const inserts = (calls) => calls.filter((c) => c.path.startsWith("trumpet_guests") && c.method === "POST");

beforeEach(() => { for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("members' page (no sign-in)", () => {
  it("says whether the page is open this year, with the churches and the motivos", async () => {
    fakeDb();
    const res = await pub({ action: "selfInfo" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ info: { open: true, year: YEAR, churches: ["Kearny, NJ - EUA", "Newark, NJ - EUA"], reasons: "Orar", reasonsEn: "Pray" } });
    fakeDb({ open: false });
    expect((await pub({ action: "selfInfo" })).body.info).toMatchObject({ open: false, churches: [] });
  });

  it("searches names only while open, and with at least 3 letters", async () => {
    let calls = fakeDb();
    expect((await pub({ action: "selfSearch", church: "Newark, NJ - EUA", q: "an" })).body).toEqual({ members: [] });
    expect(calls.some((c) => c.path.startsWith("rpc/"))).toBe(false);
    expect((await pub({ action: "selfSearch", church: "Newark, NJ - EUA", q: "ana" })).body).toEqual({ members: [{ id: "M1", name: "Ana Souza" }] });
    expect(calls.find((c) => c.path.startsWith("rpc/census_member_search")).body).toEqual({ p_church: "Newark, NJ - EUA", p_query: "ana" });
    calls = fakeDb({ open: false });
    expect(await pub({ action: "selfSearch", church: "Newark, NJ - EUA", q: "ana" })).toMatchObject({ statusCode: 403, body: { error: "self_closed" } });
    expect(calls.some((c) => c.path.startsWith("rpc/"))).toBe(false);
  });

  it("picking a name shows the member's GA and its leader; a member with no GA is told so", async () => {
    fakeDb();
    expect((await pub({ action: "selfPick", memberId: "M1" })).body).toEqual({ pick: { member: { id: "M1", name: "Ana Souza" }, ga: { id: "GA1", name: "GA Central" }, leader: "Carlos Lima" } });
    expect(await pub({ action: "selfPick", memberId: "M2" })).toMatchObject({ statusCode: 409, body: { error: "no_ga" } });
    expect(await pub({ action: "selfPick", memberId: "NOPE" })).toMatchObject({ statusCode: 404, body: { error: "member_not_found" } });
    expect(await pub({ action: "selfPick", memberId: "x)y" })).toMatchObject({ statusCode: 404 });
  });

  it("adds guests as pending, invited by the member, in the member's GA; repeats and guests on file are skipped", async () => {
    const calls = fakeDb();
    const res = await pub({ action: "selfSubmit", memberId: "M1", guests: [
      { name: "Nova Pessoa", phone: "(973) 555-0199", email: "" },
      { name: "nova pessoa", phone: "973-555-0199" },
      { name: "Rita", phone: "9735550101" },
      { name: "Sem Fone" },
    ] });
    expect(res).toMatchObject({ statusCode: 200, body: { added: 2, skipped: 2 } });
    const rows = inserts(calls)[0].body;
    expect(rows.map((r) => r.name)).toEqual(["Nova Pessoa", "Sem Fone"]);
    for (const r of rows) {
      expect(r).toMatchObject({ year: YEAR, ga_id: "GA1", church: "Newark, NJ - EUA", invited_by_member_id: "M1", pending: true, created_by: "self:Ana Souza", notes: null });
      expect(r.submit_key).toMatch(/^[0-9a-f]{32}$/);
      expect(r).not.toHaveProperty("status");
    }
    const audit = calls.find((c) => c.path === "audit_log").body;
    expect(audit).toMatchObject({ action: "trumpet_guests_self_added", actor_name: "Ana Souza", entity_label: "GA Central", details: { year: YEAR, count: 2 } });
    expect(JSON.stringify(audit)).not.toMatch(/Nova|555/);
  });

  it("the same device gets the same key, another device another one; the raw IP is never stored", async () => {
    let calls = fakeDb();
    await pub({ action: "selfSubmit", memberId: "M1", guests: [{ name: "Um" }] }, "203.0.113.7");
    const k1 = inserts(calls)[0].body[0].submit_key;
    calls = fakeDb();
    await pub({ action: "selfSubmit", memberId: "M1", guests: [{ name: "Dois" }] }, "203.0.113.7");
    expect(inserts(calls)[0].body[0].submit_key).toBe(k1);
    calls = fakeDb();
    await pub({ action: "selfSubmit", memberId: "M1", guests: [{ name: "Três" }] }, "198.51.100.2");
    expect(inserts(calls)[0].body[0].submit_key).not.toBe(k1);
    expect(JSON.stringify(calls)).not.toMatch(/203\.0\.113\.7|198\.51/);
  });

  it("refuses when closed, an invalid row (saying which), an empty or oversized batch, or a member with no GA", async () => {
    let calls = fakeDb({ open: false });
    expect(await pub({ action: "selfSubmit", memberId: "M1", guests: [{ name: "X" }] })).toMatchObject({ statusCode: 403, body: { error: "self_closed" } });
    expect(inserts(calls)).toEqual([]);
    calls = fakeDb();
    expect(await pub({ action: "selfSubmit", memberId: "M1", guests: [{ name: "Ok" }, { name: "Fone", phone: "12" }] })).toMatchObject({ statusCode: 400, body: { error: "invalid_phone", row: 1 } });
    expect(await pub({ action: "selfSubmit", memberId: "M1", guests: [{ name: " " }] })).toMatchObject({ statusCode: 400, body: { error: "invalid_name", row: 0 } });
    expect(await pub({ action: "selfSubmit", memberId: "M1", guests: [] })).toMatchObject({ statusCode: 400, body: { error: "invalid_self" } });
    expect(await pub({ action: "selfSubmit", memberId: "M1", guests: Array.from({ length: 11 }, (_, i) => ({ name: `P${i}` })) })).toMatchObject({ statusCode: 400, body: { error: "invalid_self" } });
    expect(await pub({ action: "selfSubmit", memberId: "M2", guests: [{ name: "X" }] })).toMatchObject({ statusCode: 409, body: { error: "no_ga" } });
    expect(inserts(calls)).toEqual([]);
  });

  it("limits how many guests wait per member, and how many one device sends in a day", async () => {
    let calls = fakeDb({ memberPending: 38 });
    expect(await pub({ action: "selfSubmit", memberId: "M1", guests: [{ name: "A" }, { name: "B" }, { name: "C" }] })).toMatchObject({ statusCode: 429, body: { error: "too_many" } });
    expect(inserts(calls)).toEqual([]);
    calls = fakeDb({ keyRecent: 59 });
    expect(await pub({ action: "selfSubmit", memberId: "M1", guests: [{ name: "A" }, { name: "B" }] })).toMatchObject({ statusCode: 429, body: { error: "too_many" } });
    expect(inserts(calls)).toEqual([]);
    calls = fakeDb({ memberPending: 37 });
    expect((await pub({ action: "selfSubmit", memberId: "M1", guests: [{ name: "A" }, { name: "B" }, { name: "C" }] })).statusCode).toBe(200);
    expect(calls.find((c) => c.path.includes("submit_key=eq.")).path).toMatch(/created_at=gte\./);
  });
});

describe("public motivos page", () => {
  it("gives this year's motivos with no sign-in, open or closed", async () => {
    const calls = fakeDb({ open: false });
    const res = await pub({ action: "reasons" });
    expect(res).toMatchObject({ statusCode: 200, body: { reasons: { year: YEAR, reasons: "Orar", reasonsEn: "Pray" } } });
    expect(calls.find((c) => c.path.startsWith("trumpet_editions?")).path).toMatch(new RegExp(`year=eq\\.${YEAR}&select=reasons,reasons_en$`));
  });
});

describe("presence reported by the member", () => {
  const OTHER = { ...CONFIRMED, id: "77777777-7777-7777-7777-777777777777", name: "Outro", invited_by_member_id: "L1" };
  const CAME = { ...CONFIRMED, id: "88888888-8888-8888-8888-888888888888", name: "Veio", status: "zoom", attended_at: "t" };

  it("lists only the member's own guests, names and status only", async () => {
    const calls = fakeDb({ guests: [CONFIRMED, PENDING, OTHER, CAME] });
    const res = await pub({ action: "selfGuests", memberId: "M1" });
    expect(res.body).toEqual({ guests: [
      { id: CONFIRMED.id, name: "Rita", status: "invited", reported: null, pending: false },
      { id: PENDING.id, name: "Visita", status: "invited", reported: null, pending: true },
      { id: CAME.id, name: "Veio", status: "zoom", reported: null, pending: false },
    ] });
    const q = calls.find((c) => c.path.startsWith("trumpet_guests?") && c.path.includes("invited_by_member_id=eq.M1"));
    expect(q.path).toMatch(/ga_id=eq\.GA1/);
    expect(q.path).not.toMatch(/phone|email|notes/);
    fakeDb({ open: false });
    expect((await pub({ action: "selfGuests", memberId: "M1" })).statusCode).toBe(403);
  });

  it("the member reports in person or online for their own guest; it waits for the leader and changes no number", async () => {
    const calls = fakeDb({ guests: [CONFIRMED, OTHER, CAME, PENDING] });
    const ok = await pub({ action: "selfReport", memberId: "M1", id: CONFIRMED.id, presence: "online" });
    expect(ok.body).toEqual({ ok: true });
    const patch = calls.find((c) => c.method === "PATCH");
    expect(Object.keys(patch.body).sort()).toEqual(["reported_at", "reported_status"]);
    expect(patch.body.reported_status).toBe("online");
    expect(calls.find((c) => c.path === "audit_log").body).toMatchObject({ action: "trumpet_presence_reported", actor_name: "Ana Souza", details: { presence: "online" } });
    expect(await pub({ action: "selfReport", memberId: "M1", id: OTHER.id, presence: "online" })).toMatchObject({ statusCode: 404, body: { error: "not_found" } });
    expect(await pub({ action: "selfReport", memberId: "M1", id: CAME.id, presence: "in_person" })).toMatchObject({ statusCode: 409, body: { error: "already_present" } });
    expect(await pub({ action: "selfReport", memberId: "M1", id: PENDING.id, presence: "in_person" })).toMatchObject({ statusCode: 409, body: { error: "not_confirmed" } });
    expect(await pub({ action: "selfReport", memberId: "M1", id: CONFIRMED.id, presence: "zoom" })).toMatchObject({ statusCode: 400, body: { error: "invalid_presence" } });
    const undo = fakeDb({ guests: [{ ...CONFIRMED, reported_status: "online" }] });
    await pub({ action: "selfReport", memberId: "M1", id: CONFIRMED.id, presence: null });
    expect(undo.find((c) => c.method === "PATCH").body).toMatchObject({ reported_status: null, reported_at: null });
  });

  it("the leader confirms the report (status set, attended stamped) or ignores it; any status change clears it", async () => {
    const reported = { ...CONFIRMED, reported_status: "online" };
    let calls = fakeDb({ guests: [reported] });
    const res = await call({ action: "presence", id: reported.id, accept: true }, 2);
    expect(res.body.guest).toMatchObject({ status: "online", reported: null });
    const patch = calls.find((c) => c.method === "PATCH").body;
    expect(patch).toMatchObject({ status: "online", reported_status: null, reported_at: null, updated_by: "Líder" });
    expect(patch.attended_at).toEqual(expect.any(String));
    expect(calls.find((c) => c.path === "audit_log").body).toMatchObject({ action: "trumpet_presence_confirmed", details: { to: "online" } });
    calls = fakeDb({ guests: [reported] });
    await call({ action: "presence", id: reported.id, accept: false }, 2);
    expect(calls.find((c) => c.method === "PATCH").body).toEqual(expect.objectContaining({ reported_status: null }));
    expect(calls.find((c) => c.method === "PATCH").body).not.toHaveProperty("status");
    fakeDb({ guests: [CONFIRMED] });
    expect(await call({ action: "presence", id: CONFIRMED.id, accept: true }, 2)).toMatchObject({ statusCode: 409, body: { error: "not_reported" } });
    calls = fakeDb({ guests: [reported] });
    await call({ action: "status", id: reported.id, status: "zoom" }, 2);
    expect(calls.find((c) => c.method === "PATCH").body).toMatchObject({ status: "zoom", reported_status: null });
  });

  it("the leader can set online with no channel", async () => {
    const calls = fakeDb({ guests: [CONFIRMED] });
    expect((await call({ action: "status", id: CONFIRMED.id, status: "online" }, 2)).statusCode).toBe(200);
    expect(calls.find((c) => c.method === "PATCH").body.attended_at).toEqual(expect.any(String));
  });
});

describe("pending guests for the GA leader", () => {
  it("the leader's list carries the pending flag; the leader confirms or discards, audited", async () => {
    let calls = fakeDb();
    const list = await call({ action: "list", year: YEAR }, 2);
    expect(list.body.guests.map((g) => [g.name, g.pending])).toEqual([["Rita", false], ["Visita", true]]);
    const ok = await call({ action: "review", id: PENDING.id, accept: true }, 2);
    expect(ok.body.guest).toMatchObject({ id: PENDING.id, pending: false });
    expect(calls.find((c) => c.method === "PATCH").body).toMatchObject({ pending: false, updated_by: "Líder" });
    expect(calls.find((c) => c.path === "audit_log").body.action).toBe("trumpet_guest_confirmed");
    calls = fakeDb();
    expect((await call({ action: "review", id: PENDING.id, accept: false }, 2)).body).toEqual({ ok: true });
    expect(calls.some((c) => c.method === "DELETE" && c.path.includes(PENDING.id))).toBe(true);
    expect(calls.find((c) => c.path === "audit_log").body.action).toBe("trumpet_guest_discarded");
  });

  it("only a pending guest of the leader's own GA can be reviewed", async () => {
    fakeDb();
    expect(await call({ action: "review", id: CONFIRMED.id, accept: true }, 2)).toMatchObject({ statusCode: 409, body: { error: "not_pending" } });
    expect(await call({ action: "review", id: PENDING.id, accept: true }, 4)).toMatchObject({ statusCode: 403 });
  });

  it("numbers, the panel and the group link leave pending guests out", async () => {
    const calls = fakeDb();
    await call({ action: "summary", year: YEAR }, 1);
    await call({ action: "stats", year: YEAR }, 1);
    for (const c of calls.filter((x) => x.path.startsWith("trumpet_guests?") && x.method === "GET")) expect(c.path).toMatch(/pending=is\.false/);
  });
});

describe("opening the page", () => {
  it("pastor / admin open or close it for the year; others can't; the edition says whether it is open", async () => {
    let calls = fakeDb();
    expect((await call({ action: "setSelfOpen", year: YEAR, open: true }, 1)).body).toEqual({ ok: true });
    expect(calls.find((c) => c.path.startsWith("trumpet_editions") && c.method === "POST").body).toMatchObject({ year: YEAR, self_open: true });
    expect(calls.find((c) => c.path.startsWith("trumpet_editions") && c.method === "POST").body).not.toHaveProperty("reasons");
    expect(calls.find((c) => c.path === "audit_log").body).toMatchObject({ action: "trumpet_self_page_opened" });
    calls = fakeDb();
    expect(await call({ action: "setSelfOpen", year: YEAR, open: true }, 2)).toMatchObject({ statusCode: 403 });
    expect(calls.some((c) => c.path.startsWith("trumpet_editions") && c.method === "POST")).toBe(false);
    fakeDb();
    expect((await call({ action: "edition", year: YEAR }, 1)).body.edition).toEqual({ reasons: "Orar", reasonsEn: "Pray", selfOpen: true });
  });
});
