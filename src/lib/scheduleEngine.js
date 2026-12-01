// The schedules engine: fills a month of one schedule (pure functions, no I/O). Generalizes the Porta generator
// (doorSchedule.js) to positions with their own people, week units, and rules that can be switched off; with every
// rule on and a single position it returns exactly what the Porta generator returns for the same seed.
//
// Rules, in order (a later one never overrides an earlier one):
//   0. hard: the person is enabled for the position, marked that day (availability mode, service units), and is
//      not already in another position of the same unit;
//   1. ruleOncePerWeek: nobody twice in the same Monday–Sunday week;
//   2. ruleNoConsecutiveSameSlot: nobody on the same slot in consecutive weeks (consecutive weeks, for week units);
//   3. ruleBalanceLoad: the load stays proportional to how many units each person can cover;
//   4. among equally good candidates the pick is random (seeded), so generating again gives another schedule.
// Rules 1 and 2 give way only when every candidate breaks them; each case is reported in `exceptions`. Units with
// the fewest available people are filled first. A seat nobody can take goes to `uncovered`.
import { SCHEDULE_SLOTS, weekOf, dayNumber } from "@/lib/scheduleCalendar";

// Seeded random numbers (mulberry32): the same seed gives the same schedule.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ruleOn = (v) => v !== false;

function lexLess(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

const usesDays = (type, unit) => type.mode === "availability" && unit.slot !== null;
const availableOn = (person, unit, type) => !usesDays(type, unit) || (person.days || []).includes(unit.slot);
const canFill = (person, position, unit, type) => (person.positionIds || []).includes(position.id) && availableOn(person, unit, type);
const capacityOf = (person, units, type) => Math.max(1, units.filter((u) => availableOn(person, u, type)).length);

export function generate({ type, positions: allPositions, people: allPeople, units, history = [], seed = 1, attempts = 200 }) {
  // Hard rule 0: inactive people and archived positions never enter the draw.
  const positions = allPositions.filter((p) => p.isActive !== false);
  const people = allPeople.filter((p) => p.isActive !== false);
  // Filling one unit at a time can paint itself into a corner, so the month is drawn many times and the draw with
  // the fewest empty seats wins, then the fewest broken rules, then the fairest. (With a single position the empty
  // seats are the same in every draw, so this picks exactly what the Porta generator picks.)
  const pick = rng(seed);
  let best = null;
  for (let i = 0; i < attempts; i++) {
    const r = draw({ type, positions, people, units, history, seed: Math.floor(pick() * 4294967296) });
    const missing = r.uncovered.reduce((n, u) => n + u.missing, 0);
    const weekBreaks = r.exceptions.filter((e) => e.rule === "week").length;
    const loads = people.map((p) => r.counts.get(p.id) / capacityOf(p, units, type));
    const spread = loads.length ? Math.max(...loads) - Math.min(...loads) : 0;
    const key = [missing, weekBreaks, r.exceptions.length - weekBreaks, spread];
    if (!best || lexLess(key, best.key)) best = { r, key };
    if (!best.key[1] && !best.key[2] && i >= 20) break;
  }
  return best.r;
}

function draw({ type, positions, people, units, history, seed }) {
  const rand = rng(seed);
  const rules = { week: ruleOn(type.ruleOncePerWeek), consecutive: ruleOn(type.ruleNoConsecutiveSameSlot), balance: ruleOn(type.ruleBalanceLoad) };
  const capacity = new Map(people.map((p) => [p.id, capacityOf(p, units, type)]));
  const available = (u) => people.filter((p) => positions.some((pos) => canFill(p, pos, u, type))).length;

  const order = units
    .map((u, i) => ({ ...u, i, n: available(u), tie: rand() }))
    .sort((a, b) => a.n - b.n || a.tie - b.tie || a.i - b.i);

  const taken = new Map(people.map((p) => [p.id, []]));
  const around = new Map(people.map((p) => [p.id, []]));
  for (const h of history) if (around.has(h.personId)) around.get(h.personId).push(h);
  const assigned = new Map(); // "date|slot|positionId" -> people
  const uncovered = [];
  const exceptions = [];

  // Smaller is better, compared element by element. rand() is drawn even when rules are off, so the random
  // sequence (and therefore the result) does not depend on the switches.
  const score = (p, u) => {
    const all = taken.get(p.id).concat(around.get(p.id));
    const week = weekOf(u.date);
    let weekRepeats = 0;
    let consecutive = 0;
    for (const t of all) {
      if (weekOf(t.date) === week) weekRepeats++;
      if (t.slot === u.slot && Math.abs(dayNumber(t.date) - dayNumber(u.date)) === 7) consecutive++;
    }
    const load = taken.get(p.id).length / capacity.get(p.id);
    return [rules.week ? weekRepeats : 0, rules.consecutive ? consecutive : 0, rules.balance ? load : 0, rand()];
  };

  for (const u of order) {
    const inUnit = [];
    // The scarcest position of the unit is filled first, so a person who is the only one able to do it is not
    // used up elsewhere (no random draws here, so one-position schedules are unaffected).
    const scarce = positions
      .map((pos, i) => ({ pos, i, n: people.filter((p) => canFill(p, pos, u, type)).length }))
      .sort((a, b) => a.n - b.n || a.i - b.i)
      .map((x) => x.pos);
    for (const pos of scarce) {
      const chosen = [];
      for (let k = 0; k < pos.count; k++) {
        const pool = people.filter((p) => canFill(p, pos, u, type) && !inUnit.includes(p));
        if (!pool.length) break;
        let best = null;
        for (const p of pool) {
          const sc = score(p, u);
          if (!best || lexLess(sc, best.sc)) best = { p, sc };
        }
        chosen.push(best.p);
        inUnit.push(best.p);
        taken.get(best.p.id).push({ date: u.date, slot: u.slot });
        const base = { date: u.date, slot: u.slot, positionId: pos.id, personId: best.p.id, personName: best.p.name };
        if (best.sc[0] > 0) exceptions.push({ ...base, rule: "week" });
        else if (best.sc[1] > 0) exceptions.push({ ...base, rule: "consecutive" });
      }
      assigned.set(`${u.date}|${u.slot}|${pos.id}`, chosen);
      if (chosen.length < pos.count) uncovered.push({ date: u.date, slot: u.slot, positionId: pos.id, missing: pos.count - chosen.length });
    }
  }

  const assignments = [];
  for (const u of units) {
    for (const pos of positions) {
      for (const p of assigned.get(`${u.date}|${u.slot}|${pos.id}`) || []) {
        assignments.push({ date: u.date, slot: u.slot, positionId: pos.id, personId: p.id, personName: p.name });
      }
    }
  }
  const counts = new Map(people.map((p) => [p.id, taken.get(p.id).length]));
  const bySlot = (a, b) => a.date.localeCompare(b.date) || SCHEDULE_SLOTS.indexOf(a.slot) - SCHEDULE_SLOTS.indexOf(b.slot);
  uncovered.sort(bySlot);
  exceptions.sort(bySlot);
  return { assignments, uncovered, exceptions, counts };
}
