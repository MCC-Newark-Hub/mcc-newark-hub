import { describe, it, expect } from "vitest";
import {
  fetchRegistrations, fetchApprovals, fetchMembers, fetchFamilies,
  fetchAssistanceGroups, fetchRosters, fetchEventRegNumbers, fetchEventRegistrations, countMemberRegs,
} from "@/lib/appDataQueries";

// A fake Supabase client that behaves like the API: every request returns at most 1000 rows
// (the slice asked for with .range()), and it records the table, filters and orders used.
function fakeSb(tables) {
  const calls = [];
  const sb = {
    from(table) {
      const q = { table, orders: [], filters: [], range: null };
      const chain = {
        select() { return chain; },
        order(col) { q.orders.push(col); return chain; },
        eq(col, val) { q.filters.push([col, val]); return chain; },
        // "events.archived_at" reads the joined event; a row without one counts as not archived.
        is(col, val) { q.filters.push([col, val]); return chain; },
        range(from, to) {
          q.range = [from, to];
          calls.push(q);
          let rows = tables[table] || [];
          const get = (r, col) => col.split(".").reduce((v, k) => (v == null ? undefined : v[k]), r) ?? null;
          q.filters.forEach(([col, val]) => { rows = rows.filter((r) => get(r, col) === val); });
          return Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null });
        },
      };
      return chain;
    },
  };
  return { sb, calls };
}

const rows = (n, extra) => Array.from({ length: n }, (_, i) => ({ id: "r" + i, ...(extra ? extra(i) : {}) }));

describe("appDataQueries", () => {
  it("loads every registration past the 1000-row cap, newest included", async () => {
    const { sb, calls } = fakeSb({ registrations: rows(2300) });
    const { data, error } = await fetchRegistrations(sb);
    expect(error).toBeNull();
    expect(data).toHaveLength(2300);
    expect(data[2299].id).toBe("r2299");
    expect(calls.map((c) => c.range)).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("orders every read by a unique column last, so pages never overlap", async () => {
    const { sb, calls } = fakeSb({});
    await Promise.all([
      fetchRegistrations(sb), fetchApprovals(sb), fetchMembers(sb), fetchFamilies(sb),
      fetchAssistanceGroups(sb), fetchRosters(sb), fetchEventRegNumbers(sb, "e1"),
    ]);
    expect(calls).toHaveLength(7);
    calls.forEach((c) => expect(c.orders[c.orders.length - 1]).toBe("id"));
    expect(calls.find((c) => c.table === "registrations" && c.filters[0]?.[0] === "events.archived_at").orders).toEqual(["created_at", "id"]);
    expect(calls.find((c) => c.table === "members").orders).toEqual(["name", "id"]);
  });

  it("pages the members table too", async () => {
    const { sb } = fakeSb({ members: rows(1200) });
    const { data } = await fetchMembers(sb);
    expect(data).toHaveLength(1200);
  });

  it("reads one event's registration numbers, every page", async () => {
    const { sb, calls } = fakeSb({ registrations: rows(1500, (i) => ({ event_id: i % 3 === 0 ? "e1" : "e2" })) });
    const { data } = await fetchEventRegNumbers(sb, "e1");
    expect(data).toHaveLength(500);
    expect(calls[0].filters).toEqual([["event_id", "e1"]]);
  });

  it("returns the error and no rows when a page fails", async () => {
    const boom = { message: "boom" };
    const sb = { from: () => { const c = { select: () => c, is: () => c, order: () => c, range: () => Promise.resolve({ data: null, error: boom }) }; return c; } };
    expect(await fetchRegistrations(sb)).toEqual({ data: [], error: boom });
  });

  it("leaves out the registrations of archived events and drops the joined event column", async () => {
    const regs = rows(1200, (i) => ({ event_id: i < 700 ? "EVT002" : "EVT003", events: { archived_at: i < 700 ? "2026-12-15T10:00:00Z" : null } }));
    const { sb } = fakeSb({ registrations: regs });
    const { data, error } = await fetchRegistrations(sb);
    expect(error).toBeNull();
    expect(data).toHaveLength(500);
    expect(data.every((r) => r.event_id === "EVT003" && !("events" in r))).toBe(true);
  });

  it("loads every registration as before when the archive column is missing (migration 064 not applied)", async () => {
    const calls = [];
    const sb = {
      from() {
        const q = {};
        const c = {
          select(cols) { q.cols = cols; return c; }, is() { return c; }, order() { return c; },
          range() {
            calls.push(q.cols);
            return Promise.resolve(q.cols.includes("events!inner") ? { data: null, error: { message: "column events.archived_at does not exist" } } : { data: rows(3), error: null });
          },
        };
        return c;
      },
    };
    const { data, error } = await fetchRegistrations(sb);
    expect(error).toBeNull();
    expect(data).toHaveLength(3);
    expect(calls).toEqual(["*, events!inner(archived_at)", "*"]);
  });

  it("loads one archived event's registrations on demand, every page", async () => {
    const { sb, calls } = fakeSb({ registrations: rows(2100, (i) => ({ event_id: i % 2 ? "EVT002" : "EVT003" })) });
    const { data } = await fetchEventRegistrations(sb, "EVT002");
    expect(data).toHaveLength(1050);
    expect(calls[0].filters).toEqual([["event_id", "EVT002"]]);
  });

  it("counts a member's active registrations in the database, archived events included", async () => {
    const filters = [];
    const ok = { from: () => { const c = { select: () => c, eq: (k, v) => { filters.push([k, v]); return k === "cancelled" ? Promise.resolve({ count: 2, error: null }) : c; } }; return c; } };
    expect(await countMemberRegs(ok, "M1", [])).toBe(2);
    expect(filters).toEqual([["member_id", "M1"], ["cancelled", false]]);
    const failing = { from: () => { const c = { select: () => c, eq: (k) => (k === "cancelled" ? Promise.resolve({ count: null, error: { message: "x" } }) : c) }; return c; } };
    const local = [{ memberId: "M1", cancelled: false }, { memberId: "M1", cancelled: true }, { memberId: "M2", cancelled: false }];
    expect(await countMemberRegs(failing, "M1", local)).toBe(1);
  });
});
