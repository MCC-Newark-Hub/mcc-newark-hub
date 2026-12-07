import { describe, it, expect, vi, beforeEach } from "vitest";
import { splitBadgeRegsByTable, sortBadgeRegs, defaultStreetChurches, loadStreetChurches, saveStreetChurches, badgeCsvFilename } from "@/lib/badgeCsv";

const store = new Map();
vi.stubGlobal("localStorage", {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
});
beforeEach(() => store.clear());

const reg = (memberName, church, team) => ({ memberName, church, team });

describe("badge distribution tables", () => {
  it("defaults the street table to Philadelphia, Delaware and New York", () => {
    expect(defaultStreetChurches(["Newark, NJ", "Philadelphia, PA", "Wilmington, DE", "New York, NY - EUA", "Chicago, IL"]))
      .toEqual(["Philadelphia, PA", "Wilmington, DE", "New York, NY - EUA"]);
  });

  it("splits by church, everyone else to parking, team members stay with their church", () => {
    const regs = [reg("Zé", "Newark, NJ"), reg("Bia", "Philadelphia, PA", "Louvor"), reg("ana", "Philadelphia, PA"), reg("Caio", "Chicago, IL", "Diáconos")];
    const { rua, estacionamento } = splitBadgeRegsByTable(regs, ["Philadelphia, PA"]);
    expect(rua.map((r) => r.memberName)).toEqual(["ana", "Bia"]);
    expect(estacionamento.map((r) => r.memberName)).toEqual(["Caio", "Zé"]);
  });

  it("uses the given church lookup", () => {
    const { rua } = splitBadgeRegsByTable([reg("Ana", "Newark, NJ")], ["Philadelphia, PA"], () => "Philadelphia, PA");
    expect(rua).toHaveLength(1);
  });

  it("sorts by full name, accents and case aside, without changing the input", () => {
    const list = [reg("Érica Souza"), reg("Ana Paula Silva"), reg("Ana Clara"), reg("davi")];
    expect(sortBadgeRegs(list).map((r) => r.memberName)).toEqual(["Ana Clara", "Ana Paula Silva", "davi", "Érica Souza"]);
    expect(list[0].memberName).toBe("Érica Souza");
  });

  it("remembers the street churches", () => {
    expect(loadStreetChurches()).toBeNull();
    saveStreetChurches(["Philadelphia, PA"]);
    expect(loadStreetChurches()).toEqual(["Philadelphia, PA"]);
    saveStreetChurches([]);
    expect(loadStreetChurches()).toEqual([]);
  });

  it("names one file per table", () => {
    expect(badgeCsvFilename({ name: "Retiro 2026" }, "mesa-rua")).toBe("crachas-Retiro-2026-mesa-rua.csv");
  });
});
