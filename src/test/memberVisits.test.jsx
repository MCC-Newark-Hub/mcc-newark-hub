import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppDataContext } from "@/context/AppDataContext";

const api = vi.hoisted(() => ({ visitHistory: vi.fn() }));
vi.mock("@/lib/visitsApi", () => api);
import MemberVisits from "@/components/directory/MemberVisits";

const wrap = (user) => render(
  <MemoryRouter><AppDataContext.Provider value={{ user }}><MemberVisits lang="pt" memberId="M1" /></AppDataContext.Provider></MemoryRouter>
);

describe("MemberVisits", () => {
  it("lists the visits the viewer may see", async () => {
    api.visitHistory.mockResolvedValue([{ id: "a", status: "done", visitedOn: "2026-11-02", kind: "ga", reason: "sick", leaderName: "Leo" }]);
    wrap({ sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    expect(await screen.findByText(/Enfermo/)).toBeTruthy();
    expect(api.visitHistory).toHaveBeenCalledWith({ memberId: "M1" });
  });
  it("renders nothing for a profile without visits", () => {
    api.visitHistory.mockReset();
    const { container } = wrap({ sysRoles: ["treasurer"] });
    expect(container.textContent).toBe("");
    expect(api.visitHistory).not.toHaveBeenCalled();
  });
});
