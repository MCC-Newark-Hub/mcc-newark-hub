// src/test/scheduleData.test.js
import { describe, it, expect, vi, beforeEach } from "vitest";

// Chainable stand-in for the Supabase client (same pattern as doorData.test.jsx): each awaited query is recorded
// in `calls` and answered by `handler`.
const calls = [];
let handler = () => ({ data: [], error: null });
vi.mock("@/lib/supabase", () => ({
  sb: {
    from: (table) => {
      const q = { table, op: null, args: null, filters: [] };
      const chain = {
        select: () => { if (!q.op) q.op = "select"; return chain; },
        insert: (rows) => { q.op = "insert"; q.args = rows; return chain; },
        delete: () => { q.op = "delete"; return chain; },
        eq: (col, val) => { q.filters.push([col, val]); return chain; },
        order: () => chain, maybeSingle: () => chain,
        then: (res, rej) => { calls.push(q); return Promise.resolve(handler(q)).then(res, rej); },
      };
      return chain;
    },
  },
}));

const { mapType, mapPosition, toAssignmentRows, replaceScheduleMonth, fetchScheduleConfig } = await import("@/lib/scheduleData");

beforeEach(() => { calls.length = 0; });

describe("mappers", () => {
  it("maps a schedule type row", () => {
    const t = mapType({ id: "t1", slug: "som", name_pt: "Som/Projeção", name_en: "Sound", color: "#4338ca", icon: "speaker", team_id: "tm", mode: "availability", unit: "service", slots: ["wed"], rule_once_per_week: true, rule_no_consecutive_same_slot: false, rule_balance_load: true, is_active: true, sort_order: 5 });
    expect(t).toEqual({ id: "t1", slug: "som", namePt: "Som/Projeção", nameEn: "Sound", color: "#4338ca", icon: "speaker", teamId: "tm", mode: "availability", unit: "service", slots: ["wed"], ruleOncePerWeek: true, ruleNoConsecutiveSameSlot: false, ruleBalanceLoad: true, isActive: true, sortOrder: 5 });
  });

  it("fills empty filter arrays on a position", () => {
    expect(mapPosition({ id: "p", type_id: "t", name_pt: "Porta", name_en: "Door", count: 2, roles: null, instruments: null, gender: null, is_active: true, sort_order: 1 }))
      .toMatchObject({ roles: [], instruments: [], gender: null, count: 2, typeId: "t" });
  });
});

describe("toAssignmentRows", () => {
  it("turns engine output into table rows", () => {
    expect(toAssignmentRows("t1", "2026-11", [{ date: "2026-11-04", slot: "wed", positionId: "p", personId: "x", personName: "Ana" }]))
      .toEqual([{ type_id: "t1", month: "2026-11", service_date: "2026-11-04", slot: "wed", position_id: "p", person_id: "x", person_name: "Ana" }]);
  });
});

describe("fetchScheduleConfig", () => {
  it("loads and maps types and positions", async () => {
    handler = (q) => ({ data: q.table === "schedule_types" ? [{ id: "t", slug: "som", slots: null }] : [{ id: "p", type_id: "t", roles: ["x"] }], error: null });
    const { types, positions, error } = await fetchScheduleConfig();
    expect(error).toBeNull();
    expect(types[0]).toMatchObject({ id: "t", slug: "som", slots: [] });
    expect(positions[0]).toMatchObject({ id: "p", typeId: "t", roles: ["x"] });
  });
});

describe("replaceScheduleMonth", () => {
  const OLD = [{ id: "a1", type_id: "t1", month: "2026-11", service_date: "2026-11-04", slot: "wed", position_id: "p", person_id: "x", person_name: "Ana" }];
  const NEW = [{ type_id: "t1", month: "2026-11", service_date: "2026-11-04", slot: "wed", position_id: "p", person_id: "y", person_name: "Bia" }];

  it("only touches the given schedule and month", async () => {
    handler = (q) => (q.op === "insert" ? { data: NEW, error: null } : { data: OLD, error: null });
    await replaceScheduleMonth("t1", "2026-11", NEW);
    for (const c of calls.filter((c) => c.op !== "insert")) expect(c.filters).toEqual([["type_id", "t1"], ["month", "2026-11"]]);
  });

  it("puts the old rows back when the insert fails", async () => {
    handler = (q) => {
      if (q.op === "select") return { data: OLD, error: null };
      if (q.op === "insert" && q.args === NEW) return { data: null, error: { message: "timeout" } };
      return { data: [], error: null };
    };
    const { data, error } = await replaceScheduleMonth("t1", "2026-11", NEW);
    expect(error).toEqual({ message: "timeout" });
    expect(data).toBeNull();
    expect(calls.filter((c) => c.op === "insert").map((c) => c.args)).toEqual([NEW, OLD]);
  });

  it("stops before deleting when the old rows can't be read", async () => {
    handler = (q) => (q.op === "select" ? { data: null, error: { message: "down" } } : { data: [], error: null });
    const { error } = await replaceScheduleMonth("t1", "2026-11", NEW);
    expect(error).toEqual({ message: "down" });
    expect(calls.some((c) => c.op === "delete")).toBe(false);
  });
});
