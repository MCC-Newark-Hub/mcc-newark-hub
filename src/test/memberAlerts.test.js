import { describe, it, expect } from "vitest";
import {
  ageOn, isValidBirthDate, lastPromotion, promotionMonths, expectedClass, classPromotions, statusPromotions, missingFields, incompleteMembers,
  familyIssues, lateCensusChurches, buildAlerts, visibleAlerts,
} from "@/lib/memberAlerts";

const NOW = new Date(2026, 11, 1); // 2026-12-01 local
const born = (age, monthDay = "06-15") => `${2026 - age}-${monthDay}`; // birthday already passed by Dec 1

describe("ageOn", () => {
  it("counts whole years and the birthday not yet reached", () => {
    expect(ageOn("2019-12-01", NOW)).toBe(7);
    expect(ageOn("2019-12-02", NOW)).toBe(6);
    expect(ageOn("2026-12-01", NOW)).toBe(0);
  });
  it("is null for missing, invalid or future dates", () => {
    expect(ageOn("", NOW)).toBeNull();
    expect(ageOn("2020-02-30", NOW)).toBeNull();
    expect(ageOn("2027-01-01", NOW)).toBeNull();
    expect(isValidBirthDate("2027-01-01", NOW)).toBe(false);
    expect(isValidBirthDate("1990-01-01", NOW)).toBe(true);
  });
});

describe("lastPromotion", () => {
  it("is the latest promotion month that has started, measured at its last day", () => {
    expect(lastPromotion(new Date(2026, 11, 1))).toMatchObject({ year: 2026, month: 8 });
    expect(lastPromotion(new Date(2026, 11, 1)).date.getDate()).toBe(31);
    expect(lastPromotion(new Date(2027, 2, 1))).toMatchObject({ year: 2027, month: 3 });
    expect(lastPromotion(new Date(2027, 1, 10))).toMatchObject({ year: 2026, month: 8 });
    expect(lastPromotion(new Date(2027, 6, 1))).toMatchObject({ year: 2027, month: 3 });
  });
  it("uses the configured months and falls back to March / August", () => {
    expect(lastPromotion(new Date(2027, 0, 15), [1, 7])).toMatchObject({ year: 2027, month: 1 });
    expect(promotionMonths([])).toEqual([3, 8]);
    expect(promotionMonths([8, "3", 13, 3])).toEqual([3, 8]);
  });
});

describe("expectedClass", () => {
  const cls = (age, category, maritalStatus) => expectedClass({ birthDate: born(age), category, maritalStatus }, NOW)?.category;

  it("picks the class by age at the last promotion", () => {
    expect(cls(2, "0-3")).toBe("0-3");
    expect(cls(3, "0-3")).toBe("Criança");
    expect(cls(8, "Criança")).toBe("Intermediário");
    expect(cls(7, "0-3")).toBe("Intermediário");
    expect(cls(12, "Criança")).toBe("Adolescente");
    expect(cls(5, "Adolescente")).toBe("Criança");
  });
  it("birthdays September to March move up in March; April to August in August", () => {
    const kid = (birthDate) => ({ birthDate, category: "Criança" });
    // Turns 7 on 2026-10-10: still Criança after the August 2026 promotion, Intermediário from March 2027.
    expect(expectedClass(kid("2019-10-10"), new Date(2026, 11, 1)).category).toBe("Criança");
    expect(expectedClass(kid("2019-10-10"), new Date(2027, 1, 28)).category).toBe("Criança");
    expect(expectedClass(kid("2019-10-10"), new Date(2027, 2, 1)).category).toBe("Intermediário");
    // Turns 7 on 2027-03-20 (in the promotion month): moves up in March.
    expect(expectedClass(kid("2020-03-20"), new Date(2027, 2, 5)).category).toBe("Intermediário");
    // Turns 7 on 2027-05-02: waits until August.
    expect(expectedClass(kid("2020-05-02"), new Date(2027, 6, 31)).category).toBe("Criança");
    expect(expectedClass(kid("2020-05-02"), new Date(2027, 7, 1)).category).toBe("Intermediário");
  });
  it("uses marital status from 15", () => {
    expect(cls(16, "Adolescente")).toBe("Jovem");
    expect(cls(33, "Adolescente", "single")).toBe("Jovem");
    expect(cls(25, "Jovem", "married")).toBe("Adulto");
    expect(cls(40, "Jovem", "widowed")).toBe("Adulto");
    expect(cls(45, "Adulto", "single")).toBe("Jovem");
    expect(cls(16, "Jovem", "married")).toBe("Adulto");
    expect(cls(20, "Adulto", "single")).toBe("Jovem");
  });
  it("keeps a 15-year-old in Adolescente until their promotion", () => {
    expect(expectedClass({ birthDate: "2011-10-01", category: "Adolescente" }, NOW).category).toBe("Adolescente");
  });
  it("leaves Jovem / Adulto alone when marital status is not filled", () => {
    expect(expectedClass({ birthDate: born(40), category: "Adulto" }, NOW)).toBeNull();
    expect(expectedClass({ birthDate: born(20), category: "Jovem" }, NOW)).toBeNull();
    expect(cls(20, "Intermediário")).toBe("Jovem");
  });
  it("is null without a birth date", () => {
    expect(expectedClass({ category: "Criança" }, NOW)).toBeNull();
  });
});

describe("classPromotions", () => {
  it("lists only members out of their class, by name", () => {
    const list = classPromotions([
      { id: "1", name: "Zé", birthDate: born(8), category: "Criança" },
      { id: "2", name: "Ana", birthDate: born(33), category: "Adolescente" },
      { id: "3", name: "Bia", birthDate: born(5), category: "Criança" },
      { id: "4", name: "Caio", category: "Criança" },
    ], NOW);
    expect(list.map((x) => [x.member.name, x.current, x.suggested])).toEqual([
      ["Ana", "Adolescente", "Jovem"],
      ["Zé", "Criança", "Intermediário"],
    ]);
  });
});

describe("statusPromotions", () => {
  it("suggests Candidato a Batismo from 12 for Membro Não Batizado / Assistido", () => {
    const list = statusPromotions([
      { id: "1", name: "A", birthDate: born(12), category: "Adolescente", membershipStatus: "unbaptized_member" },
      { id: "2", name: "B", birthDate: born(30), category: "Adulto", membershipStatus: "assisted" },
      { id: "3", name: "C", birthDate: born(10), category: "Intermediário", membershipStatus: "unbaptized_member" },
      { id: "4", name: "D", category: "Adulto", membershipStatus: "assisted" },
    ], NOW);
    expect(list.map((x) => [x.member.id, x.suggested, x.reason])).toEqual([
      ["1", "baptism_candidate", "baptism"],
      ["2", "baptism_candidate", "baptism"],
    ]);
  });
  it("flags someone with a function who is not a Membro", () => {
    const [x] = statusPromotions([{ id: "1", name: "A", roles: ["Diácono"], membershipStatus: "visitor" }], NOW);
    expect([x.suggested, x.reason]).toEqual(["member", "has_role"]);
  });
  it("flags a children's class marked Membro", () => {
    const [x] = statusPromotions([{ id: "1", name: "A", category: "Criança", membershipStatus: "member" }], NOW);
    expect([x.suggested, x.reason]).toEqual(["unbaptized_member", "cia_member"]);
  });
  it("ignores members with no Situação and those already right", () => {
    expect(statusPromotions([
      { id: "1", name: "A", category: "Adulto" },
      { id: "2", name: "B", category: "Adulto", roles: ["Obreiro"], membershipStatus: "member" },
      { id: "3", name: "C", birthDate: born(20), membershipStatus: "baptism_candidate" },
    ], NOW)).toEqual([]);
  });
});

describe("missingFields", () => {
  it("asks marital status and e-mail from Jovem / Adulto only", () => {
    const child = { id: "c", gender: "F", category: "Criança", birthDate: born(5), membershipStatus: "unbaptized_member" };
    const adult = { id: "a", gender: "M", category: "Adulto", birthDate: born(40), membershipStatus: "member" };
    expect(missingFields(child, { contacts: {}, now: NOW })).toEqual([]);
    expect(missingFields(adult, { contacts: {}, now: NOW })).toEqual(["maritalStatus", "email"]);
    expect(missingFields({ ...adult, maritalStatus: "married" }, { contacts: { a: { hasEmail: true } }, now: NOW })).toEqual([]);
  });
  it("skips the e-mail check when contacts are unknown", () => {
    expect(missingFields({ id: "x", category: "Jovem" }, { now: NOW })).toEqual(["birthDate", "maritalStatus", "membershipStatus", "gender"]);
  });
  it("counts a future birth date as missing", () => {
    expect(missingFields({ id: "x", gender: "F", category: "Criança", birthDate: "2030-01-01", membershipStatus: "visitor" }, { now: NOW })).toEqual(["birthDate"]);
  });
  it("incompleteMembers lists only members missing something", () => {
    const list = incompleteMembers([
      { id: "1", name: "A", gender: "F", category: "Criança", birthDate: born(5), membershipStatus: "visitor" },
      { id: "2", name: "B", category: "Criança" },
    ], { now: NOW });
    expect(list.map((x) => x.member.id)).toEqual(["2"]);
  });
});

describe("familyIssues", () => {
  it("finds one-sided links and families split across groups", () => {
    const families = [
      { id: "F1", name: "Silva", memberIds: ["1"] },
      { id: "F2", name: "Souza", memberIds: ["3", "4"] },
    ];
    const members = [
      { id: "1", name: "A", familyId: "F1", gaId: "G1" },
      { id: "2", name: "B", familyId: "F1", gaId: "G1" }, // F1.memberIds lacks 2
      { id: "3", name: "C", familyId: "", gaId: "G1" }, // only in F2.memberIds
      { id: "4", name: "D", familyId: "F2", gaId: "G2" },
    ];
    const issues = familyIssues(members, families);
    expect(issues.filter((i) => i.kind === "one_sided").map((i) => [i.member.id, i.family.id])).toEqual([["2", "F1"], ["3", "F2"]]);
    const split = issues.find((i) => i.kind === "split_groups");
    expect(split.family.id).toBe("F2");
    expect(split.gaIds.sort()).toEqual(["G1", "G2"]);
  });
  it("is empty when both sides agree and the family shares a group", () => {
    expect(familyIssues([{ id: "1", familyId: "F", gaId: "G" }, { id: "2", familyId: "F", gaId: "G" }], [{ id: "F", memberIds: ["1", "2"] }])).toEqual([]);
  });
});

describe("lateCensusChurches", () => {
  it("lists churches with no census in the last 28 days, matching by city", () => {
    const rows = [
      { church: "Newark, NJ", service_date: "2026-11-29" },
      { church: "Philadelphia, PA", service_date: "2026-10-01" },
    ];
    expect(lateCensusChurches(["Newark", "Philadelphia", "Toms River"], rows, NOW)).toEqual(["Philadelphia", "Toms River"]);
    expect(lateCensusChurches(["Newark"], [{ church: "Newark", service_date: "2026-11-03" }], NOW)).toEqual([]);
  });
});

describe("buildAlerts / visibleAlerts", () => {
  const members = [
    { id: "1", name: "A", birthDate: born(8), category: "Criança", gender: "F", membershipStatus: "unbaptized_member" },
  ];
  it("leaves out empty alerts and skips the census when rows are not loaded", () => {
    const alerts = buildAlerts({ members, families: [], now: NOW });
    expect(alerts.map((a) => [a.id, a.count])).toEqual([["class", 1]]);
    const withCensus = buildAlerts({ members, families: [], censusRows: [], churches: ["Newark"], now: NOW });
    expect(withCensus.map((a) => a.id)).toEqual(["class", "census"]);
  });
  it("hides a dismissed alert until its count changes", () => {
    const alerts = [{ id: "class", count: 2 }, { id: "status", count: 1 }];
    expect(visibleAlerts(alerts, { class: 2 }).map((a) => a.id)).toEqual(["status"]);
    expect(visibleAlerts(alerts, { class: 1 }).map((a) => a.id)).toEqual(["class", "status"]);
  });
});
