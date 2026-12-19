// Registrations reloaded from the database (the app came back to the screen, or the live
// connection reconnected) replace the local list, except our own optimistic entries
// ("tmp-…" ids) whose insert hasn't been confirmed yet, and the registrations of archived
// events opened in this session (keepEventIds): the reload leaves those events out.
export function mergeFreshRegs(local, fresh, keepEventIds) {
  const numbers = new Set((fresh || []).map((r) => r.regNumber));
  const keep = keepEventIds || new Set();
  const kept = (local || []).filter(
    (r) => (String(r.id || "").startsWith("tmp-") || keep.has(r.eventId)) && !numbers.has(r.regNumber)
  );
  return [...(fresh || []), ...kept];
}
