import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

const store = new Map();
vi.stubGlobal("localStorage", {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
});

vi.mock("@/lib/supabase", () => ({ sb: { from: () => ({ delete: () => ({ in: async () => ({}) }) }) } }));
vi.mock("@/lib/contactApi", () => ({ fetchContactStatus: vi.fn(async () => ({})), staffGetContacts: vi.fn(async () => ({})) }));
vi.mock("@/components/ContactChangeRequests", () => ({ default: () => null }));

import RegistrationsTab from "@/views/admin/RegistrationsTab";
import { groupRegs, makeFamilyOf, regGroupCounts } from "@/lib/regGroups";
import { STRINGS } from "@/i18n/strings";

const t = STRINGS.pt;
const event = { id: "e1", name: "Seminário" };
// Silva: linked from the member side (familyId). Souza: linked only from the family side (memberIds).
const families = [
  { id: "f1", name: "Silva", memberIds: [] },
  { id: "f2", name: "Souza", memberIds: ["m3", "m4"] },
];
const members = [
  { id: "m1", name: "Ana Silva", church: "Newark, NJ", familyId: "f1" },
  { id: "m2", name: "Beto Silva", church: "Newark, NJ", familyId: "f1" },
  { id: "m3", name: "Caio Souza", church: "Philadelphia, PA" },
  { id: "m4", name: "Duda Souza", church: "Philadelphia, PA" },
  { id: "m5", name: "Eva Lima", church: "" },
];
const reg = (id, memberId, name, category, extra = {}) => ({ id, eventId: "e1", memberId, memberName: name, regNumber: "PA-" + id, category, fee: 25, ...extra });
const regs = [
  reg("r1", "m1", "Ana Silva", "Adulto", { paid: true }),
  reg("r2", "m2", "Beto Silva", "Criança"),
  reg("r3", "m3", "Caio Souza", "Jovem", { exempt: true }),
  reg("r4", "m4", "Duda Souza", "0-3"),
  reg("r5", "m5", "Eva Lima", "Adulto"),
];
const churchOf = (r) => members.find((m) => m.id === r.memberId)?.church || "—";

describe("groupRegs", () => {
  const familyOf = makeFamilyOf(members, families);

  it("no grouping returns null", () => {
    expect(groupRegs(regs, "none", { familyOf, churchOf })).toBeNull();
    expect(groupRegs(regs, "bogus", { familyOf, churchOf })).toBeNull();
  });

  it("family: both link directions, by name, 'no family' last", () => {
    const g = groupRegs(regs, "family", { familyOf, churchOf });
    expect(g.map((x) => [x.key, x.label, x.regs.map((r) => r.id)])).toEqual([
      ["f1", "Silva", ["r1", "r2"]],
      ["f2", "Souza", ["r3", "r4"]],
      [null, "", ["r5"]],
    ]);
  });

  it("church: alphabetical, no church last", () => {
    const g = groupRegs(regs, "church", { familyOf, churchOf });
    expect(g.map((x) => x.key)).toEqual(["Newark, NJ", "Philadelphia, PA", null]);
  });

  it("category: class order (0-3 … Adulto), unknown after, empty last", () => {
    const list = [...regs, reg("r6", "m5", "X", "Visitante"), reg("r7", "m5", "Y", "")];
    const g = groupRegs(list, "category", { familyOf, churchOf });
    expect(g.map((x) => x.key)).toEqual(["0-3", "Criança", "Jovem", "Adulto", "Visitante", null]);
  });

  it("keeps the incoming order inside a group", () => {
    const g = groupRegs([regs[1], regs[0]], "family", { familyOf, churchOf });
    expect(g[0].regs.map((r) => r.id)).toEqual(["r2", "r1"]);
  });

  it("counts paid and pending like the Pendentes tab", () => {
    expect(regGroupCounts([
      { paid: true }, {}, { exempt: true }, { cancelled: true }, { waitlisted: true },
    ])).toEqual({ total: 5, paid: 1, pending: 1 });
  });
});

const renderTab = () =>
  render(<RegistrationsTab regs={regs} members={members} families={families} event={event} notify={() => {}} updateReg={vi.fn()} sendToWaitlist={vi.fn()} />);
const pickGroup = (label) =>
  fireEvent.click(within(screen.getByRole("radiogroup", { name: t.regGroupLabel })).getByRole("radio", { name: label }));

beforeEach(() => { store.clear(); store.set("mcc_view_mode_admin_regs", "table"); });

describe("Inscrições: Agrupar por", () => {
  it("shows a Família column with the family from either link direction", () => {
    renderTab();
    const row = (name) => screen.getByText(name).closest("tr");
    expect(within(row("Ana Silva")).getByText("Silva")).toBeTruthy();
    expect(within(row("Caio Souza")).getByText("Souza")).toBeTruthy();
  });

  it("groups the table by family with a header per group and its counts", () => {
    renderTab();
    pickGroup(t.regGroupFamily);
    const headers = screen.getAllByRole("columnheader").filter((h) => h.getAttribute("scope") === "colgroup");
    expect(headers.map((h) => h.querySelector(".reg-group-name").textContent)).toEqual(["Silva", "Souza", t.regGroupNoFamily]);
    expect(headers[0].textContent).toContain(t.regGroupCount.replace("{n}", 2));
    expect(headers[0].textContent).toContain(t.regGroupPaid.replace("{n}", 1));
    expect(headers[0].textContent).toContain(t.regGroupPending.replace("{n}", 1));
  });

  it("works with the search and status tabs, and the group checkbox selects the group", () => {
    renderTab();
    pickGroup(t.regGroupCategory);
    fireEvent.click(screen.getByRole("button", { name: t.pendingTab }));
    const headers = () => screen.getAllByRole("columnheader").filter((h) => h.getAttribute("scope") === "colgroup").map((h) => h.querySelector(".reg-group-name").textContent);
    expect(headers()).toEqual(["0-3", "Criança", "Adulto"]);
    fireEvent.change(screen.getByPlaceholderText(`${t.searchMember}...`), { target: { value: "souza" } });
    expect(headers()).toEqual(["0-3"]);
    fireEvent.click(screen.getByRole("checkbox", { name: t.regGroupSelect.replace("{name}", "0-3") }));
    expect(screen.getByText("Duda Souza").closest("tr").querySelector("input[type=checkbox]").checked).toBe(true);
  });

  it("groups the cards by church", () => {
    store.set("mcc_view_mode_admin_regs", "cards");
    renderTab();
    pickGroup(t.regGroupChurch);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Newark, NJ", "Philadelphia, PA", t.regGroupNoChurch]);
    const phl = screen.getByRole("region", { name: "Philadelphia, PA" });
    expect(within(phl).getByText("Caio Souza")).toBeTruthy();
    expect(within(phl).queryByText("Ana Silva")).toBeNull();
  });
});
