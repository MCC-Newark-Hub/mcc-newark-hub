import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";

const store = new Map();
vi.stubGlobal("localStorage", {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
});

vi.mock("@/lib/supabase", () => ({ sb: { from: () => ({ delete: () => ({ in: async () => ({}) }) }) } }));
vi.mock("@/lib/contactApi", () => ({
  fetchContactStatus: vi.fn(async () => ({})),
  staffGetContacts: vi.fn(async () => ({ m1: { phone: "1", email: "a@x" }, m2: { phone: "2", email: "b@x" }, m3: { phone: "3", email: "c@x" } })),
}));
vi.mock("@/components/ContactChangeRequests", () => ({ default: () => null }));
vi.mock("@/lib/badgeCsv", async (orig) => ({ ...(await orig()), downloadBadgeCsv: vi.fn() }));

import RegistrationsTab from "@/views/admin/RegistrationsTab";
import { regChurchOptions, filterRegsByChurch, inRegChurch } from "@/lib/regChurchFilter";
import { downloadBadgeCsv } from "@/lib/badgeCsv";
import { STRINGS } from "@/i18n/strings";

const t = STRINGS.pt;
const event = { id: "e1", name: "Retiro", require_contact: true };
const members = [
  { id: "m1", name: "Ana", church: "Newark, NJ" },
  { id: "m2", name: "Bia", church: "Philadelphia, PA" },
  { id: "m3", name: "Caio", church: "Philadelphia, PA" },
];
const reg = (id, memberId, name, extra = {}) => ({ id, eventId: "e1", memberId, memberName: name, regNumber: "PA-" + id, category: "Adulto", fee: 25, ...extra });
const regs = [
  reg("r1", "m1", "Ana", { church: "Newark, NJ" }),
  reg("r2", "m2", "Bia", { church: "Newark, NJ" }), // moved church: the list shows the member's current one
  reg("r3", "m3", "Caio", { church: "Philadelphia, PA", paid: true }),
  reg("r4", "x", "Davi", { church: "Philadelphia, PA", eventId: "other" }),
];

const renderTab = (props = {}) =>
  render(<RegistrationsTab regs={regs} members={members} event={event} notify={() => {}} updateReg={vi.fn()} sendToWaitlist={vi.fn()} {...props} />);
const names = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[3].textContent);

beforeEach(() => { store.clear(); store.set("mcc_view_mode_admin_regs", "table"); vi.clearAllMocks(); });

describe("regChurchFilter helpers", () => {
  const churchOf = (r) => r.c;
  it("lists each church once, sorted, without the placeholder", () => {
    expect(regChurchOptions([{ c: "Newark, NJ" }, { c: "—" }, { c: "" }, { c: "Chicago, IL" }, { c: "Newark, NJ" }], churchOf)).toEqual(["Chicago, IL", "Newark, NJ"]);
  });
  it("an empty choice keeps everything", () => {
    const list = [{ c: "A" }, { c: "B" }];
    expect(filterRegsByChurch(list, "", churchOf)).toBe(list);
    expect(filterRegsByChurch(list, "B", churchOf)).toEqual([{ c: "B" }]);
    expect(inRegChurch({ c: "A" }, "", churchOf)).toBe(true);
  });
});

describe("Inscrições church filter", () => {
  it("starts on all churches and lists only this event's churches", () => {
    renderTab();
    const select = screen.getByRole("combobox", { name: t.regChurchFilterLabel });
    expect(select.value).toBe("");
    expect([...select.options].map((o) => o.textContent)).toEqual([t.regChurchFilterAll, "Newark, NJ", "Philadelphia, PA"]);
    expect(names().sort()).toEqual(["Ana", "Bia", "Caio"]);
  });

  it("narrows by the church shown in the list, combined with the status chips and search", () => {
    renderTab();
    fireEvent.change(screen.getByRole("combobox", { name: t.regChurchFilterLabel }), { target: { value: "Philadelphia, PA" } });
    expect(names().sort()).toEqual(["Bia", "Caio"]);
    fireEvent.click(screen.getByRole("button", { name: t.paidTab }));
    expect(names()).toEqual(["Caio"]);
    fireEvent.click(screen.getByRole("button", { name: t.allTab }));
    fireEvent.change(screen.getByPlaceholderText(`${t.searchMember}...`), { target: { value: "bia" } });
    expect(names()).toEqual(["Bia"]);
  });

  it("the Sem contato count follows the church", async () => {
    renderTab();
    await waitFor(() => expect(screen.getByRole("button", { name: `${t.noContactTab} (3)` })).toBeTruthy());
    fireEvent.change(screen.getByRole("combobox", { name: t.regChurchFilterLabel }), { target: { value: "Newark, NJ" } });
    expect(screen.getByRole("button", { name: `${t.noContactTab} (1)` })).toBeTruthy();
  });

  it("changing church clears the selection; select-all takes only the shown rows", () => {
    renderTab();
    const boxes = () => screen.getAllByRole("checkbox");
    fireEvent.click(boxes()[1]);
    expect(screen.getByRole("button", { name: /Excluir 1 selecionado/ })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: t.regChurchFilterLabel }), { target: { value: "Philadelphia, PA" } });
    expect(screen.queryByRole("button", { name: /selecionado/ })).toBeNull();
    fireEvent.click(boxes()[0]);
    expect(screen.getByRole("button", { name: /Excluir 2 selecionado/ })).toBeTruthy();
  });

  it("Crachás CSV exports only the chosen church", () => {
    renderTab();
    fireEvent.change(screen.getByRole("combobox", { name: t.regChurchFilterLabel }), { target: { value: "Philadelphia, PA" } });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.badgeCsv) }));
    // Philadelphia is on the street table by default, so only that file comes out.
    fireEvent.click(screen.getByRole("button", { name: t.badgeTablesExport }));
    expect(downloadBadgeCsv).toHaveBeenCalledTimes(1);
    const [filename, text] = downloadBadgeCsv.mock.calls[0];
    expect(filename).toBe("crachas-Retiro-Philadelphia-PA-Mesa-da-rua.csv");
    expect(text).toContain("PA-r2");
    expect(text).toContain("PA-r3");
    expect(text).not.toContain("PA-r1");
  });

  it("Crachás CSV: one sorted file per table, a third table, and the setup is remembered", () => {
    vi.useFakeTimers();
    const notify = vi.fn();
    renderTab({ notify });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.badgeCsv) }));
    const names = () => screen.getAllByRole("textbox", { name: t.badgeTableName }).map((i) => i.value);
    expect(names()).toEqual([t.badgeTableStreet, t.badgeTableParking]);
    fireEvent.click(screen.getByRole("button", { name: t.badgeTableAdd }));
    expect(names()).toEqual([t.badgeTableStreet, t.badgeTableParking, "Mesa 3"]);
    // Newark moves from parking to Mesa 3: parking is left empty.
    const newark = screen.getAllByRole("checkbox", { name: /Newark, NJ/ });
    expect(newark.map((c) => c.checked)).toEqual([false, true, false]);
    fireEvent.click(newark[2]);
    expect(screen.getAllByRole("checkbox", { name: /Newark, NJ/ }).map((c) => c.checked)).toEqual([false, false, true]);
    fireEvent.click(screen.getByRole("button", { name: t.badgeTablesExport }));
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    expect(downloadBadgeCsv.mock.calls.map(([f]) => f)).toEqual(["crachas-Retiro-Mesa-da-rua.csv", "crachas-Retiro-Mesa-3.csv"]);
    const rua = downloadBadgeCsv.mock.calls[0][1];
    expect(rua.indexOf("PA-r2")).toBeLessThan(rua.indexOf("PA-r3")); // Bia before Caio
    expect(downloadBadgeCsv.mock.calls[1][1]).toContain("PA-r1");
    expect(notify).toHaveBeenCalledWith(`${t.badgeTablesDone.replace("{n}", 2)} ${t.badgeTablesSkipped.replace("{tables}", t.badgeTableParking)}`);
    expect(JSON.parse(store.get("mcc_badge_tables")).map((tb) => tb.churches)).toEqual([["Philadelphia, PA"], [], ["Newark, NJ"]]);

    // Reopening shows the saved tables; a church with no table goes to its own file.
    downloadBadgeCsv.mockClear();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.badgeCsv) }));
    expect(names()).toEqual([t.badgeTableStreet, t.badgeTableParking, "Mesa 3"]);
    fireEvent.click(screen.getAllByRole("checkbox", { name: /Newark, NJ/ })[2]);
    expect(screen.getByText(t.badgeTablesUnassigned.replace("{n}", 1))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.badgeTablesExport }));
    expect(downloadBadgeCsv.mock.calls[0][0]).toBe("crachas-Retiro-Mesa-da-rua.csv");
  });

  it("Crachás CSV: a table for one team takes it from every church", () => {
    const withTeam = regs.map((r) => (r.id === "r1" || r.id === "r3" ? { ...r, team: "Professoras" } : r));
    renderTab({ regs: withTeam });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.badgeCsv) }));
    fireEvent.click(screen.getByRole("button", { name: t.badgeTableAdd }));
    const team = screen.getAllByRole("checkbox", { name: new RegExp(`Professoras · ${t.badgeGroupTeam}`) });
    fireEvent.click(team[2]);
    fireEvent.click(screen.getByRole("button", { name: t.badgeTablesExport }));
    // Mesa 3 gets Ana (Newark) and Caio (Philadelphia); Bia stays at the street table.
    expect(downloadBadgeCsv.mock.calls[0][0]).toBe("crachas-Retiro-Mesa-da-rua.csv");
    expect(downloadBadgeCsv.mock.calls[0][1]).toContain("PA-r2");
    expect(downloadBadgeCsv.mock.calls[0][1]).not.toContain("PA-r3");
  });

  it("hides the selector when the event has a single church", () => {
    renderTab({ regs: [regs[0]] });
    expect(screen.queryByRole("combobox", { name: t.regChurchFilterLabel })).toBeNull();
  });
});
