import { describe, it, expect } from "vitest";
import { devTrumpets } from "@/dev/trumpetsDevStore";
import { INIT_GAS } from "@/dev/seeds";

describe("dev store", () => {
  it("creates, lists, marks attendance and builds stats in memory", () => {
    const ga = INIT_GAS[0].id;
    const { guest } = devTrumpets({ action: "create", year: 2026, gaId: ga, name: "Teste", phone: "9735550101" });
    expect(devTrumpets({ action: "list", year: 2026 }).guests.map((g) => g.name)).toContain("Teste");
    expect(guest.status).toBe("invited");
    const zoom = devTrumpets({ action: "status", id: guest.id, status: "zoom" }).guest;
    expect(zoom).toMatchObject({ status: "zoom" });
    expect(zoom.attendedAt).toBeTruthy();
    expect(devTrumpets({ action: "status", id: guest.id, status: "confirmed" }).guest.attendedAt).toBeNull();
    devTrumpets({ action: "status", id: guest.id, status: "in_person" });
    expect(devTrumpets({ action: "stats", year: 2026 }).stats.attended).toBeGreaterThan(0);
  });

  it("answers summary and keeps the motivos", () => {
    expect(devTrumpets({ action: "summary", year: 2026 }).summary.invited).toBeGreaterThan(0);
    devTrumpets({ action: "setEdition", year: 2026, reasons: "Orar", reasonsEn: "Pray" });
    expect(devTrumpets({ action: "edition", year: 2026 }).edition).toEqual({ reasons: "Orar", reasonsEn: "Pray", selfOpen: false });
    expect(devTrumpets({ action: "edition", year: 2025 }).edition).toEqual({ reasons: "", reasonsEn: "", selfOpen: false });
  });

  it("members' page: closed until opened; guests sent wait as pending and count nowhere until confirmed", () => {
    const y = Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }).slice(0, 4));
    expect(devTrumpets({ action: "selfInfo" }).info.open).toBe(false);
    expect(() => devTrumpets({ action: "selfSearch", church: "Newark, NJ - EUA", q: "nai" })).toThrow("self_closed");
    devTrumpets({ action: "setSelfOpen", year: y, open: true });
    const [m] = devTrumpets({ action: "selfSearch", church: "Newark, NJ - EUA", q: "nairon" }).members;
    expect(devTrumpets({ action: "selfPick", memberId: m.id }).pick.ga.name).toBeTruthy();
    const before = devTrumpets({ action: "summary", year: y }).summary.invited;
    expect(devTrumpets({ action: "selfSubmit", memberId: m.id, guests: [{ name: "Pessoa Dev" }] })).toEqual({ added: 1, skipped: 0 });
    expect(devTrumpets({ action: "summary", year: y }).summary.invited).toBe(before);
    const g = devTrumpets({ action: "list", year: y }).guests.find((x) => x.name === "Pessoa Dev");
    expect(g.pending).toBe(true);
    expect(devTrumpets({ action: "review", id: g.id, accept: true }).guest.pending).toBe(false);
    expect(devTrumpets({ action: "summary", year: y }).summary.invited).toBe(before + 1);
  });
});
