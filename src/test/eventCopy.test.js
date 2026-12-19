import { describe, it, expect } from "vitest";
import {
  daysBetween, shiftDate, copyDraft, shiftedDeadline, copiedEventRow, copiedRosterRows,
  isManualExempt, buildEventCopyRegs,
} from "../lib/eventCopy.js";

const fees = { "0-3": 0, Criança: 0, Intermediário: 0, Adolescente: 25, Jovem: 25, Adulto: 25 };
const source = {
  id: "EVT003", name: "Seminário Dezembro", prefix: "PA202612", date: "2026-12-12", time: "09:30",
  location: "Philadelphia, PA", capacity: 200, payment_deadline_days: 10, payment_extension_days: 5,
  registration_deadline: "2026-11-29", require_contact: true, registration_pause_mode: "waitlist",
  leaders_register_when_paused: false, registration_paused: true, registrations_locked: true, fees,
};
const event = {
  id: "EVT004", prefix: "PA202701", date: "2027-01-23", capacity: 400, fees,
  registration_deadline: "2027-01-10",
};
const today = "2026-12-19";

const m = (id, name, extra = {}) => ({ id, name, category: "Adulto", church: "Newark, NJ", role: "", ...extra });
const reg = (n, memberId, name, extra = {}) => ({
  id: "r" + n, eventId: "EVT003", regNumber: n, memberId, memberName: name, category: "Adulto",
  church: "Newark, NJ", role: "", exempt: false, cancelled: false, waitlisted: false, ...extra,
});

describe("dates", () => {
  it("counts and shifts days across months and years", () => {
    expect(daysBetween("2026-11-29", "2026-12-12")).toBe(13);
    expect(shiftDate("2027-01-23", -13)).toBe("2027-01-10");
    expect(shiftDate("", 3)).toBe("");
  });
});

describe("copyDraft / copiedEventRow", () => {
  it("keeps the settings and leaves name, date, prefix and location to type", () => {
    const d = copyDraft(source);
    expect(d).toMatchObject({
      name: "", prefix: "", date: "", location: "", time: "09:30", capacity: 200,
      paymentDeadlineDays: 10, paymentExtensionDays: 5, requireContact: true,
      pauseMode: "waitlist", leadersRegisterWhenPaused: false, fees, deadlineLead: 13,
    });
    expect(d.fees).not.toBe(source.fees);
  });

  it("moves the registration deadline with the new date", () => {
    expect(shiftedDeadline({ ...copyDraft(source), date: "2027-01-23" })).toBe("2027-01-10");
    expect(shiftedDeadline({ ...copyDraft({ ...source, registration_deadline: null }), date: "2027-01-23" })).toBe("");
  });

  it("makes an open event (not paused or locked), location optional", () => {
    const row = copiedEventRow({ ...copyDraft(source), name: " Seminário Janeiro ", prefix: "PA202701", date: "2027-01-23", capacity: 400, registrationDeadline: "2027-01-10" }, "EVT004");
    expect(row).toMatchObject({
      id: "EVT004", name: "Seminário Janeiro", location: "", capacity: 400, registration_deadline: "2027-01-10",
      payment_deadline_days: 10, payment_extension_days: 5, require_contact: true,
      registration_pause_mode: "waitlist", leaders_register_when_paused: false,
      registration_paused: false, registrations_locked: false, status: "active",
    });
  });
});

describe("copiedRosterRows", () => {
  it("copies the ticked teams whole: members, leader, description, assignments", () => {
    const rosters = [
      { team: "Cozinha", memberIds: ["M1"], leaderId: "M1", description: "Almoço", assignments: { M1: "Chefe" } },
      { team: "Som", memberIds: ["M2"], leaderId: null },
    ];
    expect(copiedRosterRows(rosters, ["Cozinha"], "EVT004")).toEqual([
      { event_id: "EVT004", team: "Cozinha", member_ids: ["M1"], leader_id: "M1", description: "Almoço", assignments: { M1: "Chefe" } },
    ]);
  });
});

describe("isManualExempt", () => {
  it("is true only for an exemption someone granted", () => {
    expect(isManualExempt({ exempt: true, category: "Adulto", role: "" }, source)).toBe(true);
    expect(isManualExempt({ exempt: true, category: "Adulto", role: "Pastor" }, source)).toBe(false);
    expect(isManualExempt({ exempt: true, category: "Criança", role: "" }, source)).toBe(false);
    expect(isManualExempt({ exempt: false, category: "Adulto", role: "" }, source)).toBe(false);
  });
});

describe("buildEventCopyRegs — everyone registered", () => {
  const members = [
    m("M1", "Ana Lima", { familyId: "F1" }),
    m("M2", "Beto Lima", { familyId: "F1", category: "Adolescente" }), // was Intermediário in December
    m("M3", "Caio Souza"),
    m("M4", "Dora Reis", { role: "Pastor" }),
  ];
  const families = [{ id: "F1", memberIds: ["M1", "M2"] }];
  const sourceRegs = [
    reg("PA202612-1101-002-1", "M3", "Caio Souza", { exempt: true, paid: true }), // manual exemption
    reg("PA202612-1101-001-1", "M1", "Ana Lima", { paid: true }),
    reg("PA202612-1101-001-2", "M2", "Beto Lima", { category: "Intermediário", exempt: true }),
    reg("PA202612-1102-003-1", "M9", "Saiu", { cancelled: true }),
    reg("PA202612-1102-004-1", "M4", "Dora Reis", { role: "Pastor", exempt: true, excedente: true }),
    reg("PA202612-1102-005-1", "GUEST", "Visitante X", { needsTranslation: true }),
  ];
  const build = (extra = {}) => buildEventCopyRegs({
    sourceEvent: source, event, sourceRegs, sourceRosters: [], members, families, localChurches: [],
    includeWorkers: false, includeRegs: true, today, byName: "Admin", ...extra,
  });

  it("keeps the order and the families' submissions, skipping cancelled ones, with new numbers", () => {
    const { rows } = build();
    expect(rows.map((r) => [r.reg_number, r.member_name])).toEqual([
      ["PA202701-1219-001-1", "Ana Lima"],
      ["PA202701-1219-001-2", "Beto Lima"],
      ["PA202701-1219-002-1", "Caio Souza"],
      ["PA202701-1219-003-1", "Dora Reis"],
      ["PA202701-1219-004-1", "Visitante X"],
    ]);
  });

  it("starts everyone unpaid, pending, not excedente, with the note and timeline", () => {
    for (const r of build().rows) {
      expect(r).toMatchObject({ event_id: "EVT004", paid: false, cancelled: false, waitlisted: false, excedente: false, note: "Copiado de EVT003", registered_at: today, registered_by: "Admin" });
      expect(r.timeline.map((x) => x.status)).toEqual(["Submetido", "Pendente"]);
    }
  });

  it("works out fees from the new event, keeping manual exemptions", () => {
    const by = Object.fromEntries(build().rows.map((r) => [r.member_name, r]));
    expect(by["Beto Lima"]).toMatchObject({ category: "Adolescente", fee: 25, exempt: false }); // grew out of a free category
    expect(by["Caio Souza"]).toMatchObject({ fee: 0, exempt: true }); // manual exemption kept
    expect(by["Dora Reis"]).toMatchObject({ fee: 0, exempt: true }); // Pastor
    expect(by["Ana Lima"]).toMatchObject({ fee: 25, exempt: false, family_id: "F1" });
    expect(by["Visitante X"]).toMatchObject({ member_id: "GUEST", needs_translation: true, fee: 25 });
  });

  it("gives everyone until the new registration deadline to pay", () => {
    expect(build().rows.every((r) => r.deadline_extended_to === "2027-01-10")).toBe(true);
  });

  it("waitlists, in order, whoever does not fit once full (Pastor and manual exemptions bypass)", () => {
    const { rows, summary } = build({ event: { ...event, capacity: 1 } });
    const wait = Object.fromEntries(rows.map((r) => [r.member_name, r.waitlisted]));
    expect(wait).toEqual({ "Ana Lima": false, "Beto Lima": true, "Caio Souza": false, "Dora Reis": false, "Visitante X": true });
    expect(rows.find((r) => r.member_name === "Beto Lima")).toMatchObject({ waitlist_reason: "Capacidade esgotada", deadline_extended_to: null });
    expect(summary.waitlisted).toBe(2);
  });

  it("on a retry, skips people already in the new event and numbers after them", () => {
    const existingRegs = [
      { member_id: "M1", member_name: "Ana Lima", reg_number: "PA202701-1219-001-1", cancelled: false, waitlisted: false },
      { member_id: "GUEST", member_name: "Visitante X", reg_number: "PA202701-1219-002-1", cancelled: false, waitlisted: false },
    ];
    const { rows, summary } = build({ existingRegs });
    expect(rows.map((r) => [r.reg_number, r.member_name])).toEqual([
      ["PA202701-1219-003-1", "Beto Lima"],
      ["PA202701-1219-004-1", "Caio Souza"],
      ["PA202701-1219-005-1", "Dora Reis"],
    ]);
    expect(summary.alreadyThere).toBe(2);
  });
});

describe("buildEventCopyRegs — workers and their families", () => {
  const members = [
    m("M287", "Nairon Pimentel", { role: "Pastor", familyId: "F1" }),
    m("M500", "Rose Pimentel"), // linked only through families.memberIds
    m("M700", "Ana Costa", { familyId: "F2" }),
    m("M701", "Bia Costa", { familyId: "F2", category: "Criança", acessibilidade: true }),
    m("M800", "Zeca Dias"),
  ];
  const families = [{ id: "F1", memberIds: ["M287", "M500"] }, { id: "F2", memberIds: ["M700", "M701"] }];
  const sourceRosters = [
    { team: "Pastores", memberIds: ["M287"] },
    { team: "Cozinha", memberIds: ["M700"] },
  ];
  const sourceRegs = [
    reg("PA202612-1101-001-1", "M800", "Zeca Dias", { exempt: true }),
    reg("PA202612-1101-002-1", "M700", "Ana Costa", { exempt: true }),
  ];
  const build = (extra = {}) => buildEventCopyRegs({
    sourceEvent: source, event, sourceRegs, sourceRosters, members, families, localChurches: ["Newark, NJ"],
    includeWorkers: true, includeRegs: false, today, byName: "Admin", ...extra,
  });

  it("registers the leadership first, then team members, each with their whole family", () => {
    const { rows, summary } = build();
    expect(rows.map((r) => [r.reg_number, r.member_name, r.team])).toEqual([
      ["PA202701-1219-001-1", "Nairon Pimentel", "Pastores"],
      ["PA202701-1219-001-2", "Rose Pimentel", "Participante"],
      ["PA202701-1219-002-1", "Ana Costa", "Cozinha"],
      ["PA202701-1219-002-2", "Bia Costa", "Participante"],
    ]);
    expect(summary).toMatchObject({ workers: 4, previous: 0, total: 4 });
    expect(rows.find((r) => r.member_name === "Bia Costa").acessibilidade).toBe(true);
    expect(rows.find((r) => r.member_name === "Ana Costa")).toMatchObject({ exempt: true, fee: 0 }); // manual exemption kept
  });

  it("with both options, adds the other registrants after, without registering anyone twice", () => {
    const { rows, summary } = build({ includeRegs: true });
    expect(rows.map((r) => r.member_name)).toEqual(["Nairon Pimentel", "Rose Pimentel", "Ana Costa", "Bia Costa", "Zeca Dias"]);
    expect(rows.at(-1).reg_number).toBe("PA202701-1219-003-1");
    expect(summary).toMatchObject({ workers: 4, previous: 1, total: 5 });
  });

  it("registers nobody when neither option is on", () => {
    expect(build({ includeWorkers: false }).rows).toEqual([]);
  });
});
