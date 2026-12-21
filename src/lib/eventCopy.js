// "Criar a partir deste": a new event made from a previous one.
//
// What comes along:
//   - the settings (fees, time, payment deadline and extension, contact rule, pause mode,
//     leaders-register-when-paused); the registration deadline keeps its distance from the
//     event date; name, date, prefix, capacity and location are typed again;
//   - the teams the admin keeps ticked (leader, members, description, assignments);
//   - optionally, registrations: the workers of the copied teams with their families
//     (the carry-over order of carryOver.js), and / or everyone registered in the source
//     event (cancelled ones left out), each family keeping its submission.
//
// Copied registrations start unpaid and pending, with new numbers. Fee and exemption are
// worked out as in addReg (regFeeFlags), and a manual exemption from the source event is
// kept. Nobody inherits "excedente" or the waitlist: once the event is full, whoever does
// not bypass capacity waits, in order. Everyone copied may pay until the new event's
// registration deadline (deadline_extended_to).
//
// Pure (no Supabase): the dialog in EventsTab and eventCopySave.js use it.
import { buildRegNumber, parseRegNumber } from "./regNumber.js";
import { familyIdOf } from "./family.js";
import { regFeeFlags } from "./regFee.js";
import { buildCarryOverRegs } from "./carryOver.js";
import { teamForRole } from "../constants/index.js";
import { regAcessibilidade, isCiaCategory } from "./acessibilidade.js";

const DAY = 86400000;
const utc = (d) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));

// Days from a to b ("YYYY-MM-DD"); null when either is missing.
export function daysBetween(a, b) {
  if (!a || !b) return null;
  return Math.round((utc(b) - utc(a)) / DAY);
}

export function shiftDate(date, days) {
  if (!date || days == null) return "";
  return new Date(utc(date) + days * DAY).toISOString().slice(0, 10);
}

// The new-event form, filled from the source event (a raw events row).
export function copyDraft(source) {
  const deadline = source.registration_deadline ?? source.registrationDeadline ?? null;
  return {
    name: "",
    prefix: "",
    date: "",
    time: source.time || "09:00",
    location: "",
    capacity: source.capacity ?? 200,
    paymentDeadlineDays: source.payment_deadline_days ?? source.paymentDeadlineDays ?? 7,
    paymentExtensionDays: source.payment_extension_days ?? source.paymentExtensionDays ?? null,
    requireContact: source.require_contact ?? source.requireContact ?? false,
    pauseMode: source.registration_pause_mode ?? null,
    leadersRegisterWhenPaused: source.leaders_register_when_paused ?? true,
    fees: { ...(source.fees || {}) },
    // How many days before the event registrations closed; the new deadline keeps it.
    deadlineLead: deadline ? daysBetween(deadline, source.date) : null,
    registrationDeadline: "",
  };
}

// The registration deadline that keeps the source's distance from the event date.
export function shiftedDeadline(draft) {
  return draft.deadlineLead == null ? "" : shiftDate(draft.date, -draft.deadlineLead);
}

// The events row to insert. The new event starts open: not paused, not locked.
export function copiedEventRow(draft, id) {
  return {
    id,
    name: draft.name.trim(),
    prefix: draft.prefix,
    date: draft.date,
    time: draft.time,
    location: (draft.location || "").trim(),
    capacity: Number(draft.capacity) || null,
    payment_deadline_days: draft.paymentDeadlineDays,
    payment_extension_days: draft.paymentExtensionDays,
    registration_deadline: draft.registrationDeadline || null,
    require_contact: !!draft.requireContact,
    registration_pause_mode: draft.pauseMode,
    leaders_register_when_paused: draft.leadersRegisterWhenPaused,
    registration_paused: false,
    registrations_locked: false,
    fees: draft.fees,
    status: "active",
  };
}

// rosters rows for the new event: the ticked teams, whole (members, leader, description,
// assignments). Empty teams come too when ticked: the leader and description are kept.
export function copiedRosterRows(sourceRosters, teamNames, eventId) {
  return (sourceRosters || [])
    .filter((r) => teamNames.includes(r.team))
    .map((r) => ({
      event_id: eventId,
      team: r.team,
      member_ids: r.memberIds || [],
      leader_id: r.leaderId || null,
      description: r.description || "",
      assignments: r.assignments || {},
    }));
}

// Exempt in the source event for a reason other than the automatic ones (Pastor / Ungido,
// a free category): an exemption someone granted, which the copy keeps.
export function isManualExempt(reg, sourceEvent) {
  if (!reg.exempt) return false;
  return !regFeeFlags(sourceEvent, reg.category, reg.role).isExempt;
}

const activeOf = (regs) => (regs || []).filter((r) => !r.cancelled);
const regNo = (r) => r.regNumber ?? r.reg_number;
const memberOf = (r) => r.memberId ?? r.member_id;

// Source registrations in their order, as submissions (a family registered together stays
// together). Numbers of the old format each make a submission of their own.
function sourceSubmissions(sourceRegs) {
  const sorted = [...activeOf(sourceRegs)].sort((a, b) => {
    const pa = parseRegNumber(regNo(a));
    const pb = parseRegNumber(regNo(b));
    if (pa && pb) return pa.submission - pb.submission || pa.person - pb.person;
    if (pa || pb) return pa ? -1 : 1;
    return String(regNo(a)).localeCompare(String(regNo(b)));
  });
  const groups = [];
  const bySubmission = new Map();
  for (const r of sorted) {
    const p = parseRegNumber(regNo(r));
    if (!p) { groups.push([r]); continue; }
    if (!bySubmission.has(p.submission)) { bySubmission.set(p.submission, []); groups.push(bySubmission.get(p.submission)); }
    bySubmission.get(p.submission).push(r);
  }
  return groups;
}

// One registrations row from a source registration; the member's current record wins
// for category, church, name and role (a child may have moved up a category).
function rowFromSource(reg, member, { families, teamOf }) {
  const role = (member ? member.role : reg.role) || "";
  const category = member?.category || reg.category;
  return {
    event_id: null,
    member_id: memberOf(reg) || "GUEST",
    member_name: member?.name || reg.memberName || reg.member_name,
    badge_name: member?.badgeName || reg.badgeName || reg.badge_name || member?.name || reg.memberName || reg.member_name,
    category,
    church: member?.church || reg.church || "",
    role,
    family_id: member ? familyIdOf(member, families) : null,
    invited_by_member_id: reg.invitedByMemberId ?? reg.invited_by_member_id ?? null,
    team: (member && teamOf.get(member.id)) || teamForRole(role),
    needs_translation: !!(reg.needsTranslation ?? reg.needs_translation),
    // The class goes with the current category: a child who grew out of the CIA leaves it.
    acessibilidade: (!!reg.acessibilidade || !!member?.acessibilidade) && isCiaCategory(category),
  };
}

// → { rows, summary } where rows are ready to insert into registrations.
//   sourceRosters: the ticked teams only, app shape ({ team, memberIds }).
//   existingRegs: registrations already in the new event (a retry skips those people and
//   numbers after them).
export function buildEventCopyRegs({
  sourceEvent, event, sourceRegs, sourceRosters, members, families, localChurches,
  includeWorkers, includeRegs, existingRegs = [], today, byName = "Sistema",
}) {
  const memberById = new Map((members || []).map((m) => [m.id, m]));
  const sourceActive = activeOf(sourceRegs);
  const manualExempt = new Set(
    sourceActive.filter((r) => memberOf(r) && memberOf(r) !== "GUEST" && isManualExempt(r, sourceEvent)).map(memberOf)
  );
  const teamOf = new Map();
  for (const r of sourceRosters || []) for (const id of r.memberIds || []) if (!teamOf.has(id)) teamOf.set(id, r.team);

  const existing = activeOf(existingRegs);
  const taken = new Set(existing.map(memberOf).filter((id) => id && id !== "GUEST"));
  const takenGuests = new Set(existing.filter((r) => memberOf(r) === "GUEST").map((r) => (r.memberName ?? r.member_name ?? "").trim().toLowerCase()));
  let alreadyThere = 0;
  const isTaken = (row) => {
    if (row.member_id === "GUEST") return takenGuests.has((row.member_name || "").trim().toLowerCase());
    return taken.has(row.member_id);
  };
  const take = (row) => {
    if (row.member_id === "GUEST") takenGuests.add((row.member_name || "").trim().toLowerCase());
    else taken.add(row.member_id);
  };

  // Submissions in order: workers and their families first, then everyone else.
  const groups = [];
  const counts = { workers: 0, previous: 0 };
  const addGroup = (rows, kind) => {
    const kept = [];
    for (const row of rows) {
      if (isTaken(row)) { if (existing.length) alreadyThere++; continue; }
      take(row);
      kept.push(row);
    }
    if (kept.length) { groups.push(kept); counts[kind] += kept.length; }
  };

  if (includeWorkers) {
    const carry = buildCarryOverRegs({ sourceRosters, members, families, localChurches, event, today, byName });
    const bySubmission = new Map();
    const sourceByMember = new Map(sourceActive.map((r) => [memberOf(r), r]));
    for (const row of carry) {
      const s = parseRegNumber(row.reg_number).submission;
      const before = sourceByMember.get(row.member_id);
      row.needs_translation = !!(before?.needsTranslation ?? before?.needs_translation);
      row.acessibilidade = before ? !!before.acessibilidade : regAcessibilidade(memberById.get(row.member_id), row.category);
      if (!bySubmission.has(s)) bySubmission.set(s, []);
      bySubmission.get(s).push(row);
    }
    for (const rows of bySubmission.values()) addGroup(rows, "workers");
  }
  if (includeRegs) {
    for (const group of sourceSubmissions(sourceRegs)) {
      addGroup(group.map((r) => rowFromSource(r, memberById.get(memberOf(r)), { families, teamOf })), "previous");
    }
  }

  // Numbers, fees, capacity and the payment deadline.
  const start = existing.reduce((max, r) => Math.max(max, parseRegNumber(regNo(r))?.submission || 0), 0);
  let used = existing.filter((r) => !r.waitlisted).length;
  const capacity = Number(event.capacity) || 0;
  const deadlineTo = event.registration_deadline || null;
  let waitlisted = 0;
  const rows = [];
  groups.forEach((group, gi) => {
    group.forEach((row, pi) => {
      const flags = regFeeFlags(event, row.category, row.role, manualExempt.has(row.member_id));
      const waits = capacity > 0 && used >= capacity && !flags.bypassesCapacity;
      if (waits) waitlisted++; else used++;
      rows.push({
        ...row,
        reg_number: buildRegNumber(event.prefix, today, start + gi + 1, pi + 1),
        event_id: event.id,
        fee: flags.fee,
        exempt: flags.isExempt,
        paid: false,
        cancelled: false,
        waitlisted: waits,
        waitlist_reason: waits ? "Capacidade esgotada" : null,
        excedente: false,
        needs_translation: !!row.needs_translation,
        acessibilidade: !!row.acessibilidade,
        deadline_extended_to: waits ? null : deadlineTo,
        note: `Copiado de ${sourceEvent.id}`,
        badge_printed: false,
        timeline: [
          { status: "Submetido", date: today, by: byName },
          { status: "Pendente", date: today, by: "Sistema" },
        ],
        registered_at: today,
        registered_by: byName,
      });
    });
  });

  return { rows, summary: { ...counts, total: rows.length, waitlisted, alreadyThere } };
}
