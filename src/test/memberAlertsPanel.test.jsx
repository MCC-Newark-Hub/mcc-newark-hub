import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const calls = [];
// Every sb.from(table).update(row).eq(...).select() resolves with one row — enough to see what was written.
vi.mock("@/lib/supabase", () => ({
  sb: {
    from: (table) => ({
      update: (row) => ({
        eq: (col, val) => {
          calls.push({ table, row, col, val });
          const res = Promise.resolve({ data: [{ id: val, ...row }], error: null });
          return { select: () => res, then: res.then.bind(res) };
        },
      }),
      select: () => ({ gte: () => ({ lte: () => ({ order: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }) }) }),
    }),
    rpc: () => Promise.resolve({ data: [], error: null }),
  },
}));
// This Node + jsdom setup has no usable localStorage: a small in-memory one stands in.
const store = new Map();
vi.stubGlobal("localStorage", {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
});
vi.mock("@/lib/syncMemberName", () => ({ syncMemberToRegistrations: vi.fn(() => Promise.resolve()) }));

import MemberAlertsPanel from "@/components/directory/MemberAlerts";
import { applyMemberChange, fixFamilyLink } from "@/lib/memberAlertsData";
import { syncMemberToRegistrations } from "@/lib/syncMemberName";

const born = (age) => `${new Date().getFullYear() - age - 1}-01-15`;

const MEMBERS = [
  { id: "m1", name: "Davi Souza", birthDate: born(9), category: "Criança", gender: "M", membershipStatus: "unbaptized_member", gaId: "g1" },
  { id: "m2", name: "Ana Lima", birthDate: born(40), category: "Adulto", gender: "F", maritalStatus: "married", membershipStatus: "member", gaId: "g1" },
];

beforeEach(() => { calls.length = 0; localStorage.clear(); });

function renderPanel(extra = {}) {
  const props = {
    members: MEMBERS, allMembers: MEMBERS, setMembers: vi.fn(), families: [], setFamilies: vi.fn(), gas: [{ id: "g1", name: "Newark 1", church: "Newark, NJ" }],
    churches: [], defaultChurch: "Newark, NJ", setRegs: vi.fn(), notify: vi.fn(), logAudit: vi.fn(), user: { id: 7 },
    churchNames: ["Newark"], censusHref: "/frequencia", ...extra,
  };
  render(<MemberAlertsPanel {...props} />);
  return props;
}

describe("MemberAlertsPanel", () => {
  it("lists the alerts with counts, including a church with no attendance sent", async () => {
    renderPanel();
    expect(await screen.findByText("Promoção de Classe pendente")).toBeTruthy();
    expect(screen.getByText("1 membros que necessitam atenção")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Frequência de Culto em atraso")).toBeTruthy());
    expect(screen.getByRole("link", { name: /Registrar frequência/ }).getAttribute("href")).toBe("/frequencia");
  });

  it("opens the class page and applies the suggestion to the member", async () => {
    const props = renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Promover classes/ }));
    expect(screen.getByText("Davi Souza")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar a sugestão para Davi Souza" }));
    await waitFor(() => expect(calls).toContainEqual({ table: "members", row: { category: "Intermediário" }, col: "id", val: "m1" }));
    await waitFor(() => expect(props.notify).toHaveBeenCalledWith("Davi Souza: alterado para Intermediário."));
  });

  it("hides a dismissed alert and remembers it", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Dispensar aviso: Promoção de Classe pendente" }));
    expect(screen.queryByText("Promoção de Classe pendente")).toBeNull();
    expect(JSON.parse(localStorage.getItem("mcc_alerts_dismissed:7"))).toEqual({ class: 1 });
  });
});

describe("memberAlertsData writes", () => {
  it("a class change also reaches the member's registrations", async () => {
    const setMembers = vi.fn();
    const err = await applyMemberChange({ member: MEMBERS[0], field: "category", value: "Intermediário", setMembers });
    expect(err).toBeNull();
    expect(syncMemberToRegistrations).toHaveBeenCalledWith(expect.objectContaining({ memberId: "m1", category: "Intermediário" }));
  });

  it("a Situação change writes membership_status only", async () => {
    await applyMemberChange({ member: MEMBERS[0], field: "membershipStatus", value: "baptism_candidate" });
    expect(calls).toEqual([{ table: "members", row: { membership_status: "baptism_candidate" }, col: "id", val: "m1" }]);
  });

  it("refuses fields the alerts do not change", async () => {
    expect(await applyMemberChange({ member: MEMBERS[0], field: "name", value: "x" })).toBe("invalid");
    expect(calls).toEqual([]);
  });

  it("fixes a one-sided family link on the missing side", async () => {
    const err = await fixFamilyLink({ member: { id: "m1", familyId: "F1" }, family: { id: "F1", memberIds: ["m9"] } });
    expect(err).toBeNull();
    expect(calls).toEqual([{ table: "families", row: { member_ids: ["m9", "m1"] }, col: "id", val: "F1" }]);
  });
});
