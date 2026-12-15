import { describe, it, expect } from "vitest";
import {
  fetchRegistrations, fetchApprovals, fetchMembers, fetchFamilies,
  fetchAssistanceGroups, fetchRosters, fetchEventRegNumbers,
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
        range(from, to) {
          q.range = [from, to];
          calls.push(q);
          let rows = tables[table] || [];
          q.filters.forEach(([col, val]) => { rows = rows.filter((r) => r[col] === val); });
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
    expect(calls.find((c) => c.table === "registrations" && c.filters.length === 0).orders).toEqual(["created_at", "id"]);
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
    const sb = { from: () => { const c = { select: () => c, order: () => c, range: () => Promise.resolve({ data: null, error: boom }) }; return c; } };
    expect(await fetchRegistrations(sb)).toEqual({ data: [], error: boom });
  });
});
