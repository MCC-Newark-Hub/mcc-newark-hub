import { describe, it, expect } from "vitest";
import { memberChurchFor } from "@/lib/memberChurch";

const GAS = [{ id: "GA1", name: "Newark 2", church: "Newark, NJ" }, { id: "GA2", name: "NY 1", church: "New York, NY" }];

describe("memberChurchFor", () => {
  it("an editor from another church keeps the member in the member's own church", () => {
    expect(memberChurchFor({ church: "Newark, NJ", gaId: "" }, GAS, "New York, NY")).toBe("Newark, NJ");
  });
  it("follows the chosen group's church", () => {
    expect(memberChurchFor({ church: "New York, NY", gaId: "GA1" }, GAS, "New York, NY")).toBe("Newark, NJ");
  });
  it("a new member without a group takes the editor's church", () => {
    expect(memberChurchFor({ church: "", gaId: "" }, GAS, " Newark, NJ ")).toBe("Newark, NJ");
  });
  it("a group that is not in the list falls back to the member's church", () => {
    expect(memberChurchFor({ church: "Toms River, NJ", gaId: "GAX" }, GAS, "New York, NY")).toBe("Toms River, NJ");
  });
});
