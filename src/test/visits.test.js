import { describe, it, expect } from "vitest";
import {
  accessOf, redact, canEdit, canCreate, canCreateAny, canSeeReport, isPrivate, toVisit,
  cleanVisitInput, cleanCompletion, cleanEdit, cleanDate, placeOfFamily, lastVisitsByMember,
  monthsAgo, staleMembers, staleScope, buildReport, reportCsvRows, sortOpen, inRange,
} from "@/lib/visits";

const P = (roles, extra = {}) => ({ roles, church: "", churches: [], gaIds: [], ...extra });
const pastor = P(["pastor"]);
const admin = P(["admin"]);
const leader = P(["ga_leader"], { gaIds: ["GA1"] });
const otherLeader = P(["ga_leader"], { gaIds: ["GA9"] });
const sec = P(["ga_secretary"], { gaIds: ["GA1"] });
const clerk = P(["clerk"], { church: "Newark, NJ - EUA" });
const farClerk = P(["clerk"], { church: "Kearny, NJ - EUA" });

const base = { id: "v1", church: "Newark, NJ - EUA", gaId: "GA1", status: "done", reason: "sick", notes: "n", requestNote: "r", guestPhone: "1", guestAddress: "a", secretaryCanSee: false };
const priv = { ...base, kind: "pastoral", joint: false };
const joint = { ...base, kind: "pastoral", joint: true };
const gaOnly = { ...base, kind: "ga", joint: false };

describe("accessOf: the matrix", () => {
  it.each([
    ["pastor", pastor, priv, "full"], ["pastor", pastor, joint, "full"], ["pastor", pastor, gaOnly, "full"],
    ["admin", admin, priv, "meta"], ["admin", admin, joint, "full"], ["admin", admin, gaOnly, "full"],
    ["leader", leader, priv, null], ["leader", leader, joint, "full"], ["leader", leader, gaOnly, "full"],
    ["other GA leader", otherLeader, joint, null], ["other GA leader", otherLeader, gaOnly, null],
    ["secretary", sec, priv, null], ["secretary", sec, joint, "meta"], ["secretary", sec, gaOnly, "full"],
    ["clerk", clerk, priv, null], ["clerk", clerk, joint, "meta"], ["clerk", clerk, gaOnly, "meta"],
    ["clerk of another church", farClerk, gaOnly, null],
  ])("%s on %#", (_n, profile, visit, want) => expect(accessOf(profile, visit)).toBe(want));

  it("secretary_can_see opens a joint visit to the GA secretary", () => {
    expect(accessOf(sec, { ...joint, secretaryCanSee: true })).toBe("full");
  });
  it("the best role wins (admin + pastor reads a private visit in full)", () => {
    expect(accessOf(P(["admin", "pastor"]), priv)).toBe("full");
  });
  it("a joint GA visit (pastor present) is joint too", () => {
    expect(accessOf(sec, { ...gaOnly, joint: true })).toBe("meta");
  });
});

describe("redact", () => {
  it("meta drops notes, request note and contacts", () => {
    const r = redact(priv, "meta");
    expect([r.notes, r.requestNote, r.guestPhone, r.guestAddress, r.redacted]).toEqual([null, null, null, null, true]);
    expect(r.reason).toBe("sick");
  });
  it("full keeps everything", () => expect(redact(priv, "full").notes).toBe("n"));
});

describe("canEdit / canCreate", () => {
  it("pastor edits anything; admin never a private one", () => {
    expect(canEdit(pastor, priv)).toBe(true);
    expect(canEdit(admin, priv)).toBe(false);
    expect(canEdit(admin, joint)).toBe(true);
  });
  it("GA roles edit what they fully see in their GA; clerks never", () => {
    expect(canEdit(leader, gaOnly)).toBe(true);
    expect(canEdit(sec, joint)).toBe(false);
    expect(canEdit(sec, { ...joint, secretaryCanSee: true })).toBe(true);
    expect(canEdit(otherLeader, gaOnly)).toBe(false);
    expect(canEdit(clerk, gaOnly)).toBe(false);
  });
  it("GA roles create GA visits and pastoral requests that include the GA", () => {
    expect(canCreate(leader, { kind: "ga", joint: false, gaId: "GA1" })).toBe(true);
    expect(canCreate(leader, { kind: "pastoral", joint: true, gaId: "GA1" })).toBe(true);
    expect(canCreate(leader, { kind: "pastoral", joint: false, gaId: "GA1" })).toBe(false);
    expect(canCreate(leader, { kind: "ga", joint: false, gaId: "GA9" })).toBe(false);
    expect(canCreate(sec, { kind: "ga", joint: false, gaId: "GA1" })).toBe(true);
  });
  it("admin creates all but private; pastor all; clerk none", () => {
    expect(canCreate(admin, { kind: "pastoral", joint: false, gaId: null })).toBe(false);
    expect(canCreate(admin, { kind: "ga", joint: false, gaId: "GA2" })).toBe(true);
    expect(canCreate(pastor, { kind: "pastoral", joint: false, gaId: null })).toBe(true);
    expect(canCreate(clerk, { kind: "ga", joint: false, gaId: "GA1" })).toBe(false);
  });
  it("canCreateAny / canSeeReport", () => {
    expect([pastor, admin, leader, sec, clerk, P(["ga_leader"])].map(canCreateAny)).toEqual([true, true, true, true, false, false]);
    expect([pastor, admin, clerk, leader, sec].map(canSeeReport)).toEqual([true, true, true, false, false]);
  });
  it("isPrivate", () => expect([priv, joint, gaOnly].map(isPrivate)).toEqual([true, false, false]));
});

describe("input", () => {
  it("cleanDate accepts real dates only", () => {
    expect(cleanDate("2026-12-01")).toBe("2026-12-01");
    expect(cleanDate("2026-02-30")).toBeNull();
    expect(cleanDate("12/01/2026")).toBeNull();
  });
  it("a request for a member", () => {
    const { input, error } = cleanVisitInput({ targetKind: "member", memberId: "M1", kind: "ga", reason: "away", status: "requested", requestNote: "  sumiu ", scheduledFor: "2026-12-10" });
    expect(error).toBeUndefined();
    expect(input).toMatchObject({ targetKind: "member", memberId: "M1", kind: "ga", joint: false, reason: "away", status: "requested", requestNote: "sumiu", scheduledFor: "2026-12-10" });
  });
  it("a newcomer needs a name and a church", () => {
    expect(cleanVisitInput({ targetKind: "guest", kind: "ga", reason: "newcomer", status: "requested", church: "Newark" }).error).toBe("invalid_target");
    expect(cleanVisitInput({ targetKind: "guest", targetName: "Rita", kind: "ga", reason: "newcomer", status: "requested" }).error).toBe("invalid_church");
  });
  it("rejects unknown kinds, reasons and statuses", () => {
    const ok = { targetKind: "member", memberId: "M1", kind: "ga", reason: "away", status: "requested" };
    expect(cleanVisitInput({ ...ok, kind: "x" }).error).toBe("invalid_kind");
    expect(cleanVisitInput({ ...ok, reason: "x" }).error).toBe("invalid_reason");
    expect(cleanVisitInput({ ...ok, status: "canceled" }).error).toBe("invalid_status");
  });
  it("a done visit needs a date and a dirigente", () => {
    const ok = { targetKind: "member", memberId: "M1", kind: "ga", reason: "sick", status: "done" };
    expect(cleanVisitInput(ok).error).toBe("invalid_date");
    expect(cleanVisitInput({ ...ok, visitedOn: "2026-11-30" }).error).toBe("invalid_leader");
    const { input } = cleanVisitInput({ ...ok, visitedOn: "2026-11-30", leaderMemberId: "M2", visitors: [{ memberId: "M3", name: "Ana" }, { name: "  " }], notes: "ok", followUpOn: "2026-12-30" });
    expect(input.visitors).toEqual([{ memberId: "M3", name: "Ana" }]);
    expect(input.followUpOn).toBe("2026-12-30");
  });
  it("cleanCompletion mirrors the done fields", () => {
    expect(cleanCompletion({ visitedOn: "2026-11-30" }).error).toBe("invalid_leader");
    expect(cleanCompletion({ visitedOn: "2026-11-30", leaderMemberId: "M2", presentMemberIds: ["M5", "bad id!"] }).input.presentMemberIds).toEqual(["M5"]);
  });
  it("cleanEdit only touches editable fields and keeps done fields for done visits", () => {
    const open = { ...gaOnly, status: "requested", targetKind: "member" };
    const { patch } = cleanEdit({ reason: "away", joint: true, notes: "x", kind: "pastoral" }, open);
    expect(patch).toEqual({ reason: "away", joint: true });
    expect(cleanEdit({ notes: "x" }, gaOnly).patch).toEqual({ notes: "x" });
    expect(cleanEdit({ reason: "bad" }, gaOnly).error).toBe("invalid_reason");
  });
});

describe("toVisit", () => {
  it("maps snake_case rows", () => {
    const v = toVisit({ id: "a", target_kind: "member", member_id: "M1", target_name: "Ana", ga_id: "GA1", kind: "ga", joint: false, visitors: null, present_member_ids: null, secretary_can_see: true });
    expect(v).toMatchObject({ id: "a", targetKind: "member", memberId: "M1", targetName: "Ana", gaId: "GA1", visitors: [], presentMemberIds: [], secretaryCanSee: true });
  });
});

describe("families, dates, stale", () => {
  it("placeOfFamily picks the most common GA, ties to the first member", () => {
    const ms = [{ id: "a", gaId: "GA2", church: "K" }, { id: "b", gaId: "GA1", church: "N" }, { id: "c", gaId: "GA1", church: "N" }];
    expect(placeOfFamily(["a", "b", "c"], ms)).toEqual({ gaId: "GA1", church: "N" });
    expect(placeOfFamily(["a", "b"], ms.slice(0, 2))).toEqual({ gaId: "GA2", church: "K" });
    expect(placeOfFamily(["x"], [{ id: "x", gaId: null, church: "N" }])).toEqual({ gaId: null, church: "N" });
  });
  it("monthsAgo clamps the day", () => {
    expect(monthsAgo("2026-08-31", 6)).toBe("2026-02-28");
    expect(monthsAgo("2026-12-01", 12)).toBe("2025-12-01");
  });
  it("lastVisitsByMember counts member visits and who was home on family visits", () => {
    const vs = [
      { status: "done", targetKind: "member", memberId: "M1", visitedOn: "2026-01-10", presentMemberIds: [] },
      { status: "done", targetKind: "family", familyId: "F1", visitedOn: "2026-05-01", presentMemberIds: ["M1", "M2"] },
      { status: "requested", targetKind: "member", memberId: "M3", visitedOn: null, presentMemberIds: [] },
    ];
    expect(lastVisitsByMember(vs)).toEqual({ M1: "2026-05-01", M2: "2026-05-01" });
  });
  it("staleMembers lists never-visited first, then oldest", () => {
    const ms = [{ id: "M1", name: "A" }, { id: "M2", name: "B" }, { id: "M3", name: "C" }, { id: "M4", name: "D" }];
    const out = staleMembers(ms, { M1: "2026-01-01", M2: "2026-11-01", M4: "2025-06-01" }, { months: 6, today: "2026-12-01" });
    expect(out.map((x) => x.member.id)).toEqual(["M3", "M4", "M1"]);
  });
  it("staleScope: GA roles their GAs, clerk their churches, pastor/admin all", () => {
    const ms = [{ id: "a", gaId: "GA1", church: "Newark, NJ - EUA" }, { id: "b", gaId: "GA2", church: "Kearny, NJ - EUA" }];
    expect(staleScope(leader, ms).map((m) => m.id)).toEqual(["a"]);
    expect(staleScope(clerk, ms).map((m) => m.id)).toEqual(["a"]);
    expect(staleScope(pastor, ms).map((m) => m.id)).toEqual(["a", "b"]);
  });
  it("sortOpen puts the earliest date first; inRange uses the visit's own date", () => {
    const a = { id: "a", status: "requested", requestedAt: "2026-11-20T10:00:00Z", scheduledFor: null };
    const b = { id: "b", status: "scheduled", requestedAt: "2026-11-25T10:00:00Z", scheduledFor: "2026-11-01" };
    expect(sortOpen([a, b]).map((v) => v.id)).toEqual(["b", "a"]);
    expect(inRange({ status: "done", visitedOn: "2026-11-05" }, "2026-11-01", "2026-11-30")).toBe(true);
    expect(inRange({ status: "done", visitedOn: "2026-10-05" }, "2026-11-01", "2026-11-30")).toBe(false);
  });
});

describe("report", () => {
  const gas = [{ id: "GA1", name: "GA Central", church: "N" }];
  const vs = [
    { church: "N", gaId: "GA1", status: "done", kind: "ga", reason: "sick", leaderName: "Leo" },
    { church: "N", gaId: "GA1", status: "done", kind: "pastoral", reason: "away", leaderName: "Leo" },
    { church: "N", gaId: "GA1", status: "requested", kind: "ga", reason: "away" },
    { church: "N", gaId: null, status: "canceled", kind: "pastoral", reason: "routine" },
  ];
  it("counts per church and GA, and per dirigente", () => {
    const r = buildReport(vs, gas);
    expect(r.churches[0]).toMatchObject({ church: "N", done: 2, open: 1, canceled: 1 });
    const ga1 = r.churches[0].gas.find((g) => g.gaId === "GA1");
    expect(ga1).toMatchObject({ name: "GA Central", done: 2, open: 1, byKind: { ga: 1, pastoral: 1 }, byReason: { sick: 1, away: 1, newcomer: 0, routine: 0 } });
    expect(r.leaders).toEqual([{ name: "Leo", done: 2 }]);
  });
  it("CSV rows have a header and one line per GA, with no names of people visited", () => {
    const rows = reportCsvRows(buildReport(vs, gas), { church: "Igreja", ga: "GA", noGa: "Sem GA", done: "Feitas", open: "Pendentes", canceled: "Canceladas", pastoral: "Pastoral", gaKind: "GA", away: "Afastado", sick: "Enfermo", newcomer: "Visitante", routine: "Rotina" });
    expect(rows[0][0]).toBe("Igreja");
    expect(rows.length).toBe(3);
    expect(rows[2][1]).toBe("Sem GA");
  });
});
