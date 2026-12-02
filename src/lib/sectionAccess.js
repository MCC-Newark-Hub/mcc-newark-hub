// Who may open each Hub section. One list for both the Home tiles and the route guard, so a profile that has no
// tile also gets the "no access" message when it types the URL.
import { GL_TEAM } from "@/lib/praiseLists";

export const SECTION_ROLES = {
  events: ["admin", "clerk", "pastor", "ga_leader", "team_leader", "treasurer"],
  cms: ["admin", "clerk", "pastor", "ga_leader"],
  // GA leaders only reach the Trombetas e Festas and Visitas tabs; GA secretaries only Visitas (AssistanceSection filters)
  assistance: ["admin", "clerk", "pastor", "ga_leader", "ga_secretary"],
  // GA leaders don't need Escalas or Culto Profético (they still see them through any other role they hold)
  schedule: ["admin", "clerk", "pastor", "treasurer"],
  worship: ["admin", "clerk", "pastor", "treasurer"],
  apprentice: ["admin", "clerk", "pastor"],
  settings: ["admin"],
};

export const rolesOf = (user) => (user?.sysRoles?.length ? user.sysRoles : [user?.sysRole].filter(Boolean));

export function canSeeSection(user, id, ctx = {}) {
  const roles = rolesOf(user);
  if ((SECTION_ROLES[id] || []).some((r) => roles.includes(r))) return true;
  // team leaders only reach Culto Profético when they lead the Grupo de Louvor (they manage the praise lists)
  if (id === "worship" && roles.includes("team_leader")) return (user?.teamLeads || []).includes(GL_TEAM);
  // …and Escalas when they lead the team of some active schedule (ctx.scheduleTeams, from scheduleTeamNames)
  if (id === "schedule" && roles.includes("team_leader")) return (user?.teamLeads || []).some((t) => (ctx.scheduleTeams || []).includes(t));
  return false;
}

// ── Escalas (schedules engine) ────────────────────────────────────────────────────────────────────────────────
// Who manages every schedule; anyone else only manages the schedules of the teams they lead.
export const SCHEDULE_MANAGER_ROLES = SECTION_ROLES.schedule;

const teamNameOf = (teamId, teams) => (teams || []).find((t) => t.id === teamId)?.name || null;

// Names of the teams linked to active schedules — what canSeeSection needs as ctx.scheduleTeams.
export function scheduleTeamNames(types, teams) {
  const names = (types || []).filter((t) => t.isActive !== false && t.teamId).map((t) => teamNameOf(t.teamId, teams)).filter(Boolean);
  return [...new Set(names)];
}

export function canManageSchedule(user, type, teams) {
  const roles = rolesOf(user);
  if (SCHEDULE_MANAGER_ROLES.some((r) => roles.includes(r))) return true;
  if (!roles.includes("team_leader") || !type?.teamId) return false;
  const team = teamNameOf(type.teamId, teams);
  return !!team && (user?.teamLeads || []).includes(team);
}

// Creating schedules and changing their rules is the admin's job.
export const canConfigureSchedules = (user) => rolesOf(user).includes("admin");
