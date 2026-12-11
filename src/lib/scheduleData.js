// Data access for the schedules engine (Escalas and the public /escalas pages). Rows stay snake_case in the
// database; the mappers give the screens camelCase objects, like useAppData does.
import { sb } from "@/lib/supabase";

export const SCHEDULES_PUBLIC_PATH = "/escalas";

export const mapType = (r) => ({
  id: r.id,
  slug: r.slug,
  namePt: r.name_pt,
  nameEn: r.name_en,
  color: r.color,
  icon: r.icon,
  teamId: r.team_id ?? null,
  mode: r.mode,
  unit: r.unit,
  slots: r.slots || [],
  ruleOncePerWeek: r.rule_once_per_week !== false,
  ruleNoConsecutiveSameSlot: r.rule_no_consecutive_same_slot !== false,
  ruleBalanceLoad: r.rule_balance_load !== false,
  isActive: r.is_active !== false,
  sortOrder: r.sort_order ?? 0,
});

export const mapPosition = (r) => ({
  id: r.id,
  typeId: r.type_id,
  namePt: r.name_pt,
  nameEn: r.name_en,
  count: r.count ?? 1,
  roles: r.roles || [],
  instruments: r.instruments || [],
  gender: r.gender || null,
  isActive: r.is_active !== false,
  sortOrder: r.sort_order ?? 0,
});

export const mapPerson = (r) => ({
  id: r.id,
  typeId: r.type_id,
  memberId: r.member_id || null,
  name: r.name,
  days: r.days || [],
  positionIds: r.position_ids || [],
  isActive: r.is_active !== false,
});

export async function fetchScheduleConfig() {
  const [t, p] = await Promise.all([
    sb.from("schedule_types").select("*").order("sort_order"),
    sb.from("schedule_positions").select("*").order("sort_order"),
  ]);
  return { types: (t.data || []).map(mapType), positions: (p.data || []).map(mapPosition), error: t.error || p.error || null };
}

export async function fetchPeople(typeId) {
  const { data, error } = await sb.from("schedule_people").select("*").eq("type_id", typeId).order("name");
  return { people: (data || []).map(mapPerson), error };
}

export async function fetchScheduleMonth(typeId, month) {
  const [m, rows] = await Promise.all([
    sb.from("schedule_months").select("*").eq("type_id", typeId).eq("month", month).maybeSingle(),
    sb.from("schedule_assignments").select("*").eq("type_id", typeId).eq("month", month).order("service_date").order("created_at"),
  ]);
  return { info: m.data || null, rows: rows.data || [], error: m.error || rows.error || null };
}

export const toAssignmentRows = (typeId, month, assignments) =>
  assignments.map((a) => ({
    type_id: typeId,
    month,
    service_date: a.date,
    slot: a.slot,
    position_id: a.positionId,
    person_id: a.personId,
    person_name: a.personName,
  }));

// Swaps one schedule's month for `rows`. The client can't run a transaction, so the old rows are kept in hand and
// put back if the insert fails — a published month is never left empty.
export async function replaceScheduleMonth(typeId, month, rows) {
  const old = await sb.from("schedule_assignments").select("*").eq("type_id", typeId).eq("month", month);
  if (old.error) return { data: null, error: old.error };
  const del = await sb.from("schedule_assignments").delete().eq("type_id", typeId).eq("month", month).select();
  if (del.error) return { data: null, error: del.error };
  if (!rows.length) return { data: [], error: null };
  const ins = await sb.from("schedule_assignments").insert(rows).select();
  if (!ins.error) return { data: ins.data || [], error: null };
  if (old.data?.length) {
    const back = await sb.from("schedule_assignments").insert(old.data);
    if (back.error) console.error("schedule assignments restore error:", back.error);
  }
  return { data: null, error: ins.error };
}
