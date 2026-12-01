// `npm run dev` has no serverless functions: an in-memory stand-in for api/trumpet-guests.js,
// seeded from the dev directory. No scope checks (the tab already filters by scope). Dev only.
import { INIT_GAS, INIT_MEMBERS } from "@/dev/seeds";
import { toGuest, cleanGuestInput, buildStats, buildSummary, guestKey, toSharedList, isGuestStatus, isAttendedStatus, foldText, SELF_MAX, isPresenceReport, statusOf } from "@/lib/trumpets";

const rows = [];
const goals = [];
const editions = {};
const links = []; // { year, ga_id, token, created_at }
let seq = 0;
const now = () => new Date().toISOString();
const err = (error) => { throw new Error(error); };
const find = (id) => rows.find((r) => r.id === id) || err("not_found");
const churchOf = (gaId) => INIT_GAS.find((g) => g.id === gaId)?.church || "";
const counted = (r) => !r.pending; // pending guests (members' page) count nowhere
const thisYear = () => Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }).slice(0, 4));
const memberGa = (memberId) => {
  const m = INIT_MEMBERS.find((x) => x.id === memberId) || err("member_not_found");
  const ga = INIT_GAS.find((g) => g.id === m.gaId) || err("no_ga");
  return { m, ga };
};

export function devTrumpets(body) {
  const year = Number(body.year);
  switch (body.action) {
    case "list":
      return { guests: rows.filter((r) => r.year === year).map(toGuest) };
    case "create": {
      const { error, fields } = cleanGuestInput(body);
      if (error) err(error);
      const row = { ...fields, id: `dev-${++seq}`, year, church: churchOf(fields.ga_id), attended_at: null, status: "invited", created_at: now(), updated_at: now() };
      rows.push(row);
      return { guest: toGuest(row) };
    }
    case "import": {
      const cleaned = (body.guests || []).map((g) => {
        const { error, fields } = cleanGuestInput(g);
        if (error) err(error);
        return fields;
      });
      const keys = new Set(rows.filter((r) => r.year === year).map((r) => guestKey(r.name, r.phone)));
      const fresh = cleaned.filter((f) => !keys.has(guestKey(f.name, f.phone)) && keys.add(guestKey(f.name, f.phone)));
      const added = fresh.map((f) => ({ ...f, id: `dev-${++seq}`, year, church: churchOf(f.ga_id), attended_at: null, status: "invited", created_at: now(), updated_at: now() }));
      rows.push(...added);
      return { guests: added.map(toGuest), skipped: cleaned.length - fresh.length };
    }
    case "update": {
      const row = find(body.id);
      const { error, fields } = cleanGuestInput(body);
      if (error) err(error);
      Object.assign(row, fields, { church: churchOf(fields.ga_id), updated_at: now() });
      return { guest: toGuest(row) };
    }
    case "status": {
      const row = find(body.id);
      if (!isGuestStatus(body.status)) err("invalid_status");
      row.attended_at = isAttendedStatus(body.status) ? row.attended_at || now() : null;
      row.status = body.status;
      row.reported_status = null;
      return { guest: toGuest(row) };
    }
    case "delete":
      rows.splice(rows.indexOf(find(body.id)), 1);
      return { ok: true };
    case "goals":
      return { goals: goals.filter((g) => g.year === year).map(({ church, goal }) => ({ church, goal })) };
    case "setGoal": {
      const i = goals.findIndex((g) => g.year === year && g.church === (body.church || ""));
      if (i >= 0) goals.splice(i, 1);
      if (Number(body.goal) > 0) goals.push({ year, church: body.church || "", goal: Number(body.goal) });
      return { ok: true };
    }
    case "review": {
      const r = find(body.id);
      if (!r.pending) err("not_pending");
      if (!body.accept) { rows.splice(rows.indexOf(r), 1); return { ok: true }; }
      Object.assign(r, { pending: false, updated_at: now() });
      return { guest: toGuest(r) };
    }
    case "setSelfOpen":
      editions[year] = { ...(editions[year] || { reasons: "", reasonsEn: "" }), selfOpen: !!body.open };
      return { ok: true };
    case "reasons": {
      const y = thisYear();
      const e = editions[y] || {};
      return { reasons: { year: y, reasons: e.reasons || "", reasonsEn: e.reasonsEn || "" } };
    }
    case "selfInfo": {
      const y = thisYear();
      const e = editions[y] || {};
      const churches = e.selfOpen ? [...new Set(INIT_GAS.map((g) => g.church))].sort() : [];
      return { info: { open: !!e.selfOpen, year: y, churches, reasons: e.reasons || "", reasonsEn: e.reasonsEn || "" } };
    }
    case "selfSearch": {
      if (!editions[thisYear()]?.selfOpen) err("self_closed");
      const q = foldText(body.q);
      if (q.length < 3) return { members: [] };
      return { members: INIT_MEMBERS.filter((m) => m.church === body.church && foldText(m.name).includes(q)).slice(0, 10).map(({ id, name }) => ({ id, name })) };
    }
    case "selfPick": {
      if (!editions[thisYear()]?.selfOpen) err("self_closed");
      const { m, ga } = memberGa(body.memberId);
      return { pick: { member: { id: m.id, name: m.name }, ga: { id: ga.id, name: ga.name }, leader: INIT_MEMBERS.find((x) => x.id === ga.leaderId)?.name || null } };
    }
    case "selfGuests": {
      const y = thisYear();
      if (!editions[y]?.selfOpen) err("self_closed");
      const { m, ga } = memberGa(body.memberId);
      return { guests: rows.filter((r) => r.year === y && r.ga_id === ga.id && r.invited_by_member_id === m.id).map((r) => ({ id: r.id, name: r.name, status: statusOf(r), reported: r.reported_status || null, pending: !!r.pending })) };
    }
    case "selfReport": {
      const y = thisYear();
      if (!editions[y]?.selfOpen) err("self_closed");
      const { m } = memberGa(body.memberId);
      const r = rows.find((x) => x.id === body.id && x.invited_by_member_id === m.id) || err("not_found");
      if (body.presence !== null && !isPresenceReport(body.presence)) err("invalid_presence");
      if (r.pending) err("not_confirmed");
      if (isAttendedStatus(statusOf(r))) err("already_present");
      r.reported_status = body.presence;
      return { ok: true };
    }
    case "presence": {
      const r = find(body.id);
      if (!isPresenceReport(r.reported_status)) err("not_reported");
      if (body.accept) Object.assign(r, { status: r.reported_status, attended_at: r.attended_at || now() });
      r.reported_status = null;
      return { guest: toGuest(r) };
    }
    case "selfSubmit": {
      const y = thisYear();
      if (!editions[y]?.selfOpen) err("self_closed");
      const { m, ga } = memberGa(body.memberId);
      const list = body.guests || [];
      if (!list.length || list.length > SELF_MAX) err("invalid_self");
      const cleaned = list.map((g) => {
        const { error, fields } = cleanGuestInput({ ...g, gaId: ga.id, invitedByMemberId: m.id });
        if (error) err(error);
        return fields;
      });
      const keys = new Set(rows.filter((r) => r.year === y && r.ga_id === ga.id).map((r) => guestKey(r.name, r.phone)));
      const fresh = cleaned.filter((f) => !keys.has(guestKey(f.name, f.phone)) && keys.add(guestKey(f.name, f.phone)));
      rows.push(...fresh.map((f) => ({ ...f, id: `dev-${++seq}`, year: y, church: ga.church, attended_at: null, status: "invited", pending: true, created_at: now(), updated_at: now() })));
      return { added: fresh.length, skipped: cleaned.length - fresh.length };
    }
    case "summary":
      return {
        summary: buildSummary(rows.filter((r) => r.year === year && counted(r)), {
          gas: INIT_GAS, members: INIT_MEMBERS, goals: goals.filter((g) => g.year === year),
        }),
      };
    case "edition":
      return { edition: { reasons: "", reasonsEn: "", selfOpen: false, ...editions[year] } };
    case "setEdition":
      editions[year] = { ...editions[year], reasons: body.reasons || "", reasonsEn: body.reasonsEn || "" };
      return { ok: true };
    case "stats": {
      const church = body.church || "";
      const churches = [...new Set(INIT_GAS.map((g) => g.church))].sort();
      const stats = buildStats(rows.filter((r) => (r.year === year || r.year === year - 1) && counted(r) && (!church || r.church === church)), {
          year, gas: INIT_GAS, members: INIT_MEMBERS, goals: goals.filter((g) => g.year === year),
          today: new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }),
        });
      return { stats: { ...stats, church, churches } };
    }
    case "shareGet": {
      const l = links.find((x) => x.year === year && x.ga_id === body.gaId);
      return { link: l ? { token: l.token, createdAt: l.created_at } : null };
    }
    case "shareCreate": {
      const i = links.findIndex((x) => x.year === year && x.ga_id === body.gaId);
      if (i >= 0) links.splice(i, 1);
      const l = { year, ga_id: body.gaId, token: `dev${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`.padEnd(24, "x"), created_at: now() };
      links.push(l);
      return { link: { token: l.token, createdAt: l.created_at } };
    }
    case "shareRevoke": {
      const i = links.findIndex((x) => x.year === year && x.ga_id === body.gaId);
      if (i >= 0) links.splice(i, 1);
      return { ok: true };
    }
    case "shared": {
      const l = links.find((x) => x.token === body.token) || err("link_not_found");
      const ga = INIT_GAS.find((g) => g.id === l.ga_id);
      return { list: toSharedList(rows.filter((r) => r.year === l.year && r.ga_id === l.ga_id && counted(r)), { members: INIT_MEMBERS, ga, year: l.year }) };
    }
    default:
      return err("unknown_action");
  }
}
