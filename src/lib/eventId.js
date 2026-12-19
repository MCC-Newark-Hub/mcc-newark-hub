// EVT001, EVT002… one past the highest existing number. Counting the list instead
// reused an id whenever an older event had been deleted.
export function nextEventId(events) {
  const max = (events || []).reduce((m, e) => Math.max(m, Number(String(e.id).replace(/^EVT/, "")) || 0), 0);
  return "EVT" + String(max + 1).padStart(3, "0");
}

// The event a device opens on: the one it last used, unless that one is already over,
// else the next upcoming active event, else the latest one. today: "YYYY-MM-DD".
// Archived events are left out (unless every event is archived).
export function pickCurrentEvent(events, storedId, today) {
  const open = (events || []).filter((e) => !e.archived_at);
  const list = open.length ? open : events || [];
  const stored = storedId && list.find((e) => e.id === storedId);
  if (stored && (stored.date || "") >= today) return stored;
  const upcoming = list
    .filter((e) => e.status === "active" && (e.date || "") >= today)
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  if (upcoming.length) return upcoming[0];
  return [...list].sort((a, b) => (a.date || "").localeCompare(b.date || "")).pop() || null;
}

// Eventos list: open events in their usual order, archived ones apart (most recently archived first).
export function splitArchived(events) {
  const list = events || [];
  const archived = list
    .filter((e) => e.archived_at)
    .sort((a, b) => String(b.archived_at).localeCompare(String(a.archived_at)));
  return { open: list.filter((e) => !e.archived_at), archived };
}
