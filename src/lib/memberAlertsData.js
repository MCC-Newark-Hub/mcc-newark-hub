// Avisos do Diretório: the reads and writes behind the alerts (rules in memberAlerts.js).
import { sb } from "@/lib/supabase";
import { mapMember } from "@/hooks/useAppData";
import { fetchContactStatus } from "@/lib/contactApi";
import { listCensus } from "@/lib/censusData";
import { syncMemberToRegistrations } from "@/lib/syncMemberName";
import { CENSUS_LATE_DAYS } from "@/lib/memberAlerts";

// Camel-case member fields the alert pages may change → members columns.
const COLUMN = { category: "category", membershipStatus: "membership_status" };

// Saves one suggestion (class or Situação) and updates the screen. A class change also reaches the member's open
// registrations, as Editar Membro does. Returns null on success, or an error message.
export async function applyMemberChange({ member, field, value, setMembers, setRegs, logAudit }) {
  const column = COLUMN[field];
  if (!member?.id || !column) return "invalid";
  const { data, error } = await sb.from("members").update({ [column]: value }).eq("id", member.id).select();
  if (error) return error.message;
  if (!data?.length) return "not_found";
  setMembers?.((prev) => prev.map((m) => (m.id === member.id ? mapMember({ ...data[0] }) : m)));
  if (field === "category") {
    await syncMemberToRegistrations({ memberId: member.id, category: value, setRegs });
  }
  logAudit?.("member_updated", "member", member.id, member.name, { [column]: value, from: member[field] || null, via: "alerts" });
  return null;
}

// Links a member and a family on both sides (members.family_id and families.member_ids). Returns null or an error.
export async function fixFamilyLink({ member, family, setMembers, setFamilies }) {
  if (!member?.id || !family?.id) return "invalid";
  if (member.familyId !== family.id) {
    const { data, error } = await sb.from("members").update({ family_id: family.id }).eq("id", member.id).select("id");
    if (error) return error.message;
    if (!data?.length) return "not_found";
    setMembers?.((prev) => prev.map((m) => (m.id === member.id ? { ...m, familyId: family.id } : m)));
  }
  if (!(family.memberIds || []).includes(member.id)) {
    const ids = [...new Set([...(family.memberIds || []), member.id])];
    const { data, error } = await sb.from("families").update({ member_ids: ids }).eq("id", family.id).select("id");
    if (error) return error.message;
    if (!data?.length) return "not_found";
    setFamilies?.((prev) => prev.map((f) => (f.id === family.id ? { ...f, memberIds: ids } : f)));
  }
  return null;
}

// { [memberId]: { hasPhone, hasEmail } } for many members (contact_status reads 300 ids per call).
export async function fetchAlertContacts(memberIds) {
  const ids = [...new Set((memberIds || []).filter(Boolean))];
  const out = {};
  for (let i = 0; i < ids.length; i += 300) Object.assign(out, await fetchContactStatus(ids.slice(i, i + 300)));
  return out;
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// service_census rows of the last CENSUS_LATE_DAYS days (every church; matched by city in lateCensusChurches),
// or null when they could not be read (then the attendance alert is left out).
export async function fetchRecentCensus(now = new Date()) {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - CENSUS_LATE_DAYS);
  const { data, error } = await listCensus({ from: iso(from), to: iso(now) });
  return error ? null : data;
}
