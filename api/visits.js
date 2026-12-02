// Vercel serverless function: Visitas (migration 062, server-only table). Every answer goes through accessOf + redact
// (src/lib/visits.js): the pastor sees everything, admin sees private pastoral visits without notes, GA roles see their
// GAs, the Secretaria sees metadata of their churches. The audit log never gets notes, contacts or the person's name.
//
//   POST { action: "list", status?: "open"|"done"|"canceled", from?, to? } → { visits }
//   POST { action: "history", memberId } | { action: "history", familyId }  → { visits }
//   POST { action: "create", ...visit }                                    → { visit, followUp? }
//   POST { action: "update", id, ...fields }                               → { visit }
//   POST { action: "schedule", id, date }                                  → { visit }
//   POST { action: "complete", id, visitedOn, leaderMemberId, visitors?, presentMemberIds?, notes?, secretaryCanSee?, followUpOn? }
//                                                                          → { visit, followUp? }
//   POST { action: "cancel", id }                                          → { visit }
//   POST { action: "stale", months: 3|6|12 }                               → { lastVisits: [{ memberId, lastVisitOn }] }
//   POST { action: "report", from, to }                                    → { report }   admin / pastor / clerk

import { restClient, currentUser } from "./_lib/auth.js";
import {
  VISIT_COLS, OPEN_STATUSES, STALE_MONTHS, GA_ROLES, MEMBER_ID, toVisit, accessOf, redact, canEdit, canCreate, canSeeReport,
  cleanVisitInput, cleanCompletion, cleanEdit, cleanDate, placeOfFamily, lastVisitsByMember, buildReport, inRange, sortOpen, sortDone,
} from "../src/lib/visits.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 1000;
const VISIT_ROLES = ["admin", "pastor", "clerk", ...GA_ROLES];

async function fetchAll(rest, path) {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const r = await rest(`${path}&limit=${PAGE}&offset=${offset}`);
    if (!r.ok) throw new Error(`read_failed:${r.status}`);
    out.push(...(r.data || []));
    if ((r.data || []).length < PAGE) return out;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SESSION_SECRET } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SESSION_SECRET) return res.status(500).json({ error: "server_not_configured" });
  const rest = restClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const fail = (code, error) => res.status(code).json({ error });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    res.setHeader?.("Cache-Control", "no-store");

    const caller = await currentUser(req, rest, SESSION_SECRET);
    if (!caller) return fail(401, "not_signed_in");
    const me = await rest(`app_users?id=eq.${Number(caller.id)}&select=church,churches,ga_ids`);
    const extra = (me.ok && me.data?.[0]) || {};
    const roles = caller.sys_roles?.length ? caller.sys_roles : [caller.sys_role].filter(Boolean);
    const profile = { roles, church: extra.church || "", churches: extra.churches || [], gaIds: extra.ga_ids || [] };
    if (!roles.some((r) => VISIT_ROLES.includes(r))) return fail(403, "forbidden");
    const by = caller.name || String(caller.id);

    const out = (v) => redact(v, accessOf(profile, v));
    const visibleOf = (list) => list.filter((v) => accessOf(profile, v)).map(out);
    const loadAll = async () => (await fetchAll(rest, `visits?select=${VISIT_COLS}&order=requested_at.desc,id`)).map(toVisit);
    const audit = (action, v, details = {}) =>
      rest("audit_log", {
        method: "POST",
        body: { actor_name: caller.name, actor_id: caller.id, actor_role: caller.sys_role, action, entity_type: "visit", entity_id: v.id, entity_label: v.gaId || v.church, details },
      });
    // A visit the caller can see; a visit they can't see at all answers 404, so ids can't be probed.
    const loadOne = async (id) => {
      if (!UUID.test(String(id || ""))) return { error: [404, "not_found"] };
      const r = await rest(`visits?id=eq.${id}&select=${VISIT_COLS}`);
      if (!r.ok) throw new Error(`visit_read_failed:${r.status}`);
      const v = r.data?.[0] && toVisit(r.data[0]);
      if (!v || !accessOf(profile, v)) return { error: [404, "not_found"] };
      if (!canEdit(profile, v)) return { error: [403, "forbidden"], v };
      return { v };
    };
    // onlyOpen: schedule / complete / cancel write only while the visit is still open, so two phones tapping at the
    // same moment can't both record it (the loser gets nothing back and answers 409).
    const patchOne = async (id, patch, { onlyOpen = false } = {}) => {
      const r = await rest(`visits?id=eq.${id}${onlyOpen ? `&status=in.(${OPEN_STATUSES.join(",")})` : ""}&select=${VISIT_COLS}`, {
        method: "PATCH",
        body: { ...patch, updated_at: new Date().toISOString(), updated_by: by },
        prefer: "return=representation",
      });
      if (!r.ok) throw new Error(`visit_update_failed:${r.status}`);
      return r.data?.[0] ? toVisit(r.data[0]) : null;
    };
    const insert = async (row) => {
      const r = await rest(`visits?select=${VISIT_COLS}`, { method: "POST", body: row, prefer: "return=representation" });
      if (!r.ok || !r.data?.[0]) throw new Error(`visit_create_failed:${r.status}`);
      return toVisit(r.data[0]);
    };
    const memberById = async (id) => {
      if (!MEMBER_ID.test(String(id || ""))) return null;
      const r = await rest(`members?id=eq.${encodeURIComponent(id)}&select=id,name,church,ga_id,family_id`);
      if (!r.ok) throw new Error(`member_read_failed:${r.status}`);
      return r.data?.[0] || null;
    };
    const familyMembers = async (family) => {
      const ids = (family.member_ids || []).filter((x) => MEMBER_ID.test(String(x)));
      const or = ids.length ? `or=(family_id.eq.${family.id},id.in.(${ids.join(",")}))` : `family_id=eq.${family.id}`;
      const r = await rest(`members?${or}&select=id,name,church,ga_id,family_id`);
      if (!r.ok) throw new Error(`member_read_failed:${r.status}`);
      const list = (r.data || []).map((m) => ({ id: m.id, gaId: m.ga_id, church: m.church }));
      const order = [...ids, ...list.map((m) => m.id).filter((id) => !ids.includes(id))];
      return { list, order };
    };
    // A family's members from both directions (members.family_id and families.member_ids, CLAUDE.md "Families").
    const familyById = async (familyId) => {
      const f = await rest(`families?id=eq.${encodeURIComponent(familyId)}&select=id,name,member_ids`);
      if (!f.ok) throw new Error(`family_read_failed:${f.status}`);
      return f.data?.[0] || null;
    };
    const secretaryDefault = () => roles.includes("ga_secretary") && !roles.some((r) => ["ga_leader", "pastor", "admin"].includes(r));
    // The visit is already saved when the follow-up is created: a failure here is reported, never turned into an error.
    const followUpOf = async (v, date) => {
      if (!date) return {};
      try {
        return { followUp: out(await followUp(v, date)) };
      } catch (e) {
        console.error("visits follow-up", e?.message);
        return { followUpError: true };
      }
    };
    const followUp = (v, date) =>
      insert({
        target_kind: v.targetKind, member_id: v.memberId, family_id: v.familyId, target_name: v.targetName,
        guest_phone: v.guestPhone, guest_address: v.guestAddress, church: v.church, ga_id: v.gaId, kind: v.kind, joint: v.joint,
        reason: v.reason, status: "scheduled", scheduled_for: date, requested_by: String(caller.id), requested_by_name: by,
        secretary_can_see: v.secretaryCanSee, follow_up_of: v.id, updated_by: by,
      });

    if (body.action === "list") {
      const from = body.from ? cleanDate(body.from) : null;
      const to = body.to ? cleanDate(body.to) : null;
      if ((body.from && !from) || (body.to && !to)) return fail(400, "invalid_date");
      let list = visibleOf(await loadAll()).filter((v) => inRange(v, from, to));
      if (body.status === "open") list = sortOpen(list.filter((v) => OPEN_STATUSES.includes(v.status)));
      else if (body.status === "done" || body.status === "canceled") list = sortDone(list.filter((v) => v.status === body.status));
      else if (body.status !== undefined) return fail(400, "invalid_status");
      return res.status(200).json({ visits: list });
    }

    if (body.action === "history") {
      let match;
      if (body.memberId) {
        const m = await memberById(body.memberId);
        if (!m) return fail(404, "member_not_found");
        const fr = await rest(`families?member_ids=cs.{${m.id}}&select=id`);
        if (!fr.ok) throw new Error(`family_read_failed:${fr.status}`);
        const familyIds = new Set([m.family_id, ...(fr.data || []).map((f) => f.id)].filter(Boolean));
        match = (v) => v.memberId === m.id || v.presentMemberIds.includes(m.id) || (!!v.familyId && familyIds.has(v.familyId));
      } else if (MEMBER_ID.test(String(body.familyId || ""))) {
        match = (v) => v.familyId === String(body.familyId);
      } else return fail(400, "invalid_target");
      return res.status(200).json({ visits: sortDone(visibleOf((await loadAll()).filter(match))) });
    }

    if (body.action === "create") {
      const { error, input } = cleanVisitInput(body);
      if (error) return fail(400, error);
      let presentAllowed = [];
      if (input.targetKind === "member") {
        const m = await memberById(input.memberId);
        if (!m) return fail(404, "member_not_found");
        Object.assign(input, { targetName: m.name, church: m.church, gaId: m.ga_id || null });
      } else if (input.targetKind === "family") {
        const family = await familyById(input.familyId);
        if (!family) return fail(404, "family_not_found");
        const { list, order } = await familyMembers(family);
        const place = placeOfFamily(order, list);
        presentAllowed = order;
        Object.assign(input, { targetName: family.name, church: place.church, gaId: place.gaId });
      } else if (input.gaId) {
        const g = await rest(`assistance_groups?id=eq.${encodeURIComponent(input.gaId)}&select=id,church`);
        if (!g.ok || !g.data?.[0]) return fail(400, "invalid_ga");
      }
      if (!input.church) return fail(409, "no_church");
      if (input.kind === "ga" && !input.gaId) return fail(400, "no_ga");
      if (!canCreate(profile, input)) return fail(403, "forbidden");

      const row = {
        target_kind: input.targetKind, member_id: input.memberId, family_id: input.familyId, target_name: input.targetName,
        guest_phone: input.guestPhone, guest_address: input.guestAddress, church: input.church, ga_id: input.gaId,
        kind: input.kind, joint: input.joint, reason: input.reason, request_note: input.requestNote,
        requested_by: String(caller.id), requested_by_name: by,
        status: input.status === "requested" && input.scheduledFor ? "scheduled" : input.status,
        scheduled_for: input.scheduledFor,
        secretary_can_see: input.secretaryCanSee || (input.joint && secretaryDefault()),
        updated_by: by,
      };
      if (input.status === "done") {
        const leader = await memberById(input.leaderMemberId);
        if (!leader) return fail(400, "invalid_leader");
        Object.assign(row, {
          visited_on: input.visitedOn, leader_member_id: leader.id, leader_name: leader.name, visitors: input.visitors, notes: input.notes,
          present_member_ids: input.targetKind === "family" ? input.presentMemberIds.filter((id) => presentAllowed.includes(id)) : [],
        });
      }
      const v = await insert(row);
      // audit_log is readable with the public key: no kind, reason or joint (they say "a private visit to someone sick")
      await audit("visit_created", v, { status: v.status });
      const fu = input.status === "done" ? await followUpOf(v, input.followUpOn) : {};
      return res.status(200).json({ visit: out(v), ...fu });
    }

    if (["update", "schedule", "complete", "cancel"].includes(body.action)) {
      const one = await loadOne(body.id);
      if (one.error) return fail(...one.error);
      const v = one.v;
      let patch;

      if (body.action === "update") {
        const c = cleanEdit(body, v);
        if (c.error) return fail(400, c.error);
        patch = c.patch;
        const next = { ...v, joint: patch.joint ?? v.joint };
        if (!canCreate(profile, next)) return fail(403, "forbidden"); // e.g. a GA user making a visit private
        if (next.joint && secretaryDefault()) patch.secretary_can_see = true; // never lock themselves out
        if (patch.leader_member_id) {
          const leader = await memberById(patch.leader_member_id);
          if (!leader) return fail(400, "invalid_leader");
          patch.leader_name = leader.name;
        }
      } else if (!OPEN_STATUSES.includes(v.status)) {
        return fail(409, "not_open");
      } else if (body.action === "schedule") {
        const date = cleanDate(body.date);
        if (!date) return fail(400, "invalid_date");
        patch = { status: "scheduled", scheduled_for: date };
      } else if (body.action === "cancel") {
        patch = { status: "canceled" };
      } else {
        const c = cleanCompletion(body);
        if (c.error) return fail(400, c.error);
        const leader = await memberById(c.input.leaderMemberId);
        if (!leader) return fail(400, "invalid_leader");
        let present = [];
        if (v.targetKind === "family" && v.familyId) {
          const { order } = await familyMembers((await familyById(v.familyId)) || { id: v.familyId, member_ids: [] });
          present = c.input.presentMemberIds.filter((id) => order.includes(id));
        }
        patch = {
          status: "done", visited_on: c.input.visitedOn, leader_member_id: leader.id, leader_name: leader.name,
          visitors: c.input.visitors, present_member_ids: present, notes: c.input.notes,
          ...(v.joint && secretaryDefault() ? { secretary_can_see: true }
            : v.joint && body.secretaryCanSee !== undefined ? { secretary_can_see: c.input.secretaryCanSee } : {}),
        };
        body.followUpOn = c.input.followUpOn;
      }

      const lifecycle = body.action !== "update";
      const saved = await patchOne(v.id, patch, { onlyOpen: lifecycle });
      if (!saved) {
        if (!lifecycle) return fail(404, "not_found");
        const again = await rest(`visits?id=eq.${v.id}&select=id,status`);
        return again.ok && again.data?.[0] ? fail(409, "not_open") : fail(404, "not_found");
      }
      await audit(`visit_${body.action === "update" ? "updated" : body.action === "complete" ? "completed" : body.action === "schedule" ? "scheduled" : "canceled"}`, saved, { status: saved.status });
      const fu = body.action === "complete" ? await followUpOf(saved, body.followUpOn) : {};
      return res.status(200).json({ visit: out(saved), ...fu });
    }

    if (body.action === "stale") {
      const months = Number(body.months);
      if (!STALE_MONTHS.includes(months)) return fail(400, "invalid_months");
      const done = (await loadAll()).filter((v) => v.status === "done" && accessOf(profile, v));
      const last = lastVisitsByMember(done);
      return res.status(200).json({ lastVisits: Object.entries(last).map(([memberId, lastVisitOn]) => ({ memberId, lastVisitOn })) });
    }

    if (body.action === "report") {
      if (!canSeeReport(profile)) return fail(403, "forbidden");
      const from = cleanDate(body.from);
      const to = cleanDate(body.to);
      if (!from || !to || from > to) return fail(400, "invalid_date");
      const g = await rest("assistance_groups?select=id,name,church");
      if (!g.ok) throw new Error(`gas_read_failed:${g.status}`);
      const list = (await loadAll()).filter((v) => accessOf(profile, v) && inRange(v, from, to));
      return res.status(200).json({ report: buildReport(list, g.data || []) });
    }

    return fail(400, "unknown_action");
  } catch (e) {
    console.error("visits", e?.message);
    return fail(500, "server_error");
  }
}
