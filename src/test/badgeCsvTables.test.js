import { describe, it, expect, vi, beforeEach } from "vitest";
import { splitBadgeRegsByTables, sortBadgeRegs, defaultBadgeTables, assignChurch, assignToTable, assignAllToTable, badgeGroupOptions, badgeTableSlugs, loadBadgeTables, saveBadgeTables, badgeCsvFilename } from "@/lib/badgeCsv";

const store = new Map();
vi.stubGlobal("localStorage", {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
});
beforeEach(() => store.clear());

const reg = (memberName, church, team) => ({ memberName, church, team });

describe("badge distribution tables", () => {
  it("first time: street table for Philadelphia, Delaware and New York, parking for the rest", () => {
    expect(defaultBadgeTables(["Newark, NJ", "Philadelphia, PA", "Wilmington, DE", "New York, NY - EUA", "Chicago, IL"])).toEqual([
      { name: "Mesa da rua", churches: ["Philadelphia, PA", "Wilmington, DE", "New York, NY - EUA"], groups: [] },
      { name: "Mesa do estacionamento", churches: ["Newark, NJ", "Chicago, IL"], groups: [] },
    ]);
  });

  it("splits into any number of tables; team members stay with their church; the rest is unassigned", () => {
    const tables = [{ name: "Mesa 1", churches: ["Philadelphia, PA"] }, { name: "Mesa 2", churches: ["Newark, NJ"] }, { name: "Mesa 3", churches: [] }];
    const regs = [reg("Zé", "Newark, NJ"), reg("Bia", "Philadelphia, PA", "Louvor"), reg("ana", "Philadelphia, PA"), reg("Caio", "Chicago, IL", "Diáconos")];
    const out = splitBadgeRegsByTables(regs, tables);
    expect(out.tables.map((tb) => [tb.name, tb.regs.map((r) => r.memberName)])).toEqual([["Mesa 1", ["ana", "Bia"]], ["Mesa 2", ["Zé"]], ["Mesa 3", []]]);
    expect(out.unassigned.map((r) => r.memberName)).toEqual(["Caio"]);
  });

  it("a role or team table takes those people from every church; the first such table wins", () => {
    const tables = [
      { name: "Rua", churches: ["Philadelphia, PA"], groups: [] },
      { name: "Pastores", churches: [], groups: ["role:Pastor"] },
      { name: "Professoras", churches: [], groups: ["team:Professoras"] },
    ];
    const regs = [
      { memberName: "Ana", church: "Philadelphia, PA", team: "Professoras" },
      { memberName: "Pr. João", church: "Philadelphia, PA", role: "Pastor", team: "Professoras" },
      { memberName: "Bia", church: "Philadelphia, PA", team: "Louvor" },
      { memberName: "Pr. Davi", church: "Newark, NJ", role: "Pastor" },
    ];
    const out = splitBadgeRegsByTables(regs, tables);
    expect(out.tables.map((tb) => tb.regs.map((r) => r.memberName))).toEqual([["Bia"], ["Pr. Davi", "Pr. João"], ["Ana"]]);
    expect(out.unassigned).toEqual([]);
  });

  it("lists roles then teams, without Participante", () => {
    expect(badgeGroupOptions([{ role: "Pastor", team: "Professoras" }, { team: "Participante" }, { role: "Diácono", team: "Diáconos" }]))
      .toEqual(["role:Diácono", "role:Pastor", "team:Diáconos", "team:Professoras"]);
    expect(assignToTable([{ groups: ["team:X"] }, { groups: [] }], "groups", "team:X", 1)).toEqual([{ groups: [] }, { groups: ["team:X"] }]);
  });

  it("uses the given church lookup", () => {
    const { tables } = splitBadgeRegsByTables([reg("Ana", "Newark, NJ")], [{ name: "A", churches: ["Philadelphia, PA"] }], () => "Philadelphia, PA");
    expect(tables[0].regs).toHaveLength(1);
  });

  it("a church sits on one table at most", () => {
    const tables = [{ name: "A", churches: ["X"] }, { name: "B", churches: [] }];
    expect(assignChurch(tables, "X", 1)).toEqual([{ name: "A", churches: [] }, { name: "B", churches: ["X"] }]);
    expect(assignChurch(tables, "X", null)).toEqual([{ name: "A", churches: [] }, { name: "B", churches: [] }]);
  });

  it("sorts by full name, accents and case aside, without changing the input", () => {
    const list = [reg("Érica Souza"), reg("Ana Paula Silva"), reg("Ana Clara"), reg("davi")];
    expect(sortBadgeRegs(list).map((r) => r.memberName)).toEqual(["Ana Clara", "Ana Paula Silva", "davi", "Érica Souza"]);
    expect(list[0].memberName).toBe("Érica Souza");
  });

  it("file-name parts are unique and never empty", () => {
    expect(badgeTableSlugs([{ name: "Mesa 1" }, { name: "" }, { name: "mesa 1" }])).toEqual(["Mesa 1", "mesa 2", "mesa 1 3"]);
    expect(badgeCsvFilename({ name: "Retiro 2026" }, "Mesa da rua")).toBe("crachas-Retiro-2026-Mesa-da-rua.csv");
  });

  it("remembers the tables", () => {
    expect(loadBadgeTables()).toBeNull();
    saveBadgeTables([{ name: "Mesa 1", churches: ["Philadelphia, PA"] }]);
    expect(loadBadgeTables()).toEqual([{ name: "Mesa 1", churches: ["Philadelphia, PA"], groups: [] }]);
    store.set("mcc_badge_tables", "not json");
    expect(loadBadgeTables()).toBeNull();
  });
});

describe("assignAllToTable", () => {
  const ts = [{ name: "A", churches: ["X"] }, { name: "B", churches: ["Y", "Z"] }];
  it("on moves every value to the table, off the others", () => {
    expect(assignAllToTable(ts, "churches", ["X", "Y", "Z"], 0, true).map((t) => t.churches)).toEqual([["X", "Y", "Z"], []]);
  });
  it("off clears only that table", () => {
    expect(assignAllToTable(ts, "churches", ["X", "Y", "Z"], 1, false).map((t) => t.churches)).toEqual([["X"], []]);
  });
});
