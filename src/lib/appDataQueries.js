// Reads for the tables that grow with every event (registrations, members…). Each one goes
// through fetchAllRows, because a plain select stops at 1000 rows without any error: with
// registrations in created_at order, the newest (the current event's) would be the ones lost.
// Every order ends in "id" so the pages never overlap or skip a row.
import { fetchAllRows } from "@/lib/fetchAllRows";

export function fetchRegistrations(sb) {
  return fetchAllRows(() => sb.from("registrations").select("*").order("created_at").order("id"));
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
