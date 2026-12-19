import { describe, it, expect } from "vitest";
import { pickCurrentEvent, splitArchived } from "@/lib/eventId";

const ev = (id, date, archived_at = null) => ({ id, date, status: "active", archived_at });

describe("archived events", () => {
  it("the app never opens on an archived event, even the one this device used last", () => {
    const events = [ev("EVT002", "2026-09-05", "2026-12-15T10:00:00Z"), ev("EVT003", "2026-12-12"), ev("EVT004", "2027-01-23")];
    expect(pickCurrentEvent(events, "EVT002", "2026-08-01").id).toBe("EVT003");
    expect(pickCurrentEvent(events, null, "2026-12-15").id).toBe("EVT004");
  });

  it("falls back to the latest event when no open one is left, and when every event is archived", () => {
    const past = [ev("EVT002", "2026-09-05", "2026-12-15T10:00:00Z"), ev("EVT003", "2026-12-12")];
    expect(pickCurrentEvent(past, null, "2027-02-01").id).toBe("EVT003");
    const all = [ev("EVT002", "2026-09-05", "2026-12-15T10:00:00Z"), ev("EVT003", "2026-12-12", "2026-12-16T10:00:00Z")];
    expect(pickCurrentEvent(all, null, "2027-02-01").id).toBe("EVT003");
  });

  it("splits the Eventos list: open in their order, archived most recent first", () => {
    const events = [ev("A", "2026-01-01", "2026-03-01T00:00:00Z"), ev("B", "2026-05-01"), ev("C", "2026-06-01", "2026-09-01T00:00:00Z"), ev("D", "2027-01-23")];
    const { open, archived } = splitArchived(events);
    expect(open.map((e) => e.id)).toEqual(["B", "D"]);
    expect(archived.map((e) => e.id)).toEqual(["C", "A"]);
    expect(splitArchived(undefined)).toEqual({ open: [], archived: [] });
  });
});
