import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AppDataContext } from "@/context/AppDataContext";

const api = vi.hoisted(() => ({
  listVisits: vi.fn(), staleVisits: vi.fn(), visitReport: vi.fn(), createVisit: vi.fn(), cancelVisit: vi.fn(),
  scheduleVisit: vi.fn(), completeVisit: vi.fn(), updateVisit: vi.fn(), visitHistory: vi.fn(),
}));
vi.mock("@/lib/visitsApi", () => api);
import VisitsTab from "@/sections/assistance/VisitsTab";

const gas = [{ id: "GA1", name: "GA Central", church: "Newark, NJ - EUA" }];
const members = [{ id: "M1", name: "Ana", gaId: "GA1", church: "Newark, NJ - EUA" }, { id: "M2", name: "Beto", gaId: "GA1", church: "Newark, NJ - EUA" }];
const open = { id: "v1", targetKind: "member", memberId: "M1", targetName: "Ana", church: "Newark, NJ - EUA", gaId: "GA1", kind: "ga", joint: false, reason: "sick", status: "requested", requestedByName: "Líder", requestedAt: "2026-11-30T10:00:00Z", visitors: [], presentMemberIds: [], redacted: false };

const renderAs = (user) => render(
  <AppDataContext.Provider value={{ user, gas, members, families: [], notify: vi.fn() }}><VisitsTab lang="pt" /></AppDataContext.Provider>
);

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.listVisits.mockResolvedValue([open]);
  api.staleVisits.mockResolvedValue([{ memberId: "M2", lastVisitOn: "2025-01-01" }]);
});

describe("VisitsTab", () => {
  it("GA leader: open list, new-visit button, no report pill", async () => {
    renderAs({ name: "L", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    expect(await screen.findByText("Ana")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Nova visita/ })).toBeTruthy();
    expect(screen.queryByText("Relatório")).toBeNull();
    expect(screen.getByRole("button", { name: "Registrar visita" })).toBeTruthy();
  });
  it("clerk: report pill, no new-visit button, no actions on cards", async () => {
    renderAs({ name: "C", sysRoles: ["clerk"], church: "Newark, NJ - EUA" });
    expect(await screen.findByText("Ana")).toBeTruthy();
    expect(screen.getByText("Relatório")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Nova visita/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Registrar visita" })).toBeNull();
  });
  it("Sem visita lists the GA's members never or long not visited", async () => {
    renderAs({ name: "L", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    fireEvent.click(await screen.findByText("Sem visita"));
    await waitFor(() => expect(api.staleVisits).toHaveBeenCalledWith(6));
    expect(await screen.findByText("Beto")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Pedir visita" }).length).toBe(2); // Ana never, Beto old
  });
  it("the form offers a GA leader only GA visits and a pastoral request", async () => {
    renderAs({ name: "L", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    fireEvent.click(await screen.findByRole("button", { name: /Nova visita/ }));
    expect(screen.getByLabelText("Visita do GA")).toBeTruthy();
    expect(screen.getByLabelText("Pedir visita pastoral")).toBeTruthy();
    expect(screen.queryByLabelText("Visita pastoral")).toBeNull();
  });
  it("shows the dev notice when there is no API", async () => {
    api.listVisits.mockRejectedValue(new Error("dev_no_api"));
    renderAs({ name: "P", sysRoles: ["pastor"] });
    expect(await screen.findByText(/só funcionam no app publicado/)).toBeTruthy();
  });
  it("cancel asks first and removes the card after the API answers", async () => {
    api.cancelVisit.mockResolvedValue({ ...open, status: "canceled" });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAs({ name: "L", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar visita" }));
    await waitFor(() => expect(api.cancelVisit).toHaveBeenCalledWith("v1"));
    await waitFor(() => expect(screen.queryByText("Ana")).toBeNull());
  });
  it("schedule picks a date in a small form and updates the card", async () => {
    api.scheduleVisit.mockResolvedValue({ ...open, status: "scheduled", scheduledFor: "2026-12-20" });
    renderAs({ name: "L", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    fireEvent.click(await screen.findByRole("button", { name: /Agendar/ }));
    fireEvent.change(screen.getByLabelText(/Data marcada/), { target: { value: "2026-12-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.scheduleVisit).toHaveBeenCalledWith("v1", "2026-12-20"));
    expect(await screen.findByText(/Marcada para/)).toBeTruthy();
  });
  it("the Feitas pill loads done visits of the period", async () => {
    renderAs({ name: "L", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    fireEvent.click(await screen.findByText("Feitas"));
    await waitFor(() => expect(api.listVisits).toHaveBeenCalledWith(expect.objectContaining({ status: "done" })));
  });
});
