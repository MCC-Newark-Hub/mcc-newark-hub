import { describe, it, expect } from "vitest";
import { cleanProfileInput, SYS_ROLES } from "@/lib/appUserRules";

describe("ga_secretary profile", () => {
  it("is a valid role and keeps its GAs", () => {
    expect(SYS_ROLES).toContain("ga_secretary");
    const { fields, error } = cleanProfileInput({ name: "Sec GA", sysRoles: ["ga_secretary"], gaIds: ["GA1"] });
    expect(error).toBeUndefined();
    expect(fields.ga_ids).toEqual(["GA1"]);
    expect(fields.sys_role).toBe("ga_secretary");
  });
  it("drops GAs for roles that don't use them", () => {
    expect(cleanProfileInput({ name: "X", sysRoles: ["clerk"], gaIds: ["GA1"] }).fields.ga_ids).toEqual([]);
  });
  it("accepts all seven roles at once", () => {
    expect(cleanProfileInput({ name: "X", sysRoles: SYS_ROLES, gaIds: [] }).error).toBeUndefined();
  });
});
