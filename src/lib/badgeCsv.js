// "Crachás CSV" in Inscrições: one line per active registration, with the columns the Canva badge template
// ("Criar em massa") reads. Used by the admin's Inscrições and by the secretary's (their church filter applies).
// Pure — the caller downloads the text.

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

// "NOME NO CRACHÁ" is last so the columns a Canva template already reads keep their place.
export const BADGE_CSV_HEADERS = ["NOME", "SOBRENOME", "EQUIPE", "IGREJA", "CATEGORIA", "LOCAL", "MÊS E ANO", "Nro da Inscrição", "NOME NO CRACHÁ"];

// The name to print: the one set on the registration, else the member's badge name, else the full name.
// (A registration with no badge name of its own carries the full name; see mapReg.)
export function badgeNameOf(r, member) {
  const full = (r.memberName || "").trim();
  const own = (r.badgeName || "").trim();
  if (own && own !== full) return own;
  return (member?.badgeName || "").trim() || own || full;
}

// Active registrations of the event: not cancelled, not on the waitlist. `inScope(church)` narrows it (secretaries).
export function badgeCsvRegs(regs, eventId, inScope = () => true) {
  return (regs || []).filter((r) => r.eventId === eventId && !r.cancelled && !r.waitlisted && inScope(r.church));
}

export function badgeCsvRows(regs, event, members) {
  const date = new Date((event?.date || "") + "T12:00:00");
  const mesAno = Number.isNaN(date.getTime()) ? "" : `${MESES[date.getMonth()]} ${date.getFullYear()}`;
  const local = (event?.location || "").split(",")[0].trim();
  return (regs || []).map((r) => {
    const member = (members || []).find((m) => m.id === r.memberId);
    const full = (r.memberName || "").trim();
    const nome = member?.firstName || full.split(/\s+/)[0] || "";
    const sobrenome = member?.lastName || full.split(/\s+/).slice(1).join(" ");
    return [nome, sobrenome, r.team || "Participante", r.church || "", r.category || "", local, mesAno, r.regNumber || "", badgeNameOf(r, member)];
  });
}

const escape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

// With a BOM so Excel and Canva read the accents as UTF-8.
export const badgeCsvText = (rows) => "﻿" + [BADGE_CSV_HEADERS.join(","), ...rows.map((row) => row.map(escape).join(","))].join("\r\n");

export const badgeCsvFilename = (event, suffix = "") =>
  `crachas-${(event?.name || "evento").replace(/\s+/g, "-")}${suffix ? "-" + suffix.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") : ""}.csv`;

export function downloadBadgeCsv(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Distribution tables ──
// Badges are handed out at tables the admin sets up ("Mesa 1", "Mesa da rua"…). A table takes
// churches and, optionally, groups: a role ("role:Pastor") or a team ("team:Professoras").
// A person whose role or team is on a table goes there, from any church (first such table wins);
// everyone else goes to their church's table, team members included. A church or a group sits
// on one table at most. Each table becomes its own CSV (its own Canva batch).

// First-time default: street table for Philadelphia, Delaware and New York; parking for the rest.
const STREET_DEFAULT = /philadelphia|delaware|new york|,\s*(de|ny)\b/i;
export function defaultBadgeTables(churches, names = ["Mesa da rua", "Mesa do estacionamento"]) {
  const list = churches || [];
  return [
    { name: names[0], churches: list.filter((c) => STREET_DEFAULT.test(c)), groups: [] },
    { name: names[1], churches: list.filter((c) => !STREET_DEFAULT.test(c)), groups: [] },
  ];
}

// Alphabetical by full name, as names appear in the list.
export const sortBadgeRegs = (regs) =>
  [...(regs || [])].sort((a, b) => (a.memberName || "").trim().localeCompare((b.memberName || "").trim(), "pt", { sensitivity: "base" }));

// Puts `value` in `field` ("churches" or "groups") of table `index` only (null = no table).
export const assignToTable = (tables, field, value, index) =>
  tables.map((tb, i) => {
    const rest = (tb[field] || []).filter((x) => x !== value);
    return { ...tb, [field]: i === index ? [...rest, value] : rest };
  });
// "Todas" on a table: `on` moves every value in `values` to table `index`; off takes them all off it.
export const assignAllToTable = (tables, field, values, index, on) =>
  tables.map((tb, i) => {
    const rest = (tb[field] || []).filter((x) => !values.includes(x));
    if (i === index) return { ...tb, [field]: on ? [...rest, ...values] : rest };
    return on ? { ...tb, [field]: rest } : tb;
  });
export const assignChurch = (tables, church, index) => assignToTable(tables, "churches", church, index);

export const roleGroup = (role) => `role:${role}`;
export const teamGroup = (team) => `team:${team}`;
// The roles and teams present, as group keys: roles first, then teams; "Participante" is not a team.
export function badgeGroupOptions(regs) {
  const roles = new Set(), teams = new Set();
  (regs || []).forEach((r) => {
    if (r.role) roles.add(r.role);
    if (r.team && r.team !== "Participante") teams.add(r.team);
  });
  const sort = (set) => [...set].sort((a, b) => a.localeCompare(b, "pt"));
  return [...sort(roles).map(roleGroup), ...sort(teams).map(teamGroup)];
}

// { tables: [{ name, regs }], unassigned: [...] }, every list sorted. `churchOf(reg)` places the person.
export function splitBadgeRegsByTables(regs, tables, churchOf = (r) => r.church || "") {
  const at = new Map();
  (tables || []).forEach((tb, i) => tb.churches.forEach((c) => { if (!at.has(c)) at.set(c, i); }));
  const groupTable = (r) => (tables || []).findIndex((tb) => (tb.groups || []).some((g) => (r.role && g === roleGroup(r.role)) || (r.team && g === teamGroup(r.team))));
  const out = (tables || []).map((tb) => ({ name: tb.name, regs: [] }));
  const unassigned = [];
  (regs || []).forEach((r) => {
    const g = groupTable(r);
    const i = g !== -1 ? g : at.get(churchOf(r));
    (i == null ? unassigned : out[i].regs).push(r);
  });
  return { tables: out.map((tb) => ({ ...tb, regs: sortBadgeRegs(tb.regs) })), unassigned: sortBadgeRegs(unassigned) };
}

// File-name part for a table; repeated or empty names get their position.
export function badgeTableSlugs(tables) {
  const seen = new Set();
  return (tables || []).map((tb, i) => {
    let slug = (tb.name || "").trim() || `mesa ${i + 1}`;
    if (seen.has(slug.toLowerCase())) slug = `${slug} ${i + 1}`;
    seen.add(slug.toLowerCase());
    return slug;
  });
}

// Remembered on this device; null when never set up.
const TABLES_KEY = "mcc_badge_tables";
export function loadBadgeTables() {
  try {
    const v = JSON.parse(localStorage.getItem(TABLES_KEY));
    if (!Array.isArray(v) || !v.length) return null;
    return v.filter((tb) => tb && typeof tb.name === "string" && Array.isArray(tb.churches))
      .map((tb) => ({ name: tb.name, churches: tb.churches.filter((c) => typeof c === "string"), groups: Array.isArray(tb.groups) ? tb.groups.filter((g) => typeof g === "string") : [] }));
  } catch { return null; }
}
export function saveBadgeTables(tables) {
  try { localStorage.setItem(TABLES_KEY, JSON.stringify(tables || [])); } catch { /* not remembered */ }
}
