// Church filter for the Inscrições list: a checkbox per church, "Todas" on top. The state is the
// list of churches switched OFF, so "todas menos X, Y" is two clicks and a church that shows up later
// is on by default. `churchOf(reg)` is the church the list shows (the member's current church, falling
// back to the one saved on the registration); a registration with none counts as NO_CHURCH. Pure, so
// the list and the CSV exports narrow the same way.

export const NO_CHURCH = "—";

export const regChurchKey = (r, churchOf) => (churchOf(r) || "").trim() || NO_CHURCH;

// The churches present in the list, sorted, without the "—" placeholder.
export function regChurchOptions(regs, churchOf) {
  const set = new Set();
  (regs || []).forEach((r) => {
    const c = regChurchKey(r, churchOf);
    if (c !== NO_CHURCH) set.add(c);
  });
  return [...set].sort((a, b) => a.localeCompare(b, "pt"));
}

// Same, with NO_CHURCH last when some registration has no church (so it can be switched off too).
export function regChurchFilterOptions(regs, churchOf) {
  const list = regChurchOptions(regs, churchOf);
  return (regs || []).some((r) => regChurchKey(r, churchOf) === NO_CHURCH) ? [...list, NO_CHURCH] : list;
}

export const filterRegsByChurches = (regs, hidden, churchOf) =>
  hidden?.length ? (regs || []).filter((r) => !hidden.includes(regChurchKey(r, churchOf))) : regs || [];

// Toggling one church, or "Todas" (church = null): all on ↔ all off.
export function toggleHiddenChurch(hidden, church, options) {
  if (church == null) return hidden.length ? [] : [...options];
  return hidden.includes(church) ? hidden.filter((c) => c !== church) : [...hidden, church];
}

// The filter button's text: "Todas as igrejas", the one church left, or "3 de 12 igrejas".
export function churchFilterSummary(t, options, hidden) {
  const shown = options.filter((c) => !hidden.includes(c));
  if (shown.length === options.length) return t.regChurchFilterAll;
  if (!shown.length) return t.regChurchFilterNone;
  if (shown.length === 1) return shown[0] === NO_CHURCH ? t.regChurchesNone : shown[0];
  return t.regChurchFilterSome.replace("{n}", shown.length).replace("{total}", options.length);
}
