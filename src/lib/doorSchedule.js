// Escala de Portaria: the original generator. The calendar helpers now live in scheduleCalendar.js and the generic
// engine in scheduleEngine.js; this file goes away with DoorTab in PR 2 of the schedules engine.
import { SCHEDULE_SLOTS, monthServices as servicesIn, weekOf, dayNumber } from "@/lib/scheduleCalendar";
import { rng } from "@/lib/scheduleEngine";

export { slotsOnDate, monthKey, isMonthKey, monthTitle, shiftMonth, monthGrid, weekOf } from "@/lib/scheduleCalendar";
export const DOOR_SLOTS = SCHEDULE_SLOTS;
export const monthServices = (key) => servicesIn(key);

/**
 * Builds the month's schedule.
 * workers: [{ id, name, days: string[] }]  (only active ones)
 * services: monthServices(key)
 * history: [{ date, slot, workerId }] already on the door around this month (the previous month
 *   and, if generated, the next one), so the rules hold across the month boundary.
 * Returns { assignments: [{ date, slot, workerId, workerName }], uncovered: [{ date, slot, missing }],
 *   exceptions: [{ date, slot, workerId, workerName, rule: "week" | "consecutive" }], counts: Map<workerId, n> }
 *
 * Rules, in order (a later one never overrides an earlier one):
 *   0. only people who marked that service day (hard rule);
 *   1. nobody twice in the same Monday–Sunday week (both Sunday services count);
 *   2. nobody on the same service day in consecutive weeks;
 *   3. the load stays proportional to how many services each person can cover;
 *   4. among equally good candidates, the pick is random, so generating again gives another schedule.
 * Rules 1 and 2 are broken only when every available person breaks them, and every such case is
 * reported in `exceptions`. Services with the fewest available people are filled first, so someone
 * who can only do Wednesdays is not used up elsewhere. A service nobody can cover goes to `uncovered`.
 */
export function generateSchedule(workers, services, { perService = 1, seed = 1, history = [], attempts = 200 } = {}) {
  // Picking one service at a time can paint itself into a corner (a later service left with only
  // people who would break a rule), so the month is drawn many times and the draw with the fewest
  // broken rules wins (then the fairest). Every draw is random, so the result still changes on
  // every "Gerar novamente"; the same seed gives the same schedule.
  const pick = rng(seed);
  let best = null;
  for (let i = 0; i < attempts; i++) {
    const r = drawSchedule(workers, services, { perService, seed: Math.floor(pick() * 4294967296), history });
    const weekBreaks = r.exceptions.filter((e) => e.rule === "week").length;
    const loads = workers.map((w) => r.counts.get(w.id) / Math.max(1, services.filter((s) => (w.days || []).includes(s.slot)).length));
    const spread = loads.length ? Math.max(...loads) - Math.min(...loads) : 0;
    const key = [weekBreaks, r.exceptions.length - weekBreaks, spread];
    if (!best || lexLess(key, best.key)) best = { r, key };
    if (!best.key[0] && !best.key[1] && i >= 20) break; // no broken rules: good enough
  }
  return best.r;
}

// a < b, comparing element by element.
function lexLess(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

// One random draw of the month (see generateSchedule).
function drawSchedule(workers, services, { perService, seed, history }) {
  const rand = rng(seed);
  const eligible = (s) => workers.filter((w) => (w.days || []).includes(s.slot));
  const capacityOf = new Map(workers.map((w) => [w.id, Math.max(1, services.filter((s) => (w.days || []).includes(s.slot)).length)]));

  const order = services
    .map((s, i) => ({ ...s, i, n: eligible(s).length, tie: rand() }))
    .sort((a, b) => a.n - b.n || a.tie - b.tie || a.i - b.i);

  const taken = new Map(workers.map((w) => [w.id, []])); // worker -> [{ date, slot }] in this month
  const around = new Map(workers.map((w) => [w.id, []])); // worker -> history entries
  for (const h of history) if (around.has(h.workerId)) around.get(h.workerId).push(h);
  const assigned = new Map(); // "date|slot" -> workers
  const uncovered = [];
  const exceptions = [];

  // Smaller is better, compared key by key.
  const score = (w, s) => {
    const all = taken.get(w.id).concat(around.get(w.id));
    const week = weekOf(s.date);
    let weekRepeats = 0;
    let consecutive = 0;
    for (const t of all) {
      if (weekOf(t.date) === week) weekRepeats++;
      if (t.slot === s.slot && Math.abs(dayNumber(t.date) - dayNumber(s.date)) === 7) consecutive++;
    }
    // Share of their own available services already given; equal shares tie and are drawn at random.
    const load = taken.get(w.id).length / capacityOf.get(w.id);
    return [weekRepeats, consecutive, load, rand()];
  };

  for (const s of order) {
    const chosen = [];
    for (let k = 0; k < perService; k++) {
      const pool = eligible(s).filter((w) => !chosen.includes(w));
      if (!pool.length) break;
      let best = null;
      for (const w of pool) {
        const sc = score(w, s);
        if (!best || lexLess(sc, best.sc)) best = { w, sc };
      }
      chosen.push(best.w);
      taken.get(best.w.id).push({ date: s.date, slot: s.slot });
      if (best.sc[0] > 0) exceptions.push({ date: s.date, slot: s.slot, workerId: best.w.id, workerName: best.w.name, rule: "week" });
      else if (best.sc[1] > 0) exceptions.push({ date: s.date, slot: s.slot, workerId: best.w.id, workerName: best.w.name, rule: "consecutive" });
    }
    assigned.set(`${s.date}|${s.slot}`, chosen);
    if (chosen.length < perService) uncovered.push({ date: s.date, slot: s.slot, missing: perService - chosen.length });
  }

  const assignments = [];
  for (const s of services) {
    for (const w of assigned.get(`${s.date}|${s.slot}`) || []) assignments.push({ date: s.date, slot: s.slot, workerId: w.id, workerName: w.name });
  }
  const counts = new Map(workers.map((w) => [w.id, taken.get(w.id).length]));
  const bySlot = (a, b) => a.date.localeCompare(b.date) || DOOR_SLOTS.indexOf(a.slot) - DOOR_SLOTS.indexOf(b.slot);
  uncovered.sort(bySlot);
  exceptions.sort(bySlot);
  return { assignments, uncovered, exceptions, counts };
}

// Groups rows { service_date, slot, worker_name } by date → slot → names, for the calendar.
export function groupByDate(rows) {
  const out = new Map();
  for (const r of rows) {
    const day = out.get(r.service_date) || {};
    (day[r.slot] = day[r.slot] || []).push(r.worker_name);
    out.set(r.service_date, day);
  }
  return out;
}
