import { describe, it, expect } from "vitest";
import {
  cityOf, profileOf, listGaIds, summaryGaIds, buildSummary, canManagePanel, toGuest, cleanGuestInput,
  totalsByGa, sumTotals, guestsCsv, dayOf, buildStats, reportCsv,
} from "@/lib/trumpets";
import { isShareToken, toSharedList, groupByInviter, matchesShared, statusOf, statusCounts, LIST_ORDERS, isListOrder } from "@/lib/trumpets";
import { MAIN_STATUSES, ONLINE_VIA, mainStatusOf, isAttendedStatus, isOnlineStatus, isPresenceReport } from "@/lib/trumpets";

const GAS = [
  { id: "GA1", name: "GA Central", church: "Newark, NJ - EUA" },
  { id: "GA2", name: "GA Norte", church: "Newark, NJ - EUA" },
  { id: "GA3", name: "GA Kearny", church: "Kearny, NJ - EUA" },
];

describe("scope", () => {
  it("only GA leaders get lists, and only of their GAs (admin, pastor, clerk get none)", () => {
    expect(listGaIds({ roles: ["admin"] }, GAS)).toEqual([]);
    expect(listGaIds({ roles: ["pastor"] }, GAS)).toEqual([]);
    expect(listGaIds({ roles: ["clerk"], church: "Newark" }, GAS)).toEqual([]);
    expect(listGaIds({ roles: ["ga_leader"], gaIds: ["GA2", "GONE"] }, GAS)).toEqual(["GA2"]);
    expect(listGaIds({ roles: ["ga_leader", "clerk"], church: "Kearny", gaIds: ["GA1"] }, GAS)).toEqual(["GA1"]);
  });
  it("numbers: admin and pastor see every GA", () => {
    expect(summaryGaIds({ roles: ["admin"] }, GAS)).toEqual(["GA1", "GA2", "GA3"]);
    expect(summaryGaIds({ roles: ["pastor"] }, GAS)).toEqual(["GA1", "GA2", "GA3"]);
  });
  it("numbers: clerk sees the GAs of their churches; \"*\" is every church", () => {
    expect(summaryGaIds({ roles: ["clerk"], church: "Newark" }, GAS)).toEqual(["GA1", "GA2"]);
    expect(summaryGaIds({ roles: ["clerk"], church: "Newark", churches: ["Kearny"] }, GAS)).toEqual(["GA1", "GA2", "GA3"]);
    expect(summaryGaIds({ roles: ["clerk"], church: "Newark", churches: ["*"] }, GAS)).toEqual(["GA1", "GA2", "GA3"]);
  });
  it("numbers: GA leader sees their GAs; none means nothing; roles add up", () => {
    expect(summaryGaIds({ roles: ["ga_leader"], gaIds: ["GA2"] }, GAS)).toEqual(["GA2"]);
    expect(summaryGaIds({ roles: ["ga_leader"], gaIds: [] }, GAS)).toEqual([]);
    expect(summaryGaIds({ roles: ["ga_leader", "clerk"], church: "Kearny", gaIds: ["GA1"] }, GAS)).toEqual(["GA1", "GA3"]);
    expect(summaryGaIds({ roles: ["treasurer"] }, GAS)).toEqual([]);
  });
  it("profileOf reads the app user (single sysRole too)", () => {
    expect(profileOf({ sysRole: "clerk", church: "Newark" })).toEqual({ roles: ["clerk"], church: "Newark", churches: [], gaIds: [] });
  });
  it("only admin and pastor manage the panel", () => {
    expect(canManagePanel(["pastor"])).toBe(true);
    expect(canManagePanel(["clerk", "ga_leader"])).toBe(false);
  });
  it("cityOf keeps the city", () => expect(cityOf("Newark, NJ - EUA")).toBe("Newark"));
});

describe("cleanGuestInput", () => {
  it("normalizes and maps the fields", () => {
    expect(cleanGuestInput({ gaId: "GA1", name: "  Rita  ", phone: " 973 555 0101 ", email: " RITA@X.COM ", invitedByMemberId: "M001", notes: "" }))
      .toEqual({ fields: { ga_id: "GA1", name: "Rita", phone: "973 555 0101", email: "rita@x.com", invited_by_member_id: "M001", notes: null } });
  });
  it("rejects empty name, bad GA, bad member, bad phone, bad e-mail", () => {
    expect(cleanGuestInput({ gaId: "GA1", name: " " }).error).toBe("invalid_name");
    expect(cleanGuestInput({ gaId: "", name: "A" }).error).toBe("invalid_ga");
    expect(cleanGuestInput({ gaId: "GA1", name: "A", phone: "9735550101", invitedByMemberId: "x;drop" }).error).toBe("invalid_member");
    expect(cleanGuestInput({ gaId: "GA1", name: "A", phone: "abc" }).error).toBe("invalid_phone");
    expect(cleanGuestInput({ gaId: "GA1", name: "A", phone: "9735550101", email: "nope" }).error).toBe("invalid_email");
  });
  it("phone is optional (stored as null) but checked when filled in", () => {
    expect(cleanGuestInput({ gaId: "GA1", name: "A" }).fields.phone).toBeNull();
    expect(cleanGuestInput({ gaId: "GA1", name: "A", phone: "  " }).fields.phone).toBeNull();
    expect(cleanGuestInput({ gaId: "GA1", name: "A", phone: "123" }).error).toBe("invalid_phone");
  });
  it("empty e-mail / inviter become null", () => {
    expect(cleanGuestInput({ gaId: "GA1", name: "A", phone: "9735550101" }).fields).toMatchObject({ email: null, invited_by_member_id: null });
  });
});

describe("totals", () => {
  const guests = [
    { gaId: "GA1", attendedAt: "2026-11-28T23:00:00Z" },
    { gaId: "GA1", attendedAt: null },
    { gaId: "GA2", attendedAt: null },
  ];
  it("per GA, including a GA with no guests (0%)", () => {
    expect(totalsByGa(guests, GAS)).toEqual([
      { gaId: "GA1", name: "GA Central", invited: 2, attended: 1, pct: 50 },
      { gaId: "GA3", name: "GA Kearny", invited: 0, attended: 0, pct: 0 },
      { gaId: "GA2", name: "GA Norte", invited: 1, attended: 0, pct: 0 },
    ]);
  });
  it("overall", () => expect(sumTotals(guests)).toEqual({ invited: 3, attended: 1, pct: 33 }));
});

describe("guestsCsv", () => {
  it("escapes commas, quotes and keeps accents", () => {
    const csv = guestsCsv(
      [
        { name: 'João "Jota", Jr', phone: "1", email: "", invitedByMemberId: "M1", gaId: "GA1", attendedAt: "x", status: "youtube" },
        { name: "Bia", phone: "", email: "", invitedByMemberId: null, gaId: "GA1", attendedAt: null, status: "confirmed" },
      ],
      { gas: GAS, members: [{ id: "M1", name: "Ana" }], labels: { name: "Nome", phone: "Telefone", email: "E-mail", invitedBy: "Convidado por", ga: "GA", status: "Situação", statuses: { youtube: "YouTube", confirmed: "Confirmado" }, attended: "Presente", yes: "Sim", no: "Não" } },
    );
    expect(csv.split("\n")).toEqual([
      '"Nome","Telefone","E-mail","Convidado por","GA","Situação","Presente"',
      '"João ""Jota"", Jr","1","","Ana","GA Central","YouTube","Sim"',
      '"Bia","","","","GA Central","Confirmado","Não"',
    ]);
  });
});

describe("toGuest", () => {
  it("maps snake_case to camelCase", () => {
    expect(toGuest({ id: "u1", year: 2026, church: "N", ga_id: "GA1", name: "R", phone: null, email: null, invited_by_member_id: null, attended_at: null, notes: null, created_at: "c", updated_at: "u" }))
      .toEqual({ id: "u1", year: 2026, church: "N", gaId: "GA1", name: "R", phone: "", email: "", invitedByMemberId: null, attendedAt: null, status: "invited", pending: false, reported: null, notes: "", createdAt: "c", updatedAt: "u" });
  });
});

describe("dayOf / buildStats", () => {
  it("buckets by New York date, not UTC", () => {
    expect(dayOf("2026-11-10T03:30:00Z")).toBe("2026-11-09");
  });
  const rows = [
    { year: 2026, church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", attended_at: "t", created_at: "2026-11-05T15:00:00Z" },
    { year: 2026, church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", attended_at: null, created_at: "2026-11-07T15:00:00Z" },
    { year: 2026, church: "Kearny, NJ - EUA", ga_id: "GA3", invited_by_member_id: null, attended_at: null, created_at: "2026-11-07T16:00:00Z" },
    { year: 2025, church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", attended_at: "t", created_at: "2025-11-07T16:00:00Z" },
  ];
  const s = buildStats(rows, {
    year: 2026, gas: GAS, members: [{ id: "M1", name: "Ana" }],
    goals: [{ church: "", goal: 10 }, { church: "Newark, NJ - EUA", goal: 6 }], today: "2026-11-07", days: 3,
  });
  it("totals, goal and previous year", () => {
    expect(s).toMatchObject({ year: 2026, invited: 3, attended: 1, pct: 33, goal: 10, prev: { invited: 1, attended: 1 } });
  });
  it("per church with its goal, sorted by invited", () => {
    expect(s.byChurch).toEqual([
      { church: "Newark, NJ - EUA", invited: 2, attended: 1, goal: 6 },
      { church: "Kearny, NJ - EUA", invited: 1, attended: 0, goal: null },
    ]);
  });
  it("rankings skip guests with no inviter", () => {
    expect(s.topGas).toEqual([{ gaId: "GA1", name: "GA Central", invited: 2, attended: 1 }, { gaId: "GA3", name: "GA Kearny", invited: 1, attended: 0 }]);
    expect(s.topInviters).toEqual([{ memberId: "M1", name: "Ana", invited: 2, attended: 1 }]);
  });
  it("per day ends today and includes empty days", () => {
    expect(s.perDay).toEqual([{ date: "2026-11-05", count: 1 }, { date: "2026-11-06", count: 0 }, { date: "2026-11-07", count: 2 }]);
  });
  it("no goal → null", () => {
    expect(buildStats([], { year: 2026, gas: GAS, members: [], goals: [], today: "2026-11-07", days: 1 }).goal).toBeNull();
  });
});

describe("report", () => {
  const rows = [
    { church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", status: "in_person", attended_at: "t" },
    { church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", status: "youtube", attended_at: "t" },
    { church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", status: "confirmed", attended_at: null },
    { church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: null, status: "invited", attended_at: null },
  ];
  const summary = () => buildSummary(rows, { gas: [{ id: "GA1", name: "GA Central", church: "Newark, NJ - EUA" }], members: [{ id: "M1", name: "Ana" }], goals: [{ church: "Newark, NJ - EUA", goal: 10 }] });

  it("the summary counts each situation at every level", () => {
    const s = summary();
    expect(s).toMatchObject({ invited: 4, confirmed: 1, inPerson: 1, online: 1, attended: 2 });
    expect(s.churches[0].gas[0].members[0]).toMatchObject({ name: "Ana", invited: 3, confirmed: 1, inPerson: 1, online: 1 });
  });

  it("the CSV has one row per church, GA and member, with the situations and the goal", () => {
    const labels = { level: "Nível", church: "Igreja", ga: "GA", member: "Membro", invited: "Convidados", confirmed: "Confirmados", inPerson: "Presencial", online: "Online", attended: "Presentes", pct: "% presença", goal: "Meta", levels: { all: "Total", church: "Igreja", ga: "GA", member: "Membro" }, noInviter: "Sem convidante" };
    const lines = reportCsv(summary(), labels).split("\n");
    expect(lines[0]).toBe('"Nível","Igreja","GA","Membro","Convidados","Confirmados","Presencial","Online","Presentes","% presença","Meta"');
    expect(lines.slice(1)).toEqual([
      '"Total","","","","4","1","1","1","2","50",""',
      '"Igreja","Newark","","","4","1","1","1","2","50","10"',
      '"GA","Newark","GA Central","","4","1","1","1","2","50",""',
      '"Membro","Newark","GA Central","Ana","3","1","1","1","2","67",""',
    ]);
  });
});

describe("buildSummary", () => {
  const rows = [
    { church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", attended_at: "t" },
    { church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: "M1", attended_at: null },
    { church: "Newark, NJ - EUA", ga_id: "GA1", invited_by_member_id: null, attended_at: null },
    { church: "Kearny, NJ - EUA", ga_id: "GA3", invited_by_member_id: "M2", attended_at: "t" },
  ];
  const s = buildSummary(rows, { gas: GAS, members: [{ id: "M1", name: "Ana" }, { id: "M2", name: "Bia" }], goals: [{ church: "", goal: 10 }, { church: "Kearny, NJ - EUA", goal: 4 }] });
  it("totals and overall goal", () => expect(s).toMatchObject({ invited: 4, attended: 2, pct: 50, goal: 10 }));
  it("church → GA → member, sorted by invited, GAs with no guests at zero", () => {
    expect(s.churches.map((c) => [c.church, c.invited, c.goal])).toEqual([["Newark, NJ - EUA", 3, null], ["Kearny, NJ - EUA", 1, 4]]);
    const newark = s.churches[0];
    expect(newark.gas.map((g) => [g.gaId, g.invited, g.attended])).toEqual([["GA1", 3, 1], ["GA2", 0, 0]]);
    expect(newark.gas[0].members).toEqual([{ memberId: "M1", name: "Ana", invited: 2, attended: 1, pct: 50, confirmed: 0, inPerson: 1, online: 0 }]);
  });
  it("no rows: zeros, no goal", () => {
    const e = buildSummary([], { gas: [GAS[0]], members: [], goals: [] });
    expect(e).toMatchObject({ invited: 0, attended: 0, pct: 0, goal: null });
    expect(e.churches[0].gas[0]).toMatchObject({ gaId: "GA1", invited: 0, members: [] });
  });
});

describe("shared list (public link)", () => {
  it("accepts only random-looking tokens", () => {
    expect(isShareToken("AbCdEfGhIjKlMnOpQrStUvWx")).toBe(true);
    expect(isShareToken("a-b_c".repeat(5))).toBe(true);
    for (const bad of ["short", "has space in the token here", "x".repeat(65), "drop;table--xxxxxxxxxxxx", null, 42]) expect(isShareToken(bad)).toBe(false);
  });

  it("keeps names, inviter and attendance only, sorted by name", () => {
    const rows = [
      { name: "Zé", phone: "1", email: "z@x", notes: "n", invited_by_member_id: "M1", attended_at: "t" },
      { name: "ana", phone: "2", invited_by_member_id: "M9", attended_at: null },
    ];
    expect(toSharedList(rows, { members: [{ id: "M1", name: "Tatiana" }], ga: { name: "Newark 1", church: "Newark, NJ" }, year: 2026 })).toEqual({
      year: 2026, ga: "Newark 1", church: "Newark, NJ",
      guests: [{ name: "ana", invitedBy: "", status: "invited", attended: false }, { name: "Zé", invitedBy: "Tatiana", status: "in_person", attended: true }],
    });
  });

  it("groups by inviter, most guests first, no inviter last; search matches guest or inviter", () => {
    const guests = [
      { name: "A", invitedBy: "Cleia" }, { name: "B", invitedBy: "" }, { name: "C", invitedBy: "Tatiana" },
      { name: "D", invitedBy: "Tatiana" }, { name: "E", invitedBy: "Afonso" },
    ];
    expect(groupByInviter(guests).map((g) => [g.inviter, g.guests.length])).toEqual([["Tatiana", 2], ["Afonso", 1], ["Cleia", 1], ["", 1]]);
    expect(guests.filter((g) => matchesShared(g, "tatiána")).map((g) => g.name)).toEqual(["C", "D"]);
    expect(guests.filter((g) => matchesShared(g, "  ")).length).toBe(5);
  });

  it("orders inviter groups most → least, least → most or A–Z; guests A–Z inside; no inviter always last", () => {
    const guests = [
      { name: "Zeca", invitedBy: "Tatiana" }, { name: "Ana", invitedBy: "Tatiana" }, { name: "Bia", invitedBy: "Tatiana" },
      { name: "Caio", invitedBy: "Cleia" }, { name: "Duda", invitedBy: "" }, { name: "Edu", invitedBy: "Afonso" }, { name: "Fê", invitedBy: "Afonso" },
    ];
    const shape = (order) => groupByInviter(guests, order).map((g) => [g.inviter, g.guests.length]);
    expect(shape("most")).toEqual([["Tatiana", 3], ["Afonso", 2], ["Cleia", 1], ["", 1]]);
    expect(shape("least")).toEqual([["Cleia", 1], ["Afonso", 2], ["Tatiana", 3], ["", 1]]);
    expect(shape("inviterAz")).toEqual([["Afonso", 2], ["Cleia", 1], ["Tatiana", 3], ["", 1]]);
    expect(groupByInviter(guests, "most")[0].guests.map((g) => g.name)).toEqual(["Ana", "Bia", "Zeca"]);
    expect(LIST_ORDERS).toEqual(["name", "most", "least", "inviterAz"]);
    expect(isListOrder("least")).toBe(true);
    expect(isListOrder("x")).toBe(false);
  });
});

describe("guest status", () => {
  it("reads the status, and rows saved before it existed (present → in person)", () => {
    expect(statusOf({ status: "zoom" })).toBe("zoom");
    expect(statusOf({ attended_at: "t" })).toBe("in_person");
    expect(statusOf({ attendedAt: null })).toBe("invited");
    expect(statusOf({ status: "nope", attended_at: null })).toBe("invited");
  });

  it("counts each status and the attended split", () => {
    const rows = ["invited", "confirmed", "confirmed", "in_person", "zoom", "youtube", "youtube"].map((status) => ({ status }));
    expect(statusCounts(rows)).toEqual({ invited: 1, confirmed: 2, in_person: 1, zoom: 1, youtube: 2, online: 3, attended: 4, onlineUnknown: 0 });
  });

  it("online without a known channel is its own status; Zoom and YouTube are online too", () => {
    expect(MAIN_STATUSES).toEqual(["invited", "confirmed", "in_person", "online"]);
    expect(ONLINE_VIA).toEqual(["online", "zoom", "youtube"]);
    expect(["invited", "confirmed", "in_person", "online", "zoom", "youtube"].map(mainStatusOf)).toEqual(["invited", "confirmed", "in_person", "online", "online", "online"]);
    expect(isAttendedStatus("online") && isOnlineStatus("online") && isOnlineStatus("youtube")).toBe(true);
    expect(isOnlineStatus("in_person")).toBe(false);
    expect(statusOf({ status: "online" })).toBe("online");
    const rows = ["online", "zoom", "in_person"].map((status) => ({ status }));
    expect(statusCounts(rows)).toMatchObject({ online: 2, onlineUnknown: 1, zoom: 1, in_person: 1, attended: 3 });
  });

  it("a member may report only in person or online", () => {
    expect(["in_person", "online"].every(isPresenceReport)).toBe(true);
    expect(["zoom", "confirmed", "", null].some(isPresenceReport)).toBe(false);
    expect(toGuest({ id: "u", status: "invited", reported_status: "online" }).reported).toBe("online");
    expect(toGuest({ id: "u", status: "invited" }).reported).toBe(null);
  });

  it("the panel stats split attended into in person and online", () => {
    const rows = [
      { year: 2026, church: "N", ga_id: "GA1", status: "in_person", attended_at: "t", created_at: "2026-11-05T15:00:00Z" },
      { year: 2026, church: "N", ga_id: "GA1", status: "youtube", attended_at: "t", created_at: "2026-11-05T15:00:00Z" },
      { year: 2026, church: "N", ga_id: "GA1", status: "confirmed", attended_at: null, created_at: "2026-11-05T15:00:00Z" },
    ];
    expect(buildStats(rows, { year: 2026, today: "2026-11-22" })).toMatchObject({ invited: 3, attended: 2, confirmed: 1, inPerson: 1, online: 1 });
  });
});
