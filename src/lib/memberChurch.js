// The church a member is saved under: the chosen group's church, else the member's own church, else (a new member
// without a group) the editor's church. Never the editor's church over an existing member's: a secretary who sees
// several churches would otherwise move every member they edit into their own church.
export function memberChurchFor(member, gas, defaultChurch) {
  const ga = member?.gaId ? (gas || []).find((g) => g.id === member.gaId) : null;
  return String(ga?.church || member?.church || defaultChurch || "").trim();
}
