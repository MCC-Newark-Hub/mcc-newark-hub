// Church filter for the Inscrições list. `churchOf(reg)` is the church the list shows
// (the member's current church, falling back to the one saved on the registration).
// "" means every church. Pure, so the list and the CSV exports narrow the same way.

export const NO_CHURCH = "—";

// The churches present in the list, sorted, without the "—" placeholder.
export function regChurchOptions(regs, churchOf) {
  const set = new Set();
  (regs || []).forEach((r) => {
    const c = (churchOf(r) || "").trim();
    if (c && c !== NO_CHURCH) set.add(c);
  });
  return [...set].sort((a, b) => a.localeCompare(b, "pt"));
}

export const inRegChurch = (r, church, churchOf) => !church || (churchOf(r) || "").trim() === church;

export const filterRegsByChurch = (regs, church, churchOf) =>
  church ? (regs || []).filter((r) => inRegChurch(r, church, churchOf)) : regs || [];
