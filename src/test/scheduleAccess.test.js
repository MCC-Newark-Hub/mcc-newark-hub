// src/test/scheduleAccess.test.js
import { describe, it, expect } from "vitest";
import { canSeeSection, canManageSchedule, canConfigureSchedules, scheduleTeamNames } from "@/lib/sectionAccess";

const TEAMS = [{ id: "t-som", name: "Som & Projeção" }, { id: "t-prof", name: "Professoras" }, { id: "t-gl", name: "Grupo de Louvor" }];
const SOM = { id: "som", teamId: "t-som", isActive: true };
const PROF = { id: "prof", teamId: "t-prof", isActive: true };
const OLD = { id: "old", teamId: "t-gl", isActive: false };
const PORTA = { id: "porta", teamId: null, isActive: true };
const leader = (teams) => ({ sysRole: "team_leader", teamLeads: teams });

describe("scheduleTeamNames", () => {
  it("lists the teams of active schedules only", () => {
    expect(scheduleTeamNames([SOM, PROF, OLD, PORTA], TEAMS)).toEqual(["Som & Projeção", "Professoras"]);
  });
});

describe("canSeeSection('schedule')", () => {
  const ctx = { scheduleTeams: ["Som & Projeção", "Professoras"] };

  it("lets a team leader in only when they lead a schedule's team", () => {
    expect(canSeeSection(leader(["Som & Projeção"]), "schedule", ctx)).toBe(true);
    expect(canSeeSection(leader(["Cozinha"]), "schedule", ctx)).toBe(false);
  });

  it("keeps today's behaviour without the schedule context", () => {
    expect(canSeeSection(leader(["Som & Projeção"]), "schedule")).toBe(false);
    expect(canSeeSection({ sysRole: "clerk" }, "schedule")).toBe(true);
    expect(canSeeSection({ sysRole: "ga_leader" }, "schedule", ctx)).toBe(false);
  });
});

describe("canManageSchedule", () => {
  it("lets admin, clerk, pastor and treasurer manage every schedule", () => {
    for (const r of ["admin", "clerk", "pastor", "treasurer"]) expect(canManageSchedule({ sysRole: r }, PORTA, TEAMS)).toBe(true);
  });

  it("lets a team leader manage only their team's schedules", () => {
    const wenderson = leader(["Som & Projeção"]);
    expect(canManageSchedule(wenderson, SOM, TEAMS)).toBe(true);
    expect(canManageSchedule(wenderson, PROF, TEAMS)).toBe(false);
    expect(canManageSchedule(wenderson, PORTA, TEAMS)).toBe(false);
  });

  it("reads every profile the user holds", () => {
    expect(canManageSchedule({ sysRoles: ["ga_leader", "team_leader"], teamLeads: ["Professoras"] }, PROF, TEAMS)).toBe(true);
  });
});

describe("canConfigureSchedules", () => {
  it("is admin only", () => {
    expect(canConfigureSchedules({ sysRole: "admin" })).toBe(true);
    expect(canConfigureSchedules({ sysRoles: ["clerk", "pastor"] })).toBe(false);
    expect(canConfigureSchedules(leader(["Som & Projeção"]))).toBe(false);
  });
});
