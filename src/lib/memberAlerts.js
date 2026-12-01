// Avisos do Diretório: pure rules that find members whose data needs attention — class (category) that does not
// match their age and marital status, a Situação to promote, missing data, family links out of sync, and a church
// with no attendance (service census) sent lately. Nothing here talks to the database (see memberAlertsData.js).
import { familyIdOf } from "@/lib/family";

// Stable codes stored in members.marital_status / members.membership_status (migration 061).
export const MARITAL_STATUSES = ["single", "married", "widowed", "divorced"];
export const MEMBERSHIP_STATUSES = ["member", "unbaptized_member", "visitor", "frequent_visitor", "assisted", "baptism_candidate"];

// Class by age at the last class promotion (inclusive, in whole years): 0-3 = 0 a 2, Criança = 3 a 6,
// Intermediário = 7 a 10, Adolescente = 11 a 14. Promotions happen in set months (app_settings.class_promotion_months,
// default March and August): a child moves up at the first promotion after the birthday that reaches the next age —
// birthdays from September to March move up in March, April to August in August. The age that counts is the one at
// the end of the latest promotion month that has started (so the alert shows during the promotion month itself).
// From 15 the marital status decides, at any age (no minimum age to marry: some states allow it before 18, and
// emancipation): single → Jovem; married / widowed / divorced → Adulto.
export const CLASS_AGE_RANGES = [
  { category: "0-3", min: 0, max: 2 },
  { category: "Criança", min: 3, max: 6 },
  { category: "Intermediário", min: 7, max: 10 },
  { category: "Adolescente", min: 11, max: 14 },
];
export const DEFAULT_PROMOTION_MONTHS = [3, 8];
export const YOUTH_MIN_AGE = 15;
export const BAPTISM_MIN_AGE = 12;
export const CENSUS_LATE_DAYS = 28;

// Valid promotion months (1–12, sorted, no repeats); the default when none are valid.
export function promotionMonths(months) {
  const list = [...new Set((months || []).map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b);
  return list.length ? list : DEFAULT_PROMOTION_MONTHS;
}

// The latest promotion month that has started on `now`: { year, month, date } where `date` is the month's last day.
export function lastPromotion(now = new Date(), months = DEFAULT_PROMOTION_MONTHS) {
  const list = promotionMonths(months);
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const thisYear = list.filter((x) => x <= m);
  const [year, month] = thisYear.length ? [y, thisYear[thisYear.length - 1]] : [y - 1, list[list.length - 1]];
  return { year, month, date: new Date(year, month, 0) };
}

const MINOR_CATEGORIES = CLASS_AGE_RANGES.map((r) => r.category);
const EVER_MARRIED = ["married", "widowed", "divorced"];

// "YYYY-MM-DD" → { y, m, d }, or null when it is not a real date.
function parseDate(s) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ""));
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d };
}

// Whole years on `now` (local calendar date), or null when the birth date is missing, invalid or in the future.
export function ageOn(birthDate, now = new Date()) {
  const b = parseDate(birthDate);
  if (!b) return null;
  const [y, m, d] = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  let age = y - b.y;
  if (m < b.m || (m === b.m && d < b.d)) age -= 1;
  return age >= 0 ? age : null;
}

// True when the date is real and not after `now`.
export function isValidBirthDate(birthDate, now = new Date()) {
  return ageOn(birthDate, now) !== null;
}

// The class a member should be in, with the reason; null when it can't be told (no birth date, or 15+ with no
// marital status while already Jovem / Adulto — then only the missing-data alert applies).
// `age` is today's age; `promoAge` the age at the last promotion (see lastPromotion), which picks the class.
export function expectedClass(member, now = new Date(), months = DEFAULT_PROMOTION_MONTHS) {
  const age = ageOn(member?.birthDate, now);
  if (age === null) return null;
  const promo = lastPromotion(now, months);
  const promoAge = Math.max(0, ageOn(member.birthDate, promo.date) ?? 0);
  const base = { age, promoAge, promoMonth: promo.month, promoYear: promo.year };
  const range = CLASS_AGE_RANGES.find((r) => promoAge >= r.min && promoAge <= r.max);
  if (range) return { ...base, category: range.category, rule: "age", min: range.min, max: range.max };
  const current = member?.category || "";
  const marital = member?.maritalStatus || "";
  if (EVER_MARRIED.includes(marital)) return { ...base, category: "Adulto", rule: "married" };
  if (marital === "single") return { ...base, category: "Jovem", rule: "single" };
  // No marital status: only move people out of a children's class; leave Jovem / Adulto alone.
  if (MINOR_CATEGORIES.includes(current) || !current) return { ...base, category: "Jovem", rule: "youth" };
  return null;
}

// Members whose class differs from the expected one: [{ member, current, suggested, age, promoAge, rule, … }].
export function classPromotions(members, now = new Date(), months = DEFAULT_PROMOTION_MONTHS) {
  const out = [];
  for (const m of members || []) {
    const exp = expectedClass(m, now, months);
    if (!exp || exp.category === m.category) continue;
    out.push({ ...exp, member: m, current: m.category || "", suggested: exp.category });
  }
  return byName(out);
}

// Members whose Situação should change: [{ member, current, suggested, reason, age }].
//   reason "baptism":   Membro Não Batizado / Assistido aged BAPTISM_MIN_AGE+ → Candidato a Batismo
//   reason "has_role":  has a function (Diácono, Professor, Louvor…) but is not a Membro → Membro
//   reason "cia_member": a children's class (0-3 to Adolescente) marked Membro → Membro Não Batizado
export function statusPromotions(members, now = new Date()) {
  const out = [];
  for (const m of members || []) {
    const status = m.membershipStatus || "";
    if (!status) continue; // missing Situação is a missing-data alert
    const age = ageOn(m.birthDate, now);
    const roles = (m.roles || []).filter(Boolean);
    if (roles.length && status !== "member") {
      out.push({ member: m, current: status, suggested: "member", reason: "has_role", age });
    } else if (status === "member" && MINOR_CATEGORIES.includes(m.category) && !roles.length) {
      out.push({ member: m, current: status, suggested: "unbaptized_member", reason: "cia_member", age });
    } else if ((status === "unbaptized_member" || status === "assisted") && age !== null && age >= BAPTISM_MIN_AGE) {
      out.push({ member: m, current: status, suggested: "baptism_candidate", reason: "baptism", age });
    }
  }
  return byName(out);
}

// Fields a member is missing: "birthDate" | "maritalStatus" | "membershipStatus" | "gender" | "category" | "email".
// Marital status and e-mail are asked from Jovem / Adulto (or age 15+) only. E-mail is checked only when
// `contacts` ({ [memberId]: { hasEmail } }) is given; members absent from it have nothing on file.
export function missingFields(member, { contacts = null, now = new Date() } = {}) {
  const missing = [];
  const age = ageOn(member.birthDate, now);
  const grownUp = (age !== null && age >= YOUTH_MIN_AGE) || ["Jovem", "Adulto"].includes(member.category);
  if (!isValidBirthDate(member.birthDate, now)) missing.push("birthDate");
  if (grownUp && !MARITAL_STATUSES.includes(member.maritalStatus)) missing.push("maritalStatus");
  if (!MEMBERSHIP_STATUSES.includes(member.membershipStatus)) missing.push("membershipStatus");
  if (!member.gender) missing.push("gender");
  if (!member.category) missing.push("category");
  if (contacts && grownUp && !contacts[member.id]?.hasEmail) missing.push("email");
  return missing;
}

// [{ member, missing: [...] }] for every member missing something.
export function incompleteMembers(members, opts = {}) {
  const out = [];
  for (const m of members || []) {
    const missing = missingFields(m, opts);
    if (missing.length) out.push({ member: m, missing });
  }
  return byName(out);
}

// Families out of sync, for the members in `members`:
//   { kind: "one_sided", member, family }  — linked on one side only (member.familyId vs family.memberIds)
//   { kind: "split_groups", family, members, gaIds } — the family's members are in different assistance groups
export function familyIssues(members, families) {
  const list = members || [];
  const fams = families || [];
  const byId = new Map(fams.map((f) => [f.id, f]));
  const out = [];
  for (const m of list) {
    if (m.familyId) {
      const fam = byId.get(m.familyId);
      if (fam && !(fam.memberIds || []).includes(m.id)) out.push({ kind: "one_sided", member: m, family: fam });
    } else {
      const fam = fams.find((f) => (f.memberIds || []).includes(m.id));
      if (fam) out.push({ kind: "one_sided", member: m, family: fam });
    }
  }
  const groups = new Map();
  for (const m of list) {
    const fid = familyIdOf(m, fams);
    if (!fid) continue;
    if (!groups.has(fid)) groups.set(fid, []);
    groups.get(fid).push(m);
  }
  for (const [fid, mems] of groups) {
    const gaIds = [...new Set(mems.map((m) => m.gaId).filter(Boolean))];
    if (gaIds.length > 1 && byId.get(fid)) out.push({ kind: "split_groups", family: byId.get(fid), members: byName(mems.map((member) => ({ member }))).map((x) => x.member), gaIds });
  }
  return out;
}

const cityKey = (church) => String(church || "").split(",")[0].trim().toLowerCase();

// Churches (as given) with no census row in the last CENSUS_LATE_DAYS days. `rows` are service_census rows
// ({ church, service_date }) already limited to that window or wider.
export function lateCensusChurches(churches, rows, now = new Date(), days = CENSUS_LATE_DAYS) {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  const fromIso = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
  const sent = new Set((rows || []).filter((r) => String(r.service_date || "") >= fromIso).map((r) => cityKey(r.church)));
  return [...new Set((churches || []).filter(Boolean))].filter((c) => !sent.has(cityKey(c)));
}

// Every alert for the panel, in display order. Counts of 0 are left out.
export function buildAlerts({ members, families, contacts = null, censusRows = null, churches = [], promotionMonths: months, now = new Date() }) {
  const classList = classPromotions(members, now, months);
  const statusList = statusPromotions(members, now);
  const incomplete = incompleteMembers(members, { contacts, now });
  const fam = familyIssues(members, families);
  const late = censusRows ? lateCensusChurches(churches, censusRows, now) : [];
  return [
    { id: "class", count: classList.length, items: classList },
    { id: "status", count: statusList.length, items: statusList },
    { id: "incomplete", count: incomplete.length, items: incomplete },
    { id: "family", count: fam.length, items: fam },
    { id: "census", count: late.length, items: late },
  ].filter((a) => a.count > 0);
}

// Dismissed alerts come back when their count changes: dismissed is { [alertId]: countWhenDismissed }.
export const visibleAlerts = (alerts, dismissed = {}) => (alerts || []).filter((a) => dismissed[a.id] !== a.count);

function byName(items) {
  return items.sort((a, b) => String(a.member?.name || "").localeCompare(String(b.member?.name || ""), "pt", { sensitivity: "base" }));
}
