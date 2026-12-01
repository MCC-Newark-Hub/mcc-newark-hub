import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

const updates = vi.hoisted(() => []);
vi.mock("@/lib/supabase", () => ({
  sb: { from: () => ({ update: (row) => { updates.push(row); return { eq: () => ({ select: () => Promise.resolve({ data: [{}], error: null }) }) }; } }) },
}));
vi.mock("@/views/admin/KitchenTab", () => ({ default: () => null }));
vi.mock("@/views/admin/KitchenPlanningTab", () => ({ default: () => null }));
vi.mock("@/views/admin/ReportsTab", () => ({ default: () => null }));
vi.mock("@/components/MemberFunctionsView", () => ({ default: () => null }));
import TeamLeaderView from "@/views/TeamLeaderView";

const event = { id: "E", name: "Seminário", prefix: "SEM" };
const members = [
  { id: "m1", name: "Marcos Martins", category: "Adulto", church: "Newark, NJ", roles: [] },
  { id: "m2", name: "Silvia Barreto", category: "Adulto", church: "Newark, NJ", roles: [] },
  { id: "m3", name: "Anna Trafalski", category: "Adulto", church: "Newark, NJ", roles: [] },
  { id: "m4", name: "Paula Professora", category: "Adulto", church: "Newark, NJ", roles: ["Professor(a) de Crianças"] },
];
const rosters = [{ id: "R1", eventId: "E", team: "Professoras", memberIds: ["m1", "m2", "m3", "m4"],
  assignments: { m1: "Coordenação", m2: "0-3", _funcs: { m2: ["Louvor"] } } }];

const renderLeader = () => {
  render(<TeamLeaderView event={event} regs={[]} members={members} setMembers={() => {}} rosters={rosters} setRosters={() => {}}
    user={{ name: "Líder", sysRole: "team_leader", sysRoles: ["team_leader"], teamLeads: ["Professoras"] }} notify={() => {}} lang="pt"
    churches={[]} gas={[]} logAudit={() => {}} addReg={vi.fn()} events={[event]} />);
  fireEvent.click(screen.getByRole("button", { name: "Equipe" }));
};
const card = (title) => screen.getByText(title, { selector: "span" }).closest(".card");

describe("CIA leader: Professoras classes", () => {
  it("Coordenação holds only who was put there; anyone without a class waits in 'Sem classe ainda'", () => {
    renderLeader();
    expect(within(card("Coordenação")).getByText("Marcos Martins")).toBeTruthy();
    expect(within(card("Coordenação")).queryByText("Anna Trafalski")).toBeNull();
    expect(within(card("Sem classe ainda")).getByText("Anna Trafalski")).toBeTruthy();
    expect(within(card("0-3")).getByText("Silvia Barreto")).toBeTruthy();
    expect(within(card("Criança")).getByText("Paula Professora")).toBeTruthy();
  });

  it("marks what each person does in the class: Aula, Louvor, Apoio", () => {
    renderLeader();
    const silvia = within(card("0-3")).getByRole("group", { name: /Silvia Barreto/ });
    expect(within(silvia).getByRole("button", { name: "Louvor" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(silvia).getByRole("button", { name: "Aula" }));
    expect(updates.at(-1).assignments._funcs.m2).toEqual(["Aula", "Louvor"]);
    expect(updates.at(-1).assignments.m2).toBe("0-3");
    expect(within(card("Sem classe ainda")).queryByRole("group")).toBeNull();
  });
});
