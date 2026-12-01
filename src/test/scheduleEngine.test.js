// src/test/scheduleEngine.test.js
import { describe, it, expect } from "vitest";
import { generate } from "@/lib/scheduleEngine";
import { generateSchedule } from "@/lib/doorSchedule";
import { monthUnits, weekOf } from "@/lib/scheduleCalendar";

const ALL_ON = { mode: "availability", unit: "service", ruleOncePerWeek: true, ruleNoConsecutiveSameSlot: true, ruleBalanceLoad: true };
const SLOTS = ["mon", "tue", "wed", "thu", "sat", "ebd", "sun"];
const P = (id, days, positionIds = ["p"]) => ({ id, name: id, days, positionIds });
const on = (r, date, slot) => r.assignments.filter((a) => a.date === date && a.slot === slot);

// The Portaria spec matrix (also in doorSchedule.test.js).
const SPEC = [
  ["w1", ["mon", "sat", "ebd"]], ["w2", ["tue", "thu", "sat", "ebd", "sun"]], ["w3", ["sat", "ebd"]],
  ["w4", ["tue", "sat", "ebd", "sun"]], ["w5", ["sat", "sun"]], ["w6", ["sat", "sun"]], ["w7", ["thu", "sat", "ebd"]],
  ["w8", ["sat", "sun"]], ["w9", ["sat", "sun"]], ["w10", ["mon", "tue", "thu", "ebd", "sun"]],
];
const nov = monthUnits("2026-11", { unit: "service", slots: SLOTS });

describe("generate — same result as the Porta generator", () => {
  it.each([[1, 1], [7, 1], [42, 2], [99, 3]])("seed %i, %i per service", (seed, perService) => {
    const workers = SPEC.map(([id, days]) => ({ id, name: id, days }));
    const history = [{ date: "2026-10-31", slot: "sat", workerId: "w3" }];
    const old = generateSchedule(workers, nov, { seed, perService, history });
    const neu = generate({
      type: ALL_ON, positions: [{ id: "p", count: perService }],
      people: SPEC.map(([id, days]) => P(id, days)), units: nov, seed,
      history: history.map((h) => ({ date: h.date, slot: h.slot, personId: h.workerId })),
    });
    expect(neu.assignments.map((a) => ({ date: a.date, slot: a.slot, workerId: a.personId, workerName: a.personName }))).toEqual(old.assignments);
    expect(neu.uncovered.map((u) => ({ date: u.date, slot: u.slot, missing: u.missing }))).toEqual(old.uncovered);
    expect(neu.exceptions.map((e) => ({ date: e.date, slot: e.slot, workerId: e.personId, workerName: e.personName, rule: e.rule }))).toEqual(old.exceptions);
  });
});

describe("generate — positions", () => {
  const SOM = [{ id: "som", count: 1 }, { id: "proj", count: 1 }];

  it("never puts one person in two positions of the same service", () => {
    const people = [P("a", ["wed"], ["som", "proj"]), P("b", ["wed"], ["som", "proj"])];
    const units = monthUnits("2026-11", { unit: "service", slots: ["wed"] });
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = generate({ type: ALL_ON, positions: SOM, people, units, seed });
      for (const u of units) {
        const ids = on(r, u.date, u.slot).map((a) => a.personId);
        expect(ids).toHaveLength(2);
        expect(new Set(ids).size).toBe(2);
      }
    }
  });

  it("only uses people enabled for the position", () => {
    const people = [P("som-only", ["wed"], ["som"]), P("proj-only", ["wed"], ["proj"])];
    const units = monthUnits("2026-11", { unit: "service", slots: ["wed"] });
    const r = generate({ type: ALL_ON, positions: SOM, people, units });
    for (const a of r.assignments) expect(a.personId.startsWith(a.positionId)).toBe(true);
  });

  it("covers every seat when only one person can do the scarce position (review finding)", () => {
    // A can do Som or Projeção, B only Som: B→Som, A→Projeção covers every Sunday.
    const people = [P("A", ["sun"], ["som", "proj"]), P("B", ["sun"], ["som"])];
    const units = monthUnits("2026-11", { unit: "service", slots: ["sun"] });
    for (let seed = 1; seed <= 50; seed++) {
      const r = generate({ type: ALL_ON, positions: SOM, people, units, seed });
      expect(r.uncovered).toEqual([]);
      for (const u of units) expect(on(r, u.date, u.slot).find((a) => a.positionId === "proj").personId).toBe("A");
    }
  });

  it("never schedules inactive people or archived positions (review finding)", () => {
    const people = [P("on", ["wed"], ["som", "old"]), { ...P("off", ["wed"], ["som", "old"]), isActive: false }];
    const positions = [{ id: "som", count: 1 }, { id: "old", count: 1, isActive: false }];
    const units = monthUnits("2026-11", { unit: "service", slots: ["wed"] });
    const r = generate({ type: ALL_ON, positions, people, units });
    expect(r.assignments.every((a) => a.personId === "on" && a.positionId === "som")).toBe(true);
    expect(r.uncovered.every((x) => x.positionId === "som")).toBe(true);
    expect([...r.counts.keys()]).toEqual(["on"]);
  });

  it("reports missing seats per position and keeps the seats it could fill", () => {
    const units = monthUnits("2026-11", { unit: "service", slots: ["sat"] });
    const r = generate({ type: ALL_ON, positions: [{ id: "p", count: 3 }], people: [P("a", ["sat"]), P("b", ["sat"])], units });
    for (const u of units) expect(on(r, u.date, u.slot)).toHaveLength(2);
    expect(r.uncovered).toHaveLength(units.length);
    expect(r.uncovered.every((x) => x.missing === 1 && x.positionId === "p")).toBe(true);
  });
});

describe("generate — units and modes", () => {
  it("covers only EBD for an EBD-only schedule", () => {
    const units = monthUnits("2026-11", { unit: "service", slots: ["ebd"] });
    const r = generate({ type: ALL_ON, positions: [{ id: "p", count: 1 }], people: [P("t1", ["ebd"]), P("t2", ["ebd"])], units });
    expect(r.assignments.map((a) => a.slot)).toEqual(units.map(() => "ebd"));
  });

  it("fills weeks and ignores days when the unit is a week", () => {
    const units = monthUnits("2026-11", { unit: "week", slots: [] });
    const r = generate({ type: { ...ALL_ON, unit: "week" }, positions: [{ id: "p", count: 1 }], people: [P("ana", []), P("bia", [])], units });
    expect(r.assignments.map((a) => a.date)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(r.assignments.every((a) => a.slot === null)).toBe(true);
    const seq = r.assignments.map((a) => a.personId);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]); // no consecutive weeks
    expect(r.uncovered).toEqual([]);
  });
});

describe("generate — rule switches", () => {
  const units = monthUnits("2026-11", { unit: "service", slots: ["mon", "tue"] });

  it("with the week rule on, nobody serves twice in a week when there is a choice", () => {
    const r = generate({ type: ALL_ON, positions: [{ id: "p", count: 1 }], people: [P("a", ["mon", "tue"]), P("b", ["mon", "tue"])], units, seed: 3 });
    const perWeek = new Map();
    for (const a of r.assignments) {
      const k = `${a.personId}|${weekOf(a.date)}`;
      perWeek.set(k, (perWeek.get(k) || 0) + 1);
    }
    expect(Math.max(...perWeek.values())).toBe(1);
  });

  it("with every rule off, a lone person takes every service and no exception is reported", () => {
    const off = { ...ALL_ON, ruleOncePerWeek: false, ruleNoConsecutiveSameSlot: false, ruleBalanceLoad: false };
    const r = generate({ type: off, positions: [{ id: "p", count: 1 }], people: [P("solo", ["mon", "tue"])], units });
    expect(r.assignments).toHaveLength(units.length);
    expect(r.exceptions).toEqual([]);
  });

  it("with the rules on, the same lone person is reported as an exception", () => {
    const r = generate({ type: ALL_ON, positions: [{ id: "p", count: 1 }], people: [P("solo", ["mon", "tue"])], units });
    expect(r.exceptions.length).toBeGreaterThan(0);
  });

  it("is deterministic for a seed", () => {
    const args = { type: ALL_ON, positions: [{ id: "p", count: 1 }], people: [P("a", ["mon", "tue"]), P("b", ["mon", "tue"]), P("c", ["mon"])], units };
    expect(generate({ ...args, seed: 9 }).assignments).toEqual(generate({ ...args, seed: 9 }).assignments);
  });
});
