// Reads for the tables that grow with every event (registrations, members…). Each one goes
// through fetchAllRows, because a plain select stops at 1000 rows without any error: with
// registrations in created_at order, the newest (the current event's) would be the ones lost.
// Every order ends in "id" so the pages never overlap or skip a row.
import { fetchAllRows } from "@/lib/fetchAllRows";

// Registrations of the events that are not archived. The inner join on events keeps only
// rows whose event has archived_at NULL; the joined column is dropped before returning.
export async function fetchRegistrations(sb) {
  const res = await fetchAllRows(() =>
    sb.from("registrations").select("*, events!inner(archived_at)").is("events.archived_at", null).order("created_at").order("id")
  );
  // Without migration 064 the join fails: load every registration as before rather than none.
  if (res.error) return fetchAllRows(() => sb.from("registrations").select("*").order("created_at").order("id"));
  return { data: res.data.map(dropJoinedEvent), error: null };
}

// Every registration of one event: an archived event's list, loaded when it is opened.
export function fetchEventRegistrations(sb, eventId) {
  return fetchAllRows(() => sb.from("registrations").select("*").eq("event_id", eventId).order("created_at").order("id"));
}

function dropJoinedEvent(row) {
  const { events: _joined, ...rest } = row;
  return rest;
}

// Active (not cancelled) registrations of a member in any event, archived ones included:
// the member can't be deleted while this is above 0. Asked of the database, because the
// app no longer holds the registrations of archived events.
// If the count fails, falls back to the registrations the app holds (localRegs).
export async function countMemberRegs(sb, memberId, localRegs) {
  const { count, error } = await sb.from("registrations").select("id", { count: "exact", head: true }).eq("member_id", memberId).eq("cancelled", false);
  if (!error) return count || 0;
  return (localRegs || []).filter((r) => r.memberId === memberId && !r.cancelled).length;
}

export function fetchApprovals(sb) {
  return fetchAllRows(() => sb.from("approvals").select("*").order("created_at").order("id"));
}

export function fetchMembers(sb) {
  return fetchAllRows(() => sb.from("members").select("*").order("name").order("id"));
}

export function fetchFamilies(sb) {
  return fetchAllRows(() => sb.from("families").select("*").order("id"));
}

export function fetchAssistanceGroups(sb) {
  return fetchAllRows(() => sb.from("assistance_groups").select("*").order("id"));
}

export function fetchRosters(sb) {
  return fetchAllRows(() => sb.from("rosters").select("*").order("id"));
}

// Every number already taken in one event, when a new registration's number collides.
export function fetchEventRegNumbers(sb, eventId) {
  return fetchAllRows(() => sb.from("registrations").select("reg_number").eq("event_id", eventId).order("id"));
}
