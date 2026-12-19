import { describe, it, expect } from "vitest";
import { mergeFreshRegs } from "@/lib/regRefresh";

describe("mergeFreshRegs: catch-up reload of registrations", () => {
  it("adds registrations made elsewhere while the page was asleep", () => {
    const local = [{ id: "a", regNumber: "001" }];
    const fresh = [{ id: "a", regNumber: "001" }, { id: "b", regNumber: "058", memberId: "M213" }];
    expect(mergeFreshRegs(local, fresh).map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("drops rows deleted elsewhere and takes the server's version of each row", () => {
    const local = [{ id: "a", regNumber: "001", paid: false }, { id: "gone", regNumber: "002" }];
    const fresh = [{ id: "a", regNumber: "001", paid: true }];
    expect(mergeFreshRegs(local, fresh)).toEqual([{ id: "a", regNumber: "001", paid: true }]);
  });

  it("keeps our own registrations still being saved, until the server has them", () => {
    const local = [{ id: "tmp-003", regNumber: "003" }];
    expect(mergeFreshRegs(local, []).map((r) => r.id)).toEqual(["tmp-003"]);
    expect(mergeFreshRegs(local, [{ id: "real", regNumber: "003" }]).map((r) => r.id)).toEqual(["real"]);
  });

  it("keeps the registrations of archived events opened here: the reload leaves those events out", () => {
    const local = [{ id: "old1", regNumber: "A-1", eventId: "EVT002" }, { id: "x", regNumber: "B-1", eventId: "EVT003" }];
    const fresh = [{ id: "x", regNumber: "B-1", eventId: "EVT003" }];
    expect(mergeFreshRegs(local, fresh, new Set(["EVT002"])).map((r) => r.id)).toEqual(["x", "old1"]);
    expect(mergeFreshRegs(local, fresh).map((r) => r.id)).toEqual(["x"]);
  });
});
