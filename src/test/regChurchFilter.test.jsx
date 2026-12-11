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
import { regChurchOptions, regChurchFilterOptions, filterRegsByChurches, toggleHiddenChurch, NO_CHURCH } from "@/lib/regChurchFilter";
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
const openFilter = () => fireEvent.click(screen.getByRole("button", { name: new RegExp(t.regChurchFilterLabel) }));
const closeFilter = () => fireEvent.keyDown(document, { key: "Escape" });
// "Todas" off, then the one church back on: only that church.
const onlyChurch = (church) => {
  openFilter();
  fireEvent.click(screen.getByRole("checkbox", { name: t.regChurchFilterAll }));
  fireEvent.click(screen.getByRole("checkbox", { name: church }));
  closeFilter();
};
const names = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[3].textContent);

beforeEach(() => { store.clear(); store.set("mcc_view_mode_admin_regs", "table"); vi.clearAllMocks(); });

describe("regChurchFilter helpers", () => {
  const churchOf = (r) => r.c;
  it("lists each church once, sorted, without the placeholder", () => {
    expect(regChurchOptions([{ c: "Newark, NJ" }, { c: "—" }, { c: "" }, { c: "Chicago, IL" }, { c: "Newark, NJ" }], churchOf)).toEqual(["Chicago, IL", "Newark, NJ"]);
  });
  it("filter options add the no-church entry last when someone has none", () => {
    expect(regChurchFilterOptions([{ c: "B" }, { c: "" }, { c: "A" }], churchOf)).toEqual(["A", "B", NO_CHURCH]);
    expect(regChurchFilterOptions([{ c: "B" }], churchOf)).toEqual(["B"]);
  });
  it("nothing switched off keeps everything; otherwise the switched-off churches drop out", () => {
    const list = [{ c: "A" }, { c: "B" }, { c: "" }];
    expect(filterRegsByChurches(list, [], churchOf)).toBe(list);
    expect(filterRegsByChurches(list, ["A", NO_CHURCH], churchOf)).toEqual([{ c: "B" }]);
  });
  it("Todas toggles all on and all off; a church toggles itself", () => {
    const opts = ["A", "B", "C"];
    expect(toggleHiddenChurch([], null, opts)).toEqual(opts);
    expect(toggleHiddenChurch(["B"], null, opts)).toEqual([]);
    expect(toggleHiddenChurch([], "B", opts)).toEqual(["B"]);
    expect(toggleHiddenChurch(["B", "C"], "B", opts)).toEqual(["C"]);
  });
});

describe("Inscrições church filter", () => {
  it("starts on all churches and lists only this event's churches, all checked", () => {
    renderTab();
    expect(screen.getByRole("button", { name: new RegExp(t.regChurchFilterLabel) }).textContent).toContain(t.regChurchFilterAll);
    openFilter();
    const group = screen.getByRole("group", { name: t.regChurchFilterLabel });
    const boxes = within(group).getAllByRole("checkbox");
    expect(boxes.map((b) => b.closest("label").textContent)).toEqual([t.regChurchFilterAll, "Newark, NJ", "Philadelphia, PA"]);
    expect(boxes.every((b) => b.checked)).toBe(true);
    expect(names().sort()).toEqual(["Ana", "Bia", "Caio"]);
  });

  it("all but one: unchecking a church hides it, Todas turns indeterminate, the button says how many", () => {
    renderTab();
    openFilter();
    fireEvent.click(screen.getByRole("checkbox", { name: "Newark, NJ" }));
    expect(names().sort()).toEqual(["Bia", "Caio"]);
    expect(screen.getByRole("checkbox", { name: t.regChurchFilterAll }).indeterminate).toBe(true);
    expect(screen.getByRole("button", { name: new RegExp(t.regChurchFilterLabel) }).textContent).toContain("Philadelphia, PA");
    // Todas brings everyone back.
    fireEvent.click(screen.getByRole("checkbox", { name: t.regChurchFilterAll }));
    expect(names().sort()).toEqual(["Ana", "Bia", "Caio"]);
    // …and again switches every church off: the list is empty.
    fireEvent.click(screen.getByRole("checkbox", { name: t.regChurchFilterAll }));
    expect(screen.getByRole("button", { name: new RegExp(t.regChurchFilterLabel) }).textContent).toContain(t.regChurchFilterNone);
    expect(screen.queryAllByRole("row").slice(1).filter((r) => within(r).queryAllByRole("cell").length > 3)).toHaveLength(0);
  });

  it("narrows by the church shown in the list, combined with the status chips and search", () => {
    renderTab();
    onlyChurch("Philadelphia, PA");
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
    onlyChurch("Newark, NJ");
    expect(screen.getByRole("button", { name: `${t.noContactTab} (1)` })).toBeTruthy();
  });

  it("changing church clears the selection; select-all takes only the shown rows", () => {
    renderTab();
    const boxes = () => screen.getAllByRole("checkbox");
    fireEvent.click(boxes()[1]);
    expect(screen.getByRole("button", { name: /Excluir 1 selecionado/ })).toBeTruthy();
    onlyChurch("Philadelphia, PA");
    expect(screen.queryByRole("button", { name: /selecionado/ })).toBeNull();
    fireEvent.click(boxes()[0]);
    expect(screen.getByRole("button", { name: /Excluir 2 selecionado/ })).toBeTruthy();
  });

  it("Crachás CSV exports only the chosen church", () => {
    renderTab();
    onlyChurch("Philadelphia, PA");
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
    expect(screen.queryByRole("button", { name: new RegExp(t.regChurchFilterLabel) })).toBeNull();
  });

  it("Crachás CSV: Todas on a table takes every church, off clears that table", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.badgeCsv) }));
    const all = () => screen.getAllByRole("checkbox", { name: new RegExp(`^${t.badgeTableAllChurches}`) });
    expect(all().map((c) => c.checked)).toEqual([false, false]);
    fireEvent.click(all()[0]);
    expect(screen.getAllByRole("checkbox", { name: /Newark, NJ/ }).map((c) => c.checked)).toEqual([true, false]);
    expect(all().map((c) => c.checked)).toEqual([true, false]);
    // Then "all but Newark": Newark goes back to no table.
    fireEvent.click(screen.getAllByRole("checkbox", { name: /Newark, NJ/ })[0]);
    expect(all()[0].indeterminate).toBe(true);
    expect(screen.getByText(t.badgeTablesUnassigned.replace("{n}", 1))).toBeTruthy();
    fireEvent.click(all()[0]);
    expect(screen.getAllByRole("checkbox", { name: /Philadelphia, PA/ }).map((c) => c.checked)).toEqual([true, false]);
    fireEvent.click(all()[0]);
    expect(screen.getAllByRole("checkbox", { name: /Philadelphia, PA/ }).map((c) => c.checked)).toEqual([false, false]);
  });
});
