// Inscrições: group the visible registrations by family, church or class (category). Pure functions; the
// component passes in how to read a registration's family and church, so the grouping follows the same live
// data the table shows (the member's current church, family links in both directions).
import { CATEGORIES } from "@/constants";
import { familyIdOf } from "./family.js";

export const REG_GROUP_KINDS = ["none", "family", "church", "category"];

const byPt = (a, b) => a.localeCompare(b, "pt", { sensitivity: "base" });

// The registration's family as { id, name }, or null. Read through the member record, both link directions.
export function makeFamilyOf(members, families) {
  const memberById = new Map((members || []).map((m) => [m.id, m]));
  const famById = new Map((families || []).map((f) => [f.id, f]));
  return (reg) => {
    const m = memberById.get(reg.memberId);
    if (!m) return null;
    const fid = familyIdOf(m, families);
    if (!fid) return null;
    return { id: fid, name: famById.get(fid)?.name || "" };
  };
}

// Payment counts shown on each group header. "Pendente" is the same rule as the Pendentes tab.
export function regGroupCounts(regs) {
  let paid = 0, pending = 0;
  for (const r of regs) {
    if (r.paid) paid++;
    else if (!r.exempt && !r.cancelled && !r.waitlisted) pending++;
  }
  return { total: regs.length, paid, pending };
}

// [{ key, label, regs, counts }] in display order. `key` null is the catch-all group (no family / no church /
// no class) and always goes last; its label is left to the caller. Rows keep their order inside a group, so
// the table's sort still applies. kind "none" (or unknown) returns null: no grouping.
export function groupRegs(regs, kind, { familyOf, churchOf } = {}) {
  if (!REG_GROUP_KINDS.includes(kind) || kind === "none") return null;
  const keyOf = (r) => {
    if (kind === "family") {
      const f = familyOf ? familyOf(r) : null;
      return f ? { key: f.id, label: f.name } : { key: null };
    }
    if (kind === "church") {
      const c = churchOf ? churchOf(r) : r.church;
      return c && c !== "—" ? { key: c, label: c } : { key: null };
    }
    return r.category ? { key: r.category, label: r.category } : { key: null };
  };
  const groups = new Map();
  for (const r of regs || []) {
    const { key, label } = keyOf(r);
    if (!groups.has(key)) groups.set(key, { key, label: key === null ? "" : label, regs: [] });
    groups.get(key).regs.push(r);
  }
  const rest = groups.get(null);
  groups.delete(null);
  const list = [...groups.values()];
  if (kind === "category") {
    const rank = (c) => { const i = CATEGORIES.indexOf(c); return i === -1 ? CATEGORIES.length : i; };
    list.sort((a, b) => rank(a.key) - rank(b.key) || byPt(a.label, b.label));
  } else {
    list.sort((a, b) => byPt(a.label, b.label) || String(a.key).localeCompare(String(b.key)));
  }
  if (rest) list.push(rest);
  return list.map((g) => ({ ...g, counts: regGroupCounts(g.regs) }));
}
