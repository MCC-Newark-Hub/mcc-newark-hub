// src/test/scheduleFilters.test.js
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ sb: { from: () => ({}) } }));

import { matchesPosition, matchingPositionIds, eligibleMembers } from "@/lib/scheduleFilters";

const M = (id, extra = {}) => ({ id, name: id, gender: "M", roles: [], instruments: [], ...extra });
const PORTA = { id: "porta", roles: ["Obreiro", "Diácono"], instruments: [], gender: null };
const FLORES = { id: "flores", roles: [], instruments: [], gender: "F" };
const TECLADO = { id: "teclado", roles: ["Instrumentista"], instruments: ["Teclado", "Piano"], gender: null };

describe("matchesPosition", () => {
  it("ORs values inside a field", () => {
    expect(matchesPosition(M("a", { roles: ["Diácono"] }), PORTA)).toBe(true);
    expect(matchesPosition(M("b", { roles: ["Obreiro", "Tradutor"] }), PORTA)).toBe(true);
    expect(matchesPosition(M("c", { roles: ["Tradutor"] }), PORTA)).toBe(false);
  });

  it("ANDs the fields", () => {
    expect(matchesPosition(M("a", { roles: ["Instrumentista"], instruments: ["Piano"] }), TECLADO)).toBe(true);
    expect(matchesPosition(M("b", { roles: ["Instrumentista"], instruments: ["Bateria"] }), TECLADO)).toBe(false);
    expect(matchesPosition(M("c", { roles: [], instruments: ["Piano"] }), TECLADO)).toBe(false);
  });

  it("filters by gender, and an empty filter lets everyone in", () => {
    expect(matchesPosition(M("ana", { gender: "F" }), FLORES)).toBe(true);
    expect(matchesPosition(M("joao", { gender: "M" }), FLORES)).toBe(false);
    expect(matchesPosition(M("x"), { roles: [], instruments: [], gender: null })).toBe(true);
  });

  it("matches a member stored with only the legacy single role", () => {
    expect(matchesPosition({ id: "old", gender: "M", role: "Diácono" }, PORTA)).toBe(true);
  });

  it("reads old role spellings through the catalogue alias", () => {
    const sem = { roles: ["Professor(a) de Seminário"], instruments: [], gender: null };
    expect(matchesPosition(M("p", { roles: ["Professor de Seminário"] }), sem)).toBe(true);
  });
});

describe("matchingPositionIds / eligibleMembers", () => {
  const positions = [PORTA, FLORES, { ...TECLADO, isActive: false }];

  it("lists the active positions a member can fill", () => {
    expect(matchingPositionIds(M("a", { roles: ["Obreiro"], gender: "F" }), positions)).toEqual(["porta", "flores"]);
    expect(matchingPositionIds(M("b", { roles: ["Instrumentista"], instruments: ["Piano"] }), positions)).toEqual([]);
  });

  it("keeps members who match any active position", () => {
    const list = [M("a", { roles: ["Obreiro"] }), M("b"), M("c", { gender: "F" })];
    expect(eligibleMembers(list, positions).map((m) => m.id)).toEqual(["a", "c"]);
  });
});
