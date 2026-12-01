import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import handler from "../../api/visits.js";
import { signToken } from "../../api/_lib/auth.js";

const ENV = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service", SESSION_SECRET: "secret" };
const USERS = {
  1: { id: 1, name: "Admin", sys_role: "admin", sys_roles: ["admin"], church: "", churches: [], ga_ids: [] },
  2: { id: 2, name: "Líder", sys_role: "ga_leader", sys_roles: ["ga_leader"], church: "Newark, NJ - EUA", churches: [], ga_ids: ["GA1"] },
  3: { id: 3, name: "Sec GA", sys_role: "ga_secretary", sys_roles: ["ga_secretary"], church: "Newark, NJ - EUA", churches: [], ga_ids: ["GA1"] },
  4: { id: 4, name: "Secretaria", sys_role: "clerk", sys_roles: ["clerk"], church: "Newark, NJ - EUA", churches: [], ga_ids: [] },
  6: { id: 6, name: "Pr", sys_role: "pastor", sys_roles: ["pastor"], church: "", churches: [], ga_ids: [] },
  8: { id: 8, name: "Tes", sys_role: "treasurer", sys_roles: ["treasurer"], church: "", churches: [], ga_ids: [] },
};
const GAS = [{ id: "GA1", name: "GA Central", church: "Newark, NJ - EUA" }, { id: "GA2", name: "GA Norte", church: "Newark, NJ - EUA" }];
const MEMBERS = [
  { id: "M1", name: "Ana", church: "Newark, NJ - EUA", ga_id: "GA1", family_id: "F1" },
  { id: "M2", name: "Beto", church: "Newark, NJ - EUA", ga_id: "GA1", family_id: null }, // linked only through families.member_ids
  { id: "M9", name: "Dirigente", church: "Newark, NJ - EUA", ga_id: "GA1", family_id: null },
];
const FAMILIES = [{ id: "F1", name: "Família Silva", member_ids: ["M1", "M2"] }];
const row = (o) => ({
  id: "11111111-1111-1111-1111-111111111111", target_kind: "member", member_id: "M1", family_id: null, target_name: "Ana",
  guest_phone: null, guest_address: null, church: "Newark, NJ - EUA", ga_id: "GA1", kind: "ga", joint: false, reason: "sick",
  status: "done", request_note: "pedido", requested_by: "2", requested_by_name: "Líder", requested_at: "2026-11-01T10:00:00Z",
  scheduled_for: null, visited_on: "2026-11-02", leader_member_id: "M9", leader_name: "Dirigente", visitors: [], present_member_ids: [],
  notes: "segredo", secretary_can_see: false, follow_up_of: null, created_at: "c", updated_at: "u", ...o,
});
const V_GA = row({});
const V_PRIV = row({ id: "22222222-2222-2222-2222-222222222222", kind: "pastoral", joint: false, notes: "pastoral" });
const V_JOINT = row({ id: "33333333-3333-3333-3333-333333333333", kind: "pastoral", joint: true, notes: "conjunta" });
const V_OPEN = row({ id: "44444444-4444-4444-4444-444444444444", status: "requested", visited_on: null, leader_name: null, leader_member_id: null, notes: null });

function fakeDb(visits = [V_GA, V_PRIV, V_JOINT, V_OPEN]) {
  const calls = [];
  const store = visits.map((v) => ({ ...v }));
  vi.stubGlobal("fetch", vi.fn(async (url, opts = {}) => {
    const path = decodeURIComponent(url.replace("https://db.test/rest/v1/", ""));
    const method = opts.method || "GET";
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    calls.push({ path, method, body });
    let out = [];
    const uid = Number((path.match(/^app_users\?id=eq\.(\d+)/) || [])[1]);
    if (path.startsWith("app_users?")) out = USERS[uid] ? [USERS[uid]] : [];
    else if (path.startsWith("assistance_groups?")) out = GAS.filter((g) => !path.includes("id=eq.") || path.includes(`id=eq.${g.id}`));
    else if (path.startsWith("members?")) {
      const one = path.match(/(?:^|[?&])id=eq\.([^&]+)/);
      const fam = path.match(/family_id[.=]eq\.([^,)&]+)/);
      const ids = (path.match(/id\.in\.\(([^)]*)\)/) || [])[1]?.split(",") || [];
      out = MEMBERS.filter((m) => (!one || m.id === one[1]) && (!fam || m.family_id === fam[1] || ids.includes(m.id)));
    } else if (path.startsWith("families?")) {
      const cs = path.match(/member_ids=cs\.\{([^}]+)\}/);
      out = FAMILIES.filter((f) => (cs ? f.member_ids.includes(cs[1]) : path.includes(`id=eq.${f.id}`)));
    }
    else if (path.startsWith("visits?") && method === "GET") {
      const one = path.match(/id=eq\.([0-9a-f-]+)/);
      out = store.filter((v) => !one || v.id === one[1]);
    } else if (path.startsWith("visits") && method === "POST") {
      out = [{ ...row({}), ...body, id: `5555555${store.length}-5555-5555-5555-555555555555` }];
      store.push(out[0]);
    } else if (path.startsWith("visits?") && method === "PATCH") {
      const one = path.match(/id=eq\.([0-9a-f-]+)/)[1];
      const onlyOpen = path.includes("status=in.(requested,scheduled)");
      const v = store.find((x) => x.id === one && (!onlyOpen || ["requested", "scheduled"].includes(x.status)));
      if (v) Object.assign(v, body);
      out = v ? [v] : [];
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
  }));
  return calls;
}
function call(body, as = 1) {
  const t = signToken({ sub: String(as) }, "secret", 3600);
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, setHeader() {} };
  return handler({ method: "POST", body, headers: { authorization: `Bearer ${t}` } }, res).then(() => res);
}
const audits = (calls) => calls.filter((c) => c.path === "audit_log").map((c) => c.body);

beforeEach(() => { for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("api/visits: access", () => {
  it("401 without a token and 403 for a role with no visits", async () => {
    fakeDb();
    const res = { statusCode: 0, status(c) { this.statusCode = c; return this; }, json() { return this; }, setHeader() {} };
    await handler({ method: "POST", body: { action: "list" }, headers: {} }, res);
    expect(res.statusCode).toBe(401);
    expect((await call({ action: "list" }, 8)).statusCode).toBe(403);
  });
  it("pastor lists everything with notes", async () => {
    fakeDb();
    const r = await call({ action: "list" }, 6);
    expect(r.body.visits.map((v) => v.id).sort()).toEqual([V_GA.id, V_PRIV.id, V_JOINT.id, V_OPEN.id].sort());
    expect(r.body.visits.find((v) => v.id === V_PRIV.id).notes).toBe("pastoral");
  });
  it("admin sees a private visit without its notes", async () => {
    fakeDb();
    const v = (await call({ action: "list" }, 1)).body.visits.find((x) => x.id === V_PRIV.id);
    expect(v.notes).toBeNull();
    expect(v.requestNote).toBeNull();
    expect(v.redacted).toBe(true);
  });
  it("GA leader never gets the private visit; the secretary gets the joint one without notes", async () => {
    fakeDb();
    expect((await call({ action: "list" }, 2)).body.visits.map((v) => v.id)).not.toContain(V_PRIV.id);
    const j = (await call({ action: "list" }, 3)).body.visits.find((v) => v.id === V_JOINT.id);
    expect(j.notes).toBeNull();
  });
  it("clerk gets metadata only", async () => {
    fakeDb();
    const vs = (await call({ action: "list" }, 4)).body.visits;
    expect(vs.map((v) => v.id)).not.toContain(V_PRIV.id);
    expect(vs.every((v) => v.notes === null)).toBe(true);
  });
  it("a hidden visit is 404, not 403", async () => {
    fakeDb();
    expect((await call({ action: "cancel", id: V_PRIV.id }, 2)).statusCode).toBe(404);
  });
});

describe("api/visits: create", () => {
  it("GA leader requests a visit to a member; church and GA come from the member", async () => {
    const calls = fakeDb();
    const r = await call({ action: "create", targetKind: "member", memberId: "M1", kind: "ga", reason: "away", status: "requested", requestNote: "sumiu" }, 2);
    expect(r.statusCode).toBe(200);
    const ins = calls.find((c) => c.path.startsWith("visits") && c.method === "POST").body;
    expect(ins).toMatchObject({ target_name: "Ana", church: "Newark, NJ - EUA", ga_id: "GA1", status: "requested", requested_by: "2" });
    const a = audits(calls)[0];
    expect(JSON.stringify(a)).not.toContain("sumiu");
    expect(JSON.stringify(a)).not.toContain("Ana");
  });
  it("GA leader may not create a private pastoral visit, nor one in another GA", async () => {
    fakeDb();
    expect((await call({ action: "create", targetKind: "member", memberId: "M1", kind: "pastoral", reason: "away", status: "requested" }, 2)).statusCode).toBe(403);
    expect((await call({ action: "create", targetKind: "guest", targetName: "Rita", church: "Newark, NJ - EUA", gaId: "GA2", kind: "ga", reason: "newcomer", status: "requested" }, 2)).statusCode).toBe(403);
  });
  it("ga_secretary keeps sight of a joint visit they create", async () => {
    const calls = fakeDb();
    const r = await call({ action: "create", targetKind: "member", memberId: "M1", kind: "pastoral", joint: true, reason: "sick", status: "requested" }, 3);
    expect(r.statusCode).toBe(200);
    expect(calls.find((c) => c.path.startsWith("visits") && c.method === "POST").body.secretary_can_see).toBe(true);
  });
  it("a family visit takes its GA from the members and keeps only family members as present", async () => {
    const calls = fakeDb();
    const r = await call({ action: "create", targetKind: "family", familyId: "F1", kind: "ga", reason: "routine", status: "done", visitedOn: "2026-11-30", leaderMemberId: "M9", presentMemberIds: ["M1", "M9"] }, 2);
    expect(r.statusCode).toBe(200);
    const ins = calls.find((c) => c.path.startsWith("visits") && c.method === "POST").body;
    expect(ins).toMatchObject({ target_name: "Família Silva", ga_id: "GA1", leader_name: "Dirigente", present_member_ids: ["M1"] });
  });
  it("a done visit with a follow-up creates the next request", async () => {
    const calls = fakeDb();
    const r = await call({ action: "create", targetKind: "member", memberId: "M1", kind: "ga", reason: "sick", status: "done", visitedOn: "2026-11-30", leaderMemberId: "M9", followUpOn: "2026-12-14" }, 2);
    expect(r.body.followUp).toBeTruthy();
    const posts = calls.filter((c) => c.path.startsWith("visits") && c.method === "POST");
    expect(posts).toHaveLength(2);
    expect(posts[1].body).toMatchObject({ status: "scheduled", scheduled_for: "2026-12-14", follow_up_of: r.body.visit.id });
  });
  it("an unknown dirigente is 400", async () => {
    fakeDb();
    expect((await call({ action: "create", targetKind: "member", memberId: "M1", kind: "ga", reason: "sick", status: "done", visitedOn: "2026-11-30", leaderMemberId: "NOPE" }, 2)).statusCode).toBe(400);
  });
});

describe("api/visits: lifecycle", () => {
  it("schedule then complete an open visit", async () => {
    fakeDb();
    const s = await call({ action: "schedule", id: V_OPEN.id, date: "2026-12-05" }, 2);
    expect(s.body.visit).toMatchObject({ status: "scheduled", scheduledFor: "2026-12-05" });
    const c = await call({ action: "complete", id: V_OPEN.id, visitedOn: "2026-12-05", leaderMemberId: "M9", notes: "ok" }, 2);
    expect(c.body.visit).toMatchObject({ status: "done", leaderName: "Dirigente", notes: "ok" });
  });
  it("complete twice is 409", async () => {
    fakeDb();
    await call({ action: "complete", id: V_OPEN.id, visitedOn: "2026-12-05", leaderMemberId: "M9" }, 2);
    expect((await call({ action: "complete", id: V_OPEN.id, visitedOn: "2026-12-05", leaderMemberId: "M9" }, 2)).statusCode).toBe(409);
    expect((await call({ action: "cancel", id: V_GA.id }, 2)).statusCode).toBe(409);
  });
  it("a GA user can't make a visit private", async () => {
    fakeDb();
    expect((await call({ action: "update", id: V_JOINT.id, joint: false }, 2)).statusCode).toBe(403);
  });
  it("clerk can't edit; admin can't edit a private visit", async () => {
    fakeDb();
    expect((await call({ action: "cancel", id: V_OPEN.id }, 4)).statusCode).toBe(403);
    expect((await call({ action: "update", id: V_PRIV.id, reason: "away" }, 1)).statusCode).toBe(403);
  });
  it("a write that changes no row is 404", async () => {
    fakeDb([V_OPEN]);
    // the row vanishes between the read and the write: PATCH answers an empty list
    const orig = globalThis.fetch;
    let gone = false;
    vi.stubGlobal("fetch", vi.fn(async (url, opts = {}) => {
      if (opts.method === "PATCH") { gone = true; return { ok: true, status: 200, text: async () => "[]" }; }
      if (gone && String(url).includes("visits?id=eq.")) return { ok: true, status: 200, text: async () => "[]" };
      return orig(url, opts);
    }));
    expect((await call({ action: "cancel", id: V_OPEN.id }, 2)).statusCode).toBe(404);
  });
});

describe("api/visits: stale and report", () => {
  it("stale ignores visits the caller can't see", async () => {
    fakeDb([row({ id: V_PRIV.id, kind: "pastoral", joint: false, member_id: "M2", visited_on: "2026-11-20" })]);
    expect((await call({ action: "stale", months: 6 }, 2)).body.lastVisits).toEqual([]);
    expect((await call({ action: "stale", months: 6 }, 6)).body.lastVisits).toEqual([{ memberId: "M2", lastVisitOn: "2026-11-20" }]);
  });
  it("stale refuses odd month counts", async () => {
    fakeDb();
    expect((await call({ action: "stale", months: 5 }, 2)).statusCode).toBe(400);
  });
  it("report is for staff only and counts what they may see", async () => {
    fakeDb();
    expect((await call({ action: "report", from: "2026-11-01", to: "2026-11-30" }, 2)).statusCode).toBe(403);
    const r = await call({ action: "report", from: "2026-11-01", to: "2026-11-30" }, 4);
    expect(r.body.report.churches[0].done).toBe(2); // V_GA + V_JOINT; the private one is not the clerk's
  });
});

describe("api/visits: review fixes", () => {
  const V_FAM = row({ id: "66666666-6666-6666-6666-666666666666", target_kind: "family", member_id: null, family_id: "F1", target_name: "Família Silva", status: "requested", visited_on: null, leader_name: null, leader_member_id: null, notes: null });

  it("a complete that loses a race to another phone is 409 and creates no follow-up", async () => {
    const calls = fakeDb([V_OPEN]);
    const orig = globalThis.fetch;
    let patched = 0;
    vi.stubGlobal("fetch", vi.fn(async (url, opts = {}) => {
      if (opts.method === "PATCH") { patched++; return { ok: true, status: 200, text: async () => "[]" }; }
      if (patched && String(url).includes("visits?id=eq.")) return { ok: true, status: 200, text: async () => JSON.stringify([{ ...V_OPEN, status: "done", visited_on: "2026-12-05", leader_name: "X" }]) };
      return orig(url, opts);
    }));
    const r = await call({ action: "complete", id: V_OPEN.id, visitedOn: "2026-12-05", leaderMemberId: "M9", followUpOn: "2026-12-20" }, 2);
    expect(r.statusCode).toBe(409);
    expect(calls.filter((c) => c.path.startsWith("visits") && c.method === "POST")).toHaveLength(0);
  });
  it("lifecycle writes only touch a visit that is still open", async () => {
    const calls = fakeDb([V_OPEN]);
    await call({ action: "cancel", id: V_OPEN.id }, 2);
    expect(calls.find((c) => c.method === "PATCH").path).toContain("status=in.(requested,scheduled)");
  });
  it("completing a family visit keeps members linked only through families.member_ids", async () => {
    fakeDb([V_FAM]);
    const r = await call({ action: "complete", id: V_FAM.id, visitedOn: "2026-12-05", leaderMemberId: "M9", presentMemberIds: ["M1", "M2", "M9"] }, 2);
    expect(r.body.visit.presentMemberIds).toEqual(["M1", "M2"]);
  });
  it("history of a member linked only through families.member_ids includes the family's visits", async () => {
    fakeDb([{ ...V_FAM, status: "done", visited_on: "2026-11-02", leader_name: "Dirigente" }]);
    const r = await call({ action: "history", memberId: "M2" }, 2);
    expect(r.body.visits.map((v) => v.id)).toEqual([V_FAM.id]);
  });
  it("a GA secretary who makes their visit joint keeps reading it", async () => {
    fakeDb([V_GA]);
    const r = await call({ action: "update", id: V_GA.id, joint: true }, 3);
    expect(r.statusCode).toBe(200);
    expect(r.body.visit.notes).toBe("segredo");
  });
  it("a GA secretary can't hide a joint visit from themselves on complete", async () => {
    fakeDb([row({ id: V_OPEN.id, kind: "pastoral", joint: true, status: "requested", secretary_can_see: true, visited_on: null, leader_name: null, notes: null })]);
    const r = await call({ action: "complete", id: V_OPEN.id, visitedOn: "2026-12-05", leaderMemberId: "M9", notes: "ok", secretaryCanSee: false }, 3);
    expect(r.body.visit.notes).toBe("ok");
  });
  it("a failed follow-up doesn't turn a saved visit into an error", async () => {
    fakeDb([V_OPEN]);
    const orig = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url, opts = {}) => (opts.method === "POST" && String(url).includes("/visits") ? { ok: false, status: 500, text: async () => "{}" } : orig(url, opts))));
    const r = await call({ action: "complete", id: V_OPEN.id, visitedOn: "2026-12-05", leaderMemberId: "M9", followUpOn: "2026-12-20" }, 2);
    expect(r.statusCode).toBe(200);
    expect(r.body.visit.status).toBe("done");
    expect(r.body.followUpError).toBe(true);
  });
  it("the audit log (readable with the public key) gets no reason or kind", async () => {
    const calls = fakeDb();
    await call({ action: "create", targetKind: "member", memberId: "M1", kind: "pastoral", joint: false, reason: "sick", status: "requested" }, 6);
    const a = audits(calls)[0];
    expect(JSON.stringify(a.details)).not.toMatch(/sick|pastoral|joint/);
  });
});
