// src/test/scheduleCalendar.test.js
import { describe, it, expect } from "vitest";
import {
  SCHEDULE_SLOTS, monthServices, monthWeeks, monthUnits, weekOf, addDays, viewRange, groupByDay, findConflicts,
} from "@/lib/scheduleCalendar";

describe("scheduleCalendar", () => {
  it("lists only the schedule's slots", () => {
    const ebd = monthServices("2026-11", ["ebd"]);
    expect(ebd.map((s) => s.date)).toEqual(["2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29"]);
    expect(ebd.every((s) => s.slot === "ebd")).toBe(true);
    expect(monthServices("2026-11").length).toBeGreaterThan(ebd.length);
    expect(SCHEDULE_SLOTS).toEqual(["mon", "tue", "wed", "thu", "sat", "ebd", "sun"]);
  });

  it("gives a week to the month its Monday falls in (Nov 30 2026 is a Monday)", () => {
    expect(monthWeeks("2026-11")).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(monthWeeks("2026-12")[0]).toBe("2026-12-07");
    expect(monthWeeks("2026-12")).not.toContain("2026-11-30");
  });

  it("builds units by the type's unit", () => {
    expect(monthUnits("2026-11", { unit: "week", slots: [] })[0]).toEqual({ date: "2026-11-02", slot: null });
    expect(monthUnits("2026-11", { unit: "service", slots: ["ebd"] })[0]).toEqual({ date: "2026-11-01", slot: "ebd" });
  });

  it("adds days across months", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("returns the range of each calendar view", () => {
    expect(viewRange("month", "2026-11-18")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(viewRange("week", "2026-11-18")).toEqual({ from: "2026-11-16", to: "2026-11-22" });
    expect(viewRange("day", "2026-11-18")).toEqual({ from: "2026-11-18", to: "2026-11-18" });
    expect(viewRange("agenda", "2026-11-18")).toEqual({ from: "2026-11-18", to: "2026-12-22" });
    expect(weekOf("2026-11-22")).toBe("2026-11-16");
  });

  it("groups rows by day in date order", () => {
    const m = groupByDay([{ date: "2026-11-04", id: 2 }, { date: "2026-11-02", id: 1 }, { date: "2026-11-04", id: 3 }]);
    expect([...m.keys()]).toEqual(["2026-11-02", "2026-11-04"]);
    expect(m.get("2026-11-04").map((r) => r.id)).toEqual([2, 3]);
  });

  it("flags a member on two schedules at the same service, by member id or by name", () => {
    const c = findConflicts([
      { typeId: "porta", date: "2026-11-04", slot: "wed", memberId: "m1", personName: "José" },
      { typeId: "som", date: "2026-11-04", slot: "wed", memberId: "m1", personName: "José Silva" },
      { typeId: "porta", date: "2026-11-04", slot: "wed", memberId: null, personName: "Ana" },
      { typeId: "flores", date: "2026-11-04", slot: "wed", memberId: null, personName: "ana " },
      { typeId: "som", date: "2026-11-05", slot: "thu", memberId: "m1", personName: "José" },
      { typeId: "flores", date: "2026-11-02", slot: null, memberId: "m1", personName: "José" },
    ]);
    expect(c).toEqual([
      { date: "2026-11-04", slot: "wed", person: "m1", typeIds: ["porta", "som"] },
      { date: "2026-11-04", slot: "wed", person: "name:ana", typeIds: ["porta", "flores"] },
    ]);
  });

  it("does not flag the same schedule twice", () => {
    expect(findConflicts([
      { typeId: "som", date: "2026-11-04", slot: "wed", memberId: "m1", personName: "J" },
      { typeId: "som", date: "2026-11-04", slot: "wed", memberId: "m1", personName: "J" },
    ])).toEqual([]);
  });
});
