// Calendar helpers shared by every schedule (pure functions, no I/O). Moved out of doorSchedule.js so the
// schedules engine, the screens and the calendar read dates the same way.

// Service slots in display order. Sunday holds two services: EBD (morning) and Domingo.
export const SCHEDULE_SLOTS = ["mon", "tue", "wed", "thu", "sat", "ebd", "sun"];

// Which slots happen on each JS weekday (0 = Sunday). Friday has no service.
const SLOTS_BY_WEEKDAY = { 0: ["ebd", "sun"], 1: ["mon"], 2: ["tue"], 3: ["wed"], 4: ["thu"], 6: ["sat"] };

export const slotsOnDate = (date) => SLOTS_BY_WEEKDAY[new Date(date + "T12:00:00").getDay()] || [];

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const isMonthKey = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || "");
// "Dezembro de 2026" / "December 2026" for a "YYYY-MM" key. Only the first letter is capitalized:
// CSS text-transform:capitalize would also turn "de" into "De".
export function monthTitle(key, lang = "pt") {
  const s = new Date(`${key}-01T12:00:00`).toLocaleDateString(lang === "en" ? "en-US" : "pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export function shiftMonth(key, delta) {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

export function addDays(date, n) {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + n);
  return iso(d);
}

// Every service of the month in the given slots: [{ date, slot }] in chronological order.
export function monthServices(key, slots = SCHEDULE_SLOTS) {
  const [y, m] = key.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const out = [];
  for (let d = 1; d <= days; d++) {
    const date = `${key}-${pad(d)}`;
    for (const slot of SLOTS_BY_WEEKDAY[new Date(y, m - 1, d).getDay()] || []) if (slots.includes(slot)) out.push({ date, slot });
  }
  return out;
}

// The weeks of a month for week-unit schedules: every Monday inside the month. A week belongs to the month its
// Monday falls in, so a week never shows in two months.
export function monthWeeks(key) {
  const [y, m] = key.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const out = [];
  for (let d = 1; d <= days; d++) if (new Date(y, m - 1, d).getDay() === 1) out.push(`${key}-${pad(d)}`);
  return out;
}

// The units a schedule fills in a month: services, or weeks (slot null).
export function monthUnits(key, type) {
  if (type.unit === "week") return monthWeeks(key).map((date) => ({ date, slot: null }));
  return monthServices(key, type.slots || SCHEDULE_SLOTS);
}

// Calendar grid for a month: weeks (Sunday first) of { date, day } or null for padding cells.
export function monthGrid(key) {
  const [y, m] = key.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const cells = Array(new Date(y, m - 1, 1).getDay()).fill(null);
  for (let d = 1; d <= days; d++) cells.push({ date: `${key}-${pad(d)}`, day: d });
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Week (Monday to Sunday, the church week) a date belongs to, as the date of its Monday.
export const weekOf = (date) => {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
};
export const dayNumber = (date) => Math.round(new Date(date + "T12:00:00").getTime() / 86400000);

// Inclusive date range shown by each calendar view. Agenda shows five weeks from the date.
export function viewRange(view, date) {
  if (view === "month") {
    const key = date.slice(0, 7);
    const [y, m] = key.split("-").map(Number);
    return { from: `${key}-01`, to: `${key}-${pad(new Date(y, m, 0).getDate())}` };
  }
  if (view === "week") {
    const from = weekOf(date);
    return { from, to: addDays(from, 6) };
  }
  if (view === "day") return { from: date, to: date };
  return { from: date, to: addDays(date, 34) };
}

// rows → Map<date, rows[]>, dates in order, rows in their original order within a day.
export function groupByDay(rows) {
  const out = new Map();
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!out.has(r.date)) out.set(r.date, []);
    out.get(r.date).push(r);
  }
  return out;
}

const normName = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

// The same person on two or more schedules at the same service. Matched by member id, or by name when the person
// is not in the directory. Week-unit rows (slot null) are not services and are ignored.
export function findConflicts(rows) {
  const groups = new Map();
  for (const r of rows) {
    if (!r.slot) continue;
    const person = r.memberId || `name:${normName(r.personName)}`;
    const key = `${r.date}|${r.slot}|${person}`;
    if (!groups.has(key)) groups.set(key, { date: r.date, slot: r.slot, person, typeIds: [] });
    const g = groups.get(key);
    if (!g.typeIds.includes(r.typeId)) g.typeIds.push(r.typeId);
  }
  return [...groups.values()].filter((g) => g.typeIds.length > 1);
}
