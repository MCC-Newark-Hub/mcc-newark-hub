import { describe, it, expect } from "vitest";
import { STRINGS } from "@/i18n/strings";

const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));

describe("visits strings", () => {
  it("PT and EN have the same keys, none empty", () => {
    const pt = keys(STRINGS.pt.visits).sort();
    expect(pt.length).toBeGreaterThan(40);
    expect(keys(STRINGS.en.visits).sort()).toEqual(pt);
    for (const lang of ["pt", "en"]) for (const k of pt) expect(k.split(".").reduce((o, x) => o[x], STRINGS[lang].visits)).toBeTruthy();
  });
});
