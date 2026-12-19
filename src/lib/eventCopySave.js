import { sb } from "@/lib/supabase";
import { mapReg, mapRoster } from "@/hooks/useAppData";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { localChurchesOf } from "@/lib/carryOver";
import { buildEventCopyRegs, copiedEventRow, copiedRosterRows } from "@/lib/eventCopy";

// Supabase calls of "Criar a partir deste"; the rules are in eventCopy.js.

const CHUNK = 200;

// Everything the dialog needs from the source event: its teams, its registrations (read
// from the database: an archived event's are not loaded in the app) and the home polo's
// churches (the carry-over order uses them). → { rosters, regs, localChurches } or { error }.
export async function loadCopySources(sourceEventId) {
  const [rosRes, regRes, groups, links, churches] = await Promise.all([
    sb.from("rosters").select("*").eq("event_id", sourceEventId),
    fetchAllRows(() => sb.from("registrations").select("*").eq("event_id", sourceEventId).order("id")),
    sb.from("church_groups").select("id,name,kind"),
    sb.from("church_group_members").select("group_id,church_id"),
    sb.from("churches").select("id,display"),
  ]);
  const failed = [rosRes, regRes, groups, links, churches].find((r) => r.error);
  if (failed) return { error: failed.error.message || String(failed.error) };
  return {
    rosters: (rosRes.data || []).map(mapRoster),
    regs: (regRes.data || []).map(mapReg),
    localChurches: localChurchesOf(groups.data, links.data, churches.data),
  };
}

// Creates the event and its teams. → { event, rosters } or { error, stage } (stage "event":
// nothing saved; "teams": the event exists, run insertCopiedTeams again).
export async function createCopiedEvent({ draft, newId, sources, teamNames }) {
  const ev = await sb.from("events").insert(copiedEventRow(draft, newId)).select().single();
  if (ev.error || !ev.data) return { error: ev.error?.message || "evento não salvo", stage: "event" };
  const teams = await insertCopiedTeams({ eventId: newId, sources, teamNames });
  if (teams.error) return { event: ev.data, rosters: null, error: teams.error, stage: "teams" };
  return { event: ev.data, rosters: teams.rosters };
}

// → { rosters } or { error }.
export async function insertCopiedTeams({ eventId, sources, teamNames }) {
  const rows = copiedRosterRows(sources.rosters, teamNames, eventId);
  if (!rows.length) return { rosters: [] };
  const ros = await sb.from("rosters").insert(rows).select();
  if (ros.error) return { error: ros.error.message || String(ros.error) };
  return { rosters: (ros.data || []).map(mapRoster) };
}

// Registers the copied people in `event` (already saved). Reads who is already there first,
// so running it again after a failure only adds the rest. Inserts in chunks and stops at the
// first error. → { saved, waitlisted, error }.
export async function copyRegistrations({ sourceEvent, event, sources, teamNames, members, families, includeWorkers, includeRegs, byName }) {
  const existing = await fetchAllRows(() => sb.from("registrations").select("member_id,member_name,reg_number,cancelled,waitlisted").eq("event_id", event.id).order("id"));
  if (existing.error) return { saved: 0, waitlisted: 0, error: existing.error.message || String(existing.error) };
  const { rows } = buildEventCopyRegs({
    sourceEvent,
    event,
    sourceRegs: sources.regs,
    sourceRosters: sources.rosters.filter((r) => teamNames.includes(r.team)),
    members,
    families,
    localChurches: sources.localChurches,
    includeWorkers,
    includeRegs,
    existingRegs: existing.data,
    today: new Date().toLocaleDateString("en-CA"), // local YYYY-MM-DD (the reg number carries MMDD)
    byName: byName || "Sistema",
  });
  let saved = 0;
  let waitlisted = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { data, error } = await sb.from("registrations").insert(rows.slice(i, i + CHUNK)).select("id,waitlisted");
    if (error) return { saved, waitlisted, error: error.message || String(error) };
    saved += (data || []).length;
    waitlisted += (data || []).filter((r) => r.waitlisted).length;
  }
  return { saved, waitlisted, error: null };
}
