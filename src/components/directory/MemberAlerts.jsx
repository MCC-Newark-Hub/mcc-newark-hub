import { useEffect, useMemo, useState } from "react";
import { GraduationCap, Star, AlertCircle, CalendarX, Users, ChevronDown, X, ArrowRight, ArrowLeft, Search, Check, Pencil } from "lucide-react";
import { useT, fill } from "@/i18n/strings";
import { buildAlerts, visibleAlerts } from "@/lib/memberAlerts";
import { applyMemberChange, fixFamilyLink, fetchAlertContacts, fetchRecentCensus } from "@/lib/memberAlertsData";
import MemberEditModal from "@/components/directory/MemberEditModal";
import { memberToForm } from "@/lib/memberForm";

const ICONS = { class: GraduationCap, status: Star, incomplete: AlertCircle, family: Users, census: CalendarX };
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const cityOf = (c) => String(c || "").split(",")[0].trim();

const dismissKey = (userId) => `mcc_alerts_dismissed:${userId || "anon"}`;
function readDismissed(userId) {
  try { return JSON.parse(localStorage.getItem(dismissKey(userId)) || "{}") || {}; } catch { return {}; }
}

// Loads what the rules need besides app data (e-mail on file, recent census) and builds the alerts.
// `churchNames`: the churches whose attendance this person follows.
function useMemberAlerts({ members, families, churchNames, userId, promotionMonths }) {
  const [contacts, setContacts] = useState(null);
  const [censusRows, setCensusRows] = useState(null);
  const [dismissed, setDismissed] = useState(() => readDismissed(userId));
  const idsKey = (members || []).map((m) => m.id).sort().join(",");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const map = await fetchAlertContacts(idsKey ? idsKey.split(",") : []);
        if (!cancelled) setContacts(map);
      } catch { /* e-mail check is skipped */ }
    })();
    return () => { cancelled = true; };
  }, [idsKey]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await fetchRecentCensus();
        if (!cancelled) setCensusRows(rows);
      } catch { /* attendance alert is skipped */ }
    })();
    return () => { cancelled = true; };
  }, []);

  const alerts = useMemo(
    () => buildAlerts({ members, families, contacts, censusRows, churches: churchNames, promotionMonths }),
    [members, families, contacts, censusRows, churchNames, promotionMonths],
  );
  const dismiss = (alert) => {
    const next = { ...dismissed, [alert.id]: alert.count };
    setDismissed(next);
    try { localStorage.setItem(dismissKey(userId), JSON.stringify(next)); } catch { /* private mode */ }
  };
  return { alerts, visible: visibleAlerts(alerts, dismissed), dismiss };
}

// The "N avisos pendentes" panel. `onOpen(alertId)` opens an alert's page; `censusHref` is where attendance is sent.
export function AlertsBanner({ alerts, onDismiss, onOpen, censusHref }) {
  const ta = useT().memberAlerts;
  const [open, setOpen] = useState(true);
  if (!alerts.length) return null;
  const title = alerts.length === 1 ? ta.pendingOne : fill(ta.pending, { n: alerts.length });
  const text = {
    class: [ta.classTitle, ta.classDesc, ta.classCount, ta.classAction],
    status: [ta.statusTitle, ta.statusDesc, ta.statusCount, ta.statusAction],
    incomplete: [ta.incompleteTitle, ta.incompleteDesc, ta.incompleteCount, ta.incompleteAction],
    family: [ta.familyTitle, ta.familyDesc, ta.familyCount, ta.familyAction],
    census: [ta.censusTitle, ta.censusDesc, ta.censusCount, ta.censusAction],
  };
  return (
    <section className="member-alerts" aria-label={title}>
      <button type="button" className="member-alerts-head" aria-expanded={open} onClick={() => setOpen((v) => !v)} title={open ? ta.collapse : ta.expand}>
        <span className="member-alerts-dot" aria-hidden="true" />
        <span style={{ flex: 1, textAlign: "left" }}>{title}</span>
        <ChevronDown size={18} aria-hidden="true" style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 160ms ease-out" }} />
      </button>
      {open && alerts.map((a) => {
        const Icon = ICONS[a.id];
        const [ttl, desc, count, action] = text[a.id];
        const isCensus = a.id === "census";
        const countText = isCensus ? fill(count, { list: a.items.map(cityOf).join(", ") }) : fill(count, { n: a.count });
        return (
          <div key={a.id} className="member-alerts-row">
            <span className="member-alerts-icon" aria-hidden="true"><Icon size={18} /></span>
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{ttl}</div>
              <div style={{ fontSize: 13, color: "var(--muted)" }}>{desc}</div>
            </div>
            <span className={`badge ${isCensus ? "badge-red" : "badge-yellow"}`} style={{ fontSize: 12, padding: "4px 10px" }}>{countText}</span>
            {isCensus ? (
              <a className="btn btn-ghost btn-sm" href={censusHref}>{action} <ArrowRight size={14} aria-hidden="true" /></a>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpen(a.id)}>{action} <ArrowRight size={14} aria-hidden="true" /></button>
            )}
            <button type="button" className="btn btn-ghost btn-sm member-alerts-x" aria-label={`${ta.dismiss}: ${ttl}`} onClick={() => onDismiss(a)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </section>
  );
}

// Banner + the page of the alert opened. Writes go straight to members (GA leaders and the secretary may change
// these fields). `members` is the scoped list; `allMembers` is the full list for MemberEditModal.
export default function MemberAlertsPanel({
  members, allMembers, setMembers, families, setFamilies, gas, churches, defaultChurch, setRegs, notify, logAudit,
  user, churchNames, censusHref, promotionMonths, initialView = null, showEmpty = false,
}) {
  const ta = useT().memberAlerts;
  const { alerts, visible, dismiss } = useMemberAlerts({ members, families, churchNames, userId: user?.id, promotionMonths });
  const [view, setView] = useState(initialView);
  const [editingMember, setEditingMember] = useState(null);
  const [savingMember, setSavingMember] = useState(false);
  const [newFamilyName, setNewFamilyName] = useState("");
  const current = alerts.find((a) => a.id === view);

  const edit = (m) => { setEditingMember(memberToForm(m, families)); setNewFamilyName(""); };

  return (
    <>
      {!view && <AlertsBanner alerts={visible} onDismiss={dismiss} onOpen={setView} censusHref={censusHref} />}
      {!view && showEmpty && !visible.length && (
        <div className="card" style={{ padding: 20, color: "var(--muted)", fontSize: 14 }}>{ta.none}</div>
      )}
      {view && (
        <AlertPage
          id={view} alert={current} total={members.length} onBack={() => setView(null)} onEdit={edit}
          gas={gas} ta={ta}
          onApply={async (member, field, value, label) => {
            const err = await applyMemberChange({ member, field, value, setMembers, setRegs, logAudit });
            notify?.(err ? ta.applyError + err : fill(ta.applied, { name: member.name, value: label }));
          }}
          onFixLink={async (member, family) => {
            const err = await fixFamilyLink({ member, family, setMembers, setFamilies });
            notify?.(err ? ta.applyError + err : ta.fixed);
          }}
        />
      )}
      {editingMember && (
        <MemberEditModal
          editingMember={editingMember} setEditingMember={setEditingMember} savingMember={savingMember} setSavingMember={setSavingMember}
          newFamilyName={newFamilyName} setNewFamilyName={setNewFamilyName} families={families} setFamilies={setFamilies}
          members={allMembers || members} setMembers={setMembers} gas={gas} churches={churches} defaultChurch={defaultChurch}
          notify={notify} setRegs={setRegs} logAudit={logAudit}
        />
      )}
    </>
  );
}

function AlertPage({ id, alert, total, onBack, onEdit, onApply, onFixLink, gas, ta }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(null);
  const items = alert?.items || [];
  const title = { class: ta.classTitle, status: ta.statusTitle, incomplete: ta.incompleteTitle, family: ta.familyTitle }[id];
  const desc = { class: ta.classDesc, status: ta.statusDesc, incomplete: ta.incompleteDesc, family: ta.familyDesc }[id];
  const offLabel = { class: ta.classOff, status: ta.statusOff, incomplete: ta.incompleteOff, family: ta.familyOff }[id];
  const nq = norm(q);
  const shown = items.filter((it) => {
    if (!nq) return true;
    const names = it.member ? [it.member.name, it.member.category, it.current, it.suggested] : [it.family?.name, ...(it.members || []).map((m) => m.name)];
    return names.some((s) => norm(s).includes(nq));
  });
  const run = async (key, fn) => { setBusy(key); try { await fn(); } finally { setBusy(null); } };
  const gaName = (gid) => gas?.find((g) => g.id === gid)?.name || gid;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack} aria-label={ta.back}><ArrowLeft size={16} aria-hidden="true" /></button>
        <div>
          <h2 style={{ fontFamily: "'Lora',Georgia,serif", fontSize: 20, margin: 0 }}>{title}</h2>
          <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>{desc}</p>
        </div>
      </div>
      <div className="stat-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12, marginBottom: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{total}</div>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>{ta.totalMembers}</div>
        </div>
        <div className="card" style={{ padding: 16, background: "#fef9c3", borderColor: "#fde047", color: "#713f12" }}>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{items.length}</div>
          <div style={{ fontSize: 13 }}>{offLabel}</div>
        </div>
      </div>
      <div className="card" style={{ padding: 16 }}>
        <div style={{ position: "relative", maxWidth: 420, marginBottom: 8 }}>
          <Search size={16} aria-hidden="true" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={ta.search} aria-label={ta.search} style={{ paddingLeft: 32 }} />
        </div>
        <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 12px" }}>{fill(ta.found, { n: shown.length })}</p>
        {!shown.length && <p style={{ color: "var(--muted)", fontSize: 14 }}>{ta.none}</p>}

        {(id === "class" || id === "status") && (
          <div className="member-alerts-grid">
            {shown.map((it) => {
              const m = it.member;
              const label = (v) => (id === "class" ? v || "—" : ta.statusLabels[v] || "—");
              const reason = id === "class" ? classReason(it, ta) : statusReason(it, ta);
              const field = id === "class" ? "category" : "membershipStatus";
              return (
                <article key={m.id} className="member-alerts-card">
                  <header style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                    <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0, textTransform: "uppercase" }}>{m.name}</h3>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={fill(ta.applyTo, { name: m.name })} title={ta.apply}
                      disabled={busy === m.id} onClick={() => run(m.id, () => onApply(m, field, it.suggested, label(it.suggested)))}>
                      <Check size={16} aria-hidden="true" />
                    </button>
                  </header>
                  <dl className="member-alerts-facts">
                    <div><dt>{ta.age}</dt><dd>{it.age === null || it.age === undefined ? "—" : fill(ta.years, { n: it.age })}</dd></div>
                    <div><dt>{ta.marital}</dt><dd>{ta.maritalLabels[m.maritalStatus] || "—"}</dd></div>
                  </dl>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div className="member-alerts-cls"><small>{ta.current}</small>{label(it.current)}</div>
                    <ArrowRight size={16} aria-hidden="true" style={{ flex: "none", color: "var(--muted)" }} />
                    <div className="member-alerts-cls is-suggested"><small>{ta.suggested}</small>{label(it.suggested)}</div>
                  </div>
                  <p style={{ fontSize: 12, color: "var(--muted)", fontStyle: "italic", margin: 0 }}>{reason}</p>
                  <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => onEdit(m)}>
                    <Pencil size={14} aria-hidden="true" /> {ta.edit}
                  </button>
                </article>
              );
            })}
          </div>
        )}

        {id === "incomplete" && (
          <div style={{ overflowX: "auto" }}>
            <table className="table">
              <tbody>
                {shown.map(({ member: m, missing }) => (
                  <tr key={m.id}>
                    <td style={{ fontWeight: 600 }}>{m.name}<div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 400 }}>{m.category}</div></td>
                    <td>
                      <span style={{ fontSize: 12, color: "var(--muted)", marginRight: 6 }}>{ta.missing}:</span>
                      {missing.map((f) => <span key={f} className="badge badge-yellow" style={{ marginRight: 4 }}>{ta.field[f]}</span>)}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(m)}><Pencil size={14} aria-hidden="true" /> {ta.edit}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {id === "family" && (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {shown.map((it) => (
              <li key={it.kind + (it.member?.id || it.family.id)} className="member-alerts-row" style={{ border: "1px solid var(--border)", borderRadius: 10 }}>
                {it.kind === "one_sided" ? (
                  <>
                    <span style={{ flex: 1 }}>{fill(ta.oneSided, { name: it.member.name, family: it.family.name })}</span>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy === it.member.id}
                      onClick={() => run(it.member.id, () => onFixLink(it.member, it.family))}>{ta.fixLink}</button>
                  </>
                ) : (
                  <>
                    <span style={{ flex: 1 }}>
                      {fill(ta.splitGroups, { family: it.family.name, groups: it.gaIds.map(gaName).join(", ") })}
                      <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{it.members.map((m) => `${m.name} (${gaName(m.gaId) || "—"})`).join(" · ")}</span>
                    </span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(it.members[0])}><Pencil size={14} aria-hidden="true" /> {ta.edit}</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function classReason(it, ta) {
  const cls = it.suggested;
  if (it.rule === "age") return fill(ta.ruleAge, { promoAge: it.promoAge, month: ta.months[it.promoMonth - 1], year: it.promoYear, min: it.min, max: it.max, cls });
  if (it.rule === "married") return fill(ta.ruleMarried, { cls });
  if (it.rule === "single") return fill(ta.ruleSingle, { age: it.age, cls });
  return fill(ta.ruleYouth, { age: it.age, cls });
}

function statusReason(it, ta) {
  if (it.reason === "baptism") return fill(ta.reasonBaptism, { age: it.age });
  if (it.reason === "has_role") return ta.reasonRole;
  return ta.reasonCia;
}
