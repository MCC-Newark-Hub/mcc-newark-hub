// Visitas (migration 062): who may see, edit and create a visit, and the pure helpers shared by api/visits.js and
// the Visitas tab. Imported by the API, so relative imports only — no "@/".
//
// Access is "full" (everything), "meta" (no notes, request note or contacts) or null (not at all):
//   private (pastoral, not joint): pastor full · admin meta · nobody else
//   joint:   pastor / admin / GA leader full · GA secretary full when secretary_can_see, else meta · clerk meta
//   GA only: pastor / admin / GA leader / GA secretary full · clerk meta
// GA roles only for their own GAs (app_users.ga_ids); clerks only for their churches (clerkCities).
import { clerkCities, inClerkScope } from "./clerkScope.js";

export const VISIT_KINDS = ["pastoral", "ga"];
export const VISIT_REASONS = ["away", "sick", "newcomer", "routine"];
export const VISIT_STATUSES = ["requested", "scheduled", "done", "canceled"];
export const OPEN_STATUSES = ["requested", "scheduled"];
export const STALE_MONTHS = [3, 6, 12];
export const GA_ROLES = ["ga_leader", "ga_secretary"];
export const MEMBER_ID = /^[A-Za-z0-9_-]{1,40}$/;
const GA_ID = /^[A-Za-z0-9_-]{1,40}$/;
export const VISIT_COLS =
  "id,target_kind,member_id,family_id,target_name,guest_phone,guest_address,church,ga_id,kind,joint,reason,status," +
  "request_note,requested_by,requested_by_name,requested_at,scheduled_for,visited_on,leader_member_id,leader_name," +
  "visitors,present_member_ids,notes,secretary_can_see,follow_up_of,created_at,updated_at";

const text = (v, max) => String(v ?? "").trim().slice(0, max);
const orNull = (s) => (s ? s : null);

export function visitProfile(user) {
  return {
    roles: user?.sysRoles?.length ? user.sysRoles : [user?.sysRole].filter(Boolean),
    church: user?.church || "",
    churches: user?.churches || [],
    gaIds: user?.gaIds || [],
  };
}

export const isPrivate = (v) => v.kind === "pastoral" && !v.joint;
const ownGa = (p, v) => !!v.gaId && (p.gaIds || []).includes(v.gaId);
const has = (p, r) => (p?.roles || []).includes(r);
const RANK = { meta: 1, full: 2 };

export function accessOf(profile, v) {
  let best = null;
  const take = (a) => { if (a && (!best || RANK[a] > RANK[best])) best = a; };
  if (has(profile, "pastor")) take("full");
  if (has(profile, "admin")) take(isPrivate(v) ? "meta" : "full");
  if (!isPrivate(v)) {
    if (has(profile, "ga_leader") && ownGa(profile, v)) take("full");
    if (has(profile, "ga_secretary") && ownGa(profile, v)) take(v.joint && !v.secretaryCanSee ? "meta" : "full");
    if (has(profile, "clerk") && inClerkScope(clerkCities(profile), v.church)) take("meta");
  }
  return best;
}

export function redact(v, access) {
  if (access === "full") return { ...v, redacted: false };
  return { ...v, notes: null, requestNote: null, guestPhone: null, guestAddress: null, redacted: true };
}

export function canEdit(profile, v) {
  if (has(profile, "pastor")) return true;
  if (isPrivate(v)) return false;
  if (has(profile, "admin")) return true;
  return GA_ROLES.some((r) => has(profile, r)) && ownGa(profile, v) && accessOf(profile, v) === "full";
}

// input: { kind, joint, gaId }
export function canCreate(profile, input) {
  if (has(profile, "pastor")) return true;
  if (has(profile, "admin") && (input.kind === "ga" || input.joint)) return true;
  if (!GA_ROLES.some((r) => has(profile, r)) || !ownGa(profile, input)) return false;
  return input.kind === "ga" || input.joint === true;
}

export const canCreateAny = (profile) =>
  has(profile, "pastor") || has(profile, "admin") || (GA_ROLES.some((r) => has(profile, r)) && (profile.gaIds || []).length > 0);
export const canSeeReport = (profile) => ["admin", "pastor", "clerk"].some((r) => has(profile, r));

export function toVisit(r) {
  return {
    id: r.id,
    targetKind: r.target_kind,
    memberId: r.member_id || null,
    familyId: r.family_id || null,
    targetName: r.target_name || "",
    guestPhone: r.guest_phone || null,
    guestAddress: r.guest_address || null,
    church: r.church || "",
    gaId: r.ga_id || null,
    kind: r.kind,
    joint: !!r.joint,
    reason: r.reason,
    status: r.status,
    requestNote: r.request_note || null,
    requestedBy: r.requested_by || null,
    requestedByName: r.requested_by_name || "",
    requestedAt: r.requested_at || null,
    scheduledFor: r.scheduled_for || null,
    visitedOn: r.visited_on || null,
    leaderMemberId: r.leader_member_id || null,
    leaderName: r.leader_name || "",
    visitors: Array.isArray(r.visitors) ? r.visitors : [],
    presentMemberIds: Array.isArray(r.present_member_ids) ? r.present_member_ids : [],
    notes: r.notes || null,
    secretaryCanSee: !!r.secretary_can_see,
    followUpOf: r.follow_up_of || null,
    createdAt: r.created_at || null,
    updatedAt: r.updated_at || null,
  };
}

// ---- input -------------------------------------------------------------------------------------------------------
export function cleanDate(s) {
  const v = String(s ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? v : null;
}

const cleanVisitors = (list) =>
  (Array.isArray(list) ? list : []).slice(0, 20)
    .map((x) => ({ memberId: MEMBER_ID.test(String(x?.memberId || "")) ? String(x.memberId) : null, name: text(x?.name, 120) }))
    .filter((x) => x.name)
    .map((x) => (x.memberId ? x : { name: x.name }));
const cleanIds = (list) => [...new Set((Array.isArray(list) ? list : []).map(String).filter((id) => MEMBER_ID.test(id)))].slice(0, 30);

// The "done" part of a visit (create with status done, or the complete action).
export function cleanCompletion(body = {}) {
  const visitedOn = cleanDate(body.visitedOn);
  if (!visitedOn) return { error: "invalid_date" };
  const leaderMemberId = String(body.leaderMemberId || "");
  if (!MEMBER_ID.test(leaderMemberId)) return { error: "invalid_leader" };
  let followUpOn = null;
  if (body.followUpOn) {
    followUpOn = cleanDate(body.followUpOn);
    if (!followUpOn) return { error: "invalid_follow_up" };
  }
  return {
    input: {
      visitedOn,
      leaderMemberId,
      visitors: cleanVisitors(body.visitors),
      presentMemberIds: cleanIds(body.presentMemberIds),
      notes: orNull(text(body.notes, 4000)),
      secretaryCanSee: body.secretaryCanSee === true,
      followUpOn,
    },
  };
}

export function cleanVisitInput(body = {}) {
  const targetKind = body.targetKind;
  if (!["member", "family", "guest"].includes(targetKind)) return { error: "invalid_target" };
  const input = { targetKind, memberId: null, familyId: null, targetName: null, guestPhone: null, guestAddress: null, church: null, gaId: null };
  if (targetKind === "member") {
    if (!MEMBER_ID.test(String(body.memberId || ""))) return { error: "invalid_target" };
    input.memberId = String(body.memberId);
  } else if (targetKind === "family") {
    if (!MEMBER_ID.test(String(body.familyId || ""))) return { error: "invalid_target" };
    input.familyId = String(body.familyId);
  } else {
    input.targetName = text(body.targetName, 120);
    if (!input.targetName) return { error: "invalid_target" };
    input.church = text(body.church, 120);
    if (!input.church) return { error: "invalid_church" };
    input.guestPhone = orNull(text(body.guestPhone, 40));
    input.guestAddress = orNull(text(body.guestAddress, 300));
    if (body.gaId) {
      if (!GA_ID.test(String(body.gaId))) return { error: "invalid_ga" };
      input.gaId = String(body.gaId);
    }
  }
  if (!VISIT_KINDS.includes(body.kind)) return { error: "invalid_kind" };
  if (!VISIT_REASONS.includes(body.reason)) return { error: "invalid_reason" };
  if (!["requested", "done"].includes(body.status)) return { error: "invalid_status" };
  Object.assign(input, { kind: body.kind, joint: body.joint === true, reason: body.reason, status: body.status });
  input.requestNote = orNull(text(body.requestNote, 2000));
  input.scheduledFor = null;
  if (body.scheduledFor) {
    input.scheduledFor = cleanDate(body.scheduledFor);
    if (!input.scheduledFor) return { error: "invalid_date" };
  }
  if (input.status === "done") {
    const c = cleanCompletion(body);
    if (c.error) return c;
    Object.assign(input, c.input);
  } else {
    input.secretaryCanSee = body.secretaryCanSee === true;
  }
  return { input };
}

// Fields an edit may change. Who / kind / target never change (cancel and create a new one instead).
// Returns a snake_case patch for PostgREST.
export function cleanEdit(body = {}, v) {
  const patch = {};
  if (body.reason !== undefined) {
    if (!VISIT_REASONS.includes(body.reason)) return { error: "invalid_reason" };
    patch.reason = body.reason;
  }
  if (body.joint !== undefined) patch.joint = body.joint === true;
  if (body.secretaryCanSee !== undefined) patch.secretary_can_see = body.secretaryCanSee === true;
  if (body.requestNote !== undefined) patch.request_note = orNull(text(body.requestNote, 2000));
  if (v.targetKind === "guest") {
    if (body.guestPhone !== undefined) patch.guest_phone = orNull(text(body.guestPhone, 40));
    if (body.guestAddress !== undefined) patch.guest_address = orNull(text(body.guestAddress, 300));
  }
  if (v.status === "done") {
    if (body.visitedOn !== undefined) {
      const d = cleanDate(body.visitedOn);
      if (!d) return { error: "invalid_date" };
      patch.visited_on = d;
    }
    if (body.visitors !== undefined) patch.visitors = cleanVisitors(body.visitors);
    if (body.presentMemberIds !== undefined) patch.present_member_ids = cleanIds(body.presentMemberIds);
    if (body.notes !== undefined) patch.notes = orNull(text(body.notes, 4000));
    if (body.leaderMemberId !== undefined) {
      if (!MEMBER_ID.test(String(body.leaderMemberId || ""))) return { error: "invalid_leader" };
      patch.leader_member_id = String(body.leaderMemberId);
    }
  }
  return { patch };
}

// ---- families, dates ---------------------------------------------------------------------------------------------
// The GA and church a family visit belongs to: the most common GA among its members (ties: the first member's).
export function placeOfFamily(memberIds, members) {
  const byId = new Map(members.map((m) => [m.id, m]));
  const list = memberIds.map((id) => byId.get(id)).filter(Boolean);
  const count = new Map();
  for (const m of list) if (m.gaId) count.set(m.gaId, (count.get(m.gaId) || 0) + 1);
  let gaId = null;
  let best = 0;
  for (const m of list) if (m.gaId && count.get(m.gaId) > best) { best = count.get(m.gaId); gaId = m.gaId; }
  const church = (list.find((m) => m.gaId === gaId) || list[0])?.church || null;
  return { gaId, church };
}

export const visitDate = (v) => v.visitedOn || v.scheduledFor || String(v.requestedAt || "").slice(0, 10);
export const inRange = (v, from, to) => {
  const d = visitDate(v);
  return (!from || d >= from) && (!to || d <= to);
};
export const sortOpen = (list) => [...list].sort((a, b) => visitDate(a).localeCompare(visitDate(b)) || String(a.id).localeCompare(String(b.id)));
export const sortDone = (list) => [...list].sort((a, b) => visitDate(b).localeCompare(visitDate(a)) || String(a.id).localeCompare(String(b.id)));

export function lastVisitsByMember(visits) {
  const out = {};
  const bump = (id, d) => { if (id && (!out[id] || d > out[id])) out[id] = d; };
  for (const v of visits) {
    if (v.status !== "done" || !v.visitedOn) continue;
    if (v.targetKind === "member") bump(v.memberId, v.visitedOn);
    for (const id of v.presentMemberIds || []) bump(id, v.visitedOn);
  }
  return out;
}

export function monthsAgo(today, months) {
  const [y, m, d] = today.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 - months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

// Members the "Sem visita" list covers for a profile (members: the browser's camelCase list).
export function staleScope(profile, members) {
  if (has(profile, "pastor") || has(profile, "admin")) return members;
  const gaIds = new Set(GA_ROLES.some((r) => has(profile, r)) ? profile.gaIds || [] : []);
  const cities = has(profile, "clerk") ? clerkCities(profile) : undefined;
  return members.filter((m) => (m.gaId && gaIds.has(m.gaId)) || (cities !== undefined && inClerkScope(cities, m.church)));
}

export function staleMembers(members, lastVisits, { months, today }) {
  const cutoff = monthsAgo(today, months);
  return members
    .map((member) => ({ member, lastVisitOn: lastVisits[member.id] || null }))
    .filter((x) => !x.lastVisitOn || x.lastVisitOn < cutoff)
    .sort((a, b) => {
      if (!a.lastVisitOn !== !b.lastVisitOn) return a.lastVisitOn ? 1 : -1;
      return String(a.lastVisitOn || "").localeCompare(String(b.lastVisitOn || "")) || String(a.member.name).localeCompare(String(b.member.name), "pt");
    });
}

// ---- report ------------------------------------------------------------------------------------------------------
const emptyReasons = () => ({ away: 0, sick: 0, newcomer: 0, routine: 0 });
export function buildReport(visits, gas) {
  const gaById = new Map(gas.map((g) => [g.id, g]));
  const churches = new Map();
  const leaders = new Map();
  for (const v of visits) {
    const c = churches.get(v.church) || { church: v.church, done: 0, open: 0, canceled: 0, gas: new Map() };
    const key = v.gaId || "";
    const g = c.gas.get(key) || { gaId: v.gaId || null, name: gaById.get(v.gaId)?.name || "", done: 0, open: 0, canceled: 0, byKind: { pastoral: 0, ga: 0 }, byReason: emptyReasons() };
    const bucket = v.status === "done" ? "done" : v.status === "canceled" ? "canceled" : "open";
    g[bucket]++;
    c[bucket]++;
    if (bucket === "done") {
      g.byKind[v.kind]++;
      g.byReason[v.reason]++;
      if (v.leaderName) leaders.set(v.leaderName, (leaders.get(v.leaderName) || 0) + 1);
    }
    c.gas.set(key, g);
    churches.set(v.church, c);
  }
  return {
    churches: [...churches.values()]
      .map((c) => ({ ...c, gas: [...c.gas.values()].sort((a, b) => (a.gaId ? 0 : 1) - (b.gaId ? 0 : 1) || a.name.localeCompare(b.name, "pt")) }))
      .sort((a, b) => a.church.localeCompare(b.church, "pt")),
    leaders: [...leaders.entries()].map(([name, done]) => ({ name, done })).sort((a, b) => b.done - a.done || a.name.localeCompare(b.name, "pt")),
  };
}

export function reportCsvRows(report, L) {
  const head = [L.church, L.ga, L.done, L.open, L.canceled, L.pastoral, L.gaKind, L.away, L.sick, L.newcomer, L.routine];
  const rows = [head];
  for (const c of report.churches) {
    for (const g of c.gas) {
      rows.push([c.church, g.gaId ? g.name : L.noGa, g.done, g.open, g.canceled, g.byKind.pastoral, g.byKind.ga, g.byReason.away, g.byReason.sick, g.byReason.newcomer, g.byReason.routine].map(String));
    }
  }
  return rows;
}
