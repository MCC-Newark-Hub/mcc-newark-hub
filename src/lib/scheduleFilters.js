// Who may fill a schedule position. Inside one field the values are alternatives (Obreiro OR Diácono); different
// fields must all hold (role AND instrument AND gender). An empty field means "anyone".
import { rolesOf } from "@/lib/memberRoles";

export function matchesPosition(member, position) {
  if (!member || !position) return false;
  const roles = position.roles || [];
  const instruments = position.instruments || [];
  if (roles.length && !rolesOf(member).some((r) => roles.includes(r))) return false;
  if (instruments.length && !(member.instruments || []).some((i) => instruments.includes(i))) return false;
  if (position.gender && member.gender !== position.gender) return false;
  return true;
}

const active = (positions) => (positions || []).filter((p) => p.isActive !== false);

export const matchingPositionIds = (member, positions) =>
  active(positions).filter((p) => matchesPosition(member, p)).map((p) => p.id);

export const eligibleMembers = (members, positions) =>
  (members || []).filter((m) => matchingPositionIds(m, positions).length > 0);
