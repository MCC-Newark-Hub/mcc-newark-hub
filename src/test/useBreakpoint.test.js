import { describe, it, expect } from "vitest";
import { breakpointFor, TABLET_MIN, DESKTOP_MIN } from "@/hooks/useBreakpoint";

describe("breakpointFor", () => {
  it("matches the CSS tiers at their edges", () => {
    expect(breakpointFor(375)).toBe("phone");
    expect(breakpointFor(767)).toBe("phone");
    expect(breakpointFor(768)).toBe("tablet");
    expect(breakpointFor(1024)).toBe("tablet");
    expect(breakpointFor(1199)).toBe("tablet");
    expect(breakpointFor(1200)).toBe("desktop");
    expect([TABLET_MIN, DESKTOP_MIN]).toEqual([768, 1200]);
  });
});
