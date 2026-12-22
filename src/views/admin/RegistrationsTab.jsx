import { useState, useEffect, useMemo } from "react";
import { useActiveIntoView } from "@/hooks/useActiveIntoView";
import { useT } from "@/i18n/strings";

import { ROLE_BADGE, fmt, deadlineStatus, addDays } from "@/constants";
import { getRegistrationRestriction } from "@/lib/registrationAccess";
import { sb } from "@/lib/supabase";
import StatusBadge from "@/components/StatusBadge";
import RegModal from "@/components/RegModal";
import DetailModal from "@/components/DetailModal";
import BadgePrint from "@/components/BadgePrint";
import Modal from "@/components/Modal";
import { resendConfirmation } from "@/lib/resendConfirmation";
import { matchesRegNumber } from "@/lib/regNumber";
import { useSortable } from "@/hooks/useSortable";
import { eventRequiresContact, needsOwnContact, hasFullContact } from "@/lib/contact";
import { fetchContactStatus, staffGetContacts } from "@/lib/contactApi";
import { contactExportRows, CONTACT_EXPORT_HEADERS, toCsv } from "@/lib/contactExport";
import { badgeCsvRegs, badgeCsvRows, badgeCsvText, badgeCsvFilename, downloadBadgeCsv, splitBadgeRegsByTables, defaultBadgeTables, assignToTable, assignAllToTable, badgeGroupOptions, badgeTableSlugs, loadBadgeTables, saveBadgeTables } from "@/lib/badgeCsv";
import { groupRegs, makeFamilyOf } from "@/lib/regGroups";
import { regChurchOptions, regChurchFilterOptions, filterRegsByChurches, churchFilterSummary } from "@/lib/regChurchFilter";
import ChurchMultiFilter from "@/components/ChurchMultiFilter";
import ContactChangeRequests from "@/components/ContactChangeRequests";
import RegActions from "@/components/RegActions";
import ExemptConfirm from "@/components/ExemptConfirm";
import InfoCard from "@/components/InfoCard";
import ViewToggle from "@/components/ViewToggle";
import { useViewMode } from "@/hooks/useViewMode";
import { Ban, Clock, Contact, IdCard, Lock, Plus, RefreshCw, Search, Tag, Ticket, Trash2, X } from "lucide-react";

const norm = (s) => (s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const statusSortOf = (r) => r.cancelled ? "cancelado" : r.waitlisted ? "lista de espera" : r.excedente ? "excedente" : r.exempt ? "isento" : r.paid ? "pago" : "pendente";

export default function RegistrationsTab(props) {
  const {
    regs,
    setRegs,
    members,
    setMembers,
    families,
    gas,
    dbTeams,
    dbCategories,
    dbFunctions,
    addReg,
    updateReg,
    reactivateReg,
    submitApproval,
    replaceReg,
    promoteFromWaitlist,
    sendToWaitlist,
    updatePresence,
    event,
    user,
    isFull,
    notify,
    lang,
    initialFilter,
  } = props;
  const liveChurchOf = (r) => (members || []).find((m) => m.id === r.memberId)?.church || r.church || "—";
  const [confirmDelete, setConfirmDelete] = useState(null); // single reg
  const [confirmExempt, setConfirmExempt] = useState(null);
  const [confirmBulkCancel, setConfirmBulkCancel] = useState(false);
  const [bulkSel, setBulkSel] = useState([]);
  const [replaceTarget, setReplaceTarget] = useState(null);
  const [replaceSearch, setReplaceSearch] = useState("");
  const [replaceCandidate, setReplaceCandidate] = useState(null);
  const [badgeReg, setBadgeReg] = useState(null);
  const [resendingId, setResendingId] = useState(null);
  const [viewMode, setViewMode] = useViewMode("admin_regs");
  // Agrupar por: none | family | church | category (category is the class: 0-3 … Adulto).
  const [groupBy, setGroupBy] = useState("none");
  const familyOf = useMemo(() => makeFamilyOf(members, families), [members, families]);

  const handleResend = async (reg) => {
    setResendingId(reg.id);
    const result = await resendConfirmation(reg.id);
    setResendingId(null);
    if (result.ok) notify(t.resendSuccess);
    else if (result.reason === "no_email") notify(t.resendNoEmail);
    else notify(t.resendError);
  };
  const toggleBulk = (id) => setBulkSel((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  const t = useT();

  // Church filter: the churches switched off ([] = all). Narrows the list, the chip counts and both
  // CSV exports; search and the status chips still apply on top of it in the list only.
  const [hiddenChurches, setHiddenChurches] = useState([]);
  const pickChurches = (h) => { setHiddenChurches(h); setBulkSel([]); };
  const churchRegs = () => filterRegsByChurches(regs, churchHidden, liveChurchOf);
  // Crachás CSV: a dialog sets up the distribution tables and their churches; one CSV per table.
  const [badgeDialog, setBadgeDialog] = useState(null); // { churches, groups, tables: [{ name, churches, groups }] }
  const setBadgeTables = (fn) => setBadgeDialog((d) => ({ ...d, tables: fn(d.tables) }));
  const openBadgeDialog = () => {
    const active = badgeCsvRegs(churchRegs(), event?.id);
    const churches = regChurchOptions(active, liveChurchOf);
    setBadgeDialog({ churches, groups: badgeGroupOptions(active), tables: loadBadgeTables() || defaultBadgeTables(churches, [t.badgeTableStreet, t.badgeTableParking]) });
  };
  const exportBadgeCSV = () => {
    const { tables: setup } = badgeDialog;
    saveBadgeTables(setup); // churches that are not in this event keep their table
    const { tables, unassigned } = splitBadgeRegsByTables(badgeCsvRegs(churchRegs(), event?.id), setup, liveChurchOf);
    const slugs = badgeTableSlugs(setup);
    const files = tables.map((tb, i) => ({ part: slugs[i], regs: tb.regs })).filter((f) => f.regs.length);
    if (unassigned.length) files.push({ part: t.badgeTableNone, regs: unassigned });
    files.forEach((f, i) => {
      const save = () => downloadBadgeCsv(badgeCsvFilename(event, [churchPart, f.part].filter(Boolean).join(" ")), badgeCsvText(badgeCsvRows(f.regs, event, members)));
      // A short gap so the browser does not drop the next download.
      if (i === 0) save(); else setTimeout(save, 400 * i);
    });
    const empty = tables.map((tb, i) => (tb.regs.length ? null : setup[i].name || slugs[i])).filter(Boolean);
    const msg = [!files.length ? t.badgeTablesNone : t.badgeTablesDone.replace("{n}", files.length)];
    if (files.length && empty.length) msg.push(t.badgeTablesSkipped.replace("{tables}", empty.join(", ")));
    if (unassigned.length) msg.push(t.badgeTablesUnassignedDone.replace("{n}", unassigned.length));
    notify && notify(msg.join(" "));
    setBadgeDialog(null);
  };
  const [exportingContacts, setExportingContacts] = useState(false);
  const exportContactsCSV = async () => {
    setExportingContacts(true);
    const scoped = churchRegs();
    const ids = [...new Set(scoped.filter((r) => r.eventId === event?.id && !r.cancelled).map((r) => r.memberId).filter(Boolean))];
    const contacts = {};
    for (let i = 0; i < ids.length; i += 1000) Object.assign(contacts, await staffGetContacts(ids.slice(i, i + 1000)));
    setExportingContacts(false);
    if (ids.length && !Object.keys(contacts).length) { notify(t.contactsCsvEmpty); return; }
    const csv = toCsv(CONTACT_EXPORT_HEADERS, contactExportRows(scoped, event?.id, contacts, liveChurchOf));
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url; a.download = `contatos-${[event?.name || "evento", churchPart].filter(Boolean).join("-").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "")}.csv`; a.click();
    URL.revokeObjectURL(url);
  };
  const restriction = getRegistrationRestriction(event, isFull);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(initialFilter || "all");
  const filterTabsRef = useActiveIntoView(filter);
  const [showReg, setShowReg] = useState(false);
  const [detail, setDetail] = useState(null);
  const all = regs.filter((r) => r.eventId === event?.id);
  const active = all.filter((r) => !r.cancelled && !r.waitlisted);
  const churchOptions = regChurchFilterOptions(all, liveChurchOf);
  // A church that left the list (its last registration deleted) drops out of the switched-off list.
  const churchHidden = hiddenChurches.filter((c) => churchOptions.includes(c));
  const churchNote = churchHidden.length ? churchFilterSummary(t, churchOptions, churchHidden) : "";
  // Filename part: the church when only one is left, otherwise nothing extra.
  const churchPart = churchOptions.length - churchHidden.length === 1 && churchHidden.length ? churchNote : "";
  const inChurch = filterRegsByChurches(all, churchHidden, liveChurchOf);
  const isOverdue = (r) => !r.cancelled && !r.waitlisted && deadlineStatus(r, event, all)?.overdue;
  // Events that require phone + e-mail: which young people / adults still have none on file.
  const requireContact = eventRequiresContact(event);
  const contactIdsKey = requireContact
    ? [...new Set(all.filter((r) => !r.cancelled && needsOwnContact(r)).map((r) => r.memberId))].sort().join(",")
    : "";
  const [contactStatus, setContactStatus] = useState({});
  useEffect(() => {
    if (!contactIdsKey) return;
    let alive = true;
    fetchContactStatus(contactIdsKey.split(",")).then((map) => { if (alive) setContactStatus(map); });
    return () => { alive = false; };
  }, [contactIdsKey, detail]);
  const missingContact = (r) => requireContact && !r.cancelled && needsOwnContact(r) && !hasFullContact(contactStatus[r.memberId]);
  const missingContactCount = requireContact ? inChurch.filter(missingContact).length : 0;

  // Chronological position among active registrations (used for over-capacity tracking)
  const ORIG_CAPACITY = 200;
  const activeByTime = [...active].sort((a, b) =>
    new Date(a.registeredAtTs || a.registeredAt || 0) - new Date(b.registeredAtTs || b.registeredAt || 0)
  );
  const positionOf = Object.fromEntries(activeByTime.map((r, i) => [r.id, i + 1]));
  const reg200 = activeByTime[ORIG_CAPACITY - 1] ?? null;
  const overOriginal = activeByTime.slice(ORIG_CAPACITY);
  const preFiltered = inChurch.filter((r) => {
    const q = norm(search);
    const ms =
      norm(r.memberName).includes(q) ||
      norm(r.regNumber).includes(q) ||
      matchesRegNumber(r.regNumber, search) ||
      norm(r.role).includes(q) ||
      norm(r.category).includes(q) ||
      norm(liveChurchOf(r)).includes(q) ||
      norm(r.team).includes(q) ||
      norm(familyOf(r)?.name).includes(q) ||
      norm(statusSortOf(r)).includes(q);
    const mf =
      filter === "all" ||
      (filter === "paid" && r.paid) ||
      (filter === "pending" && !r.paid && !r.exempt && !r.cancelled && !r.waitlisted) ||
      (filter === "exempt" && r.exempt) ||
      (filter === "waitlist" && r.waitlisted && !r.cancelled) ||
      (filter === "excedente" && r.excedente) ||
      (filter === "cancelled" && r.cancelled) ||
      (filter === "overdue" && isOverdue(r)) ||
      (filter === "nocontact" && missingContact(r));
    return ms && mf;
  }).map((r) => ({ ...r, statusSort: statusSortOf(r), familyName: familyOf(r)?.name || "" }));
  const { sorted: filtered, Th } = useSortable(preFiltered, "memberName");
  // Grouped view: same rows, same order inside each group; null when "Nenhum".
  const groups = groupRegs(filtered, groupBy, { familyOf, churchOf: liveChurchOf });
  const groupLabel = (g) => {
    if (g.key === null) return groupBy === "family" ? t.regGroupNoFamily : groupBy === "church" ? t.regGroupNoChurch : t.regGroupNoCategory;
    return g.label || t.regGroupFamilyUnnamed;
  };
  const toggleGroupSel = (g, on) => {
    const ids = g.regs.map((r) => r.id);
    setBulkSel((p) => (on ? [...new Set([...p, ...ids])] : p.filter((id) => !ids.includes(id))));
  };
  const groupSummary = (g) => (
    <span className="reg-group-counts">
      <span>{t.regGroupCount.replace("{n}", g.counts.total)}</span>
      {g.counts.paid > 0 && <span className="badge badge-ok has-dot">{t.regGroupPaid.replace("{n}", g.counts.paid)}</span>}
      {g.counts.pending > 0 && <span className="badge badge-warn has-dot">{t.regGroupPending.replace("{n}", g.counts.pending)}</span>}
    </span>
  );
  const groupCheck = (g) => {
    const allOn = g.regs.length > 0 && g.regs.every((r) => bulkSel.includes(r.id));
    const someOn = !allOn && g.regs.some((r) => bulkSel.includes(r.id));
    return (
      <input type="checkbox" checked={allOn} aria-label={t.regGroupSelect.replace("{name}", groupLabel(g))}
        ref={(el) => { if (el) el.indeterminate = someOn; }}
        onChange={(e) => toggleGroupSel(g, e.target.checked)} />
    );
  };
  // Same actions for the table rows and the cards.
  // Extends each registration's payment deadline by the event's extension days (default 5), with a timeline note.
  const pendingPayment = (r) => r && !r.paid && !r.exempt && !r.cancelled && !r.waitlisted;
  const extendDeadlines = (list) => {
    const days = event?.paymentExtensionDays ?? event?.payment_extension_days ?? 5;
    const date = addDays(new Date().toISOString().slice(0, 10), days);
    list.forEach((r) => updateReg(r.id, { deadlineExtendedTo: date }, { status: "Prazo Estendido", note: "Prazo estendido até " + date }, { silent: true }));
    return date;
  };
  const bulkExtendable = bulkSel.map((id) => all.find((x) => x.id === id)).filter(pendingPayment);

  const actionProps = {
    onPaid: (r) => updateReg(r.id, { paid: true }),
    onPresence: updatePresence ? (id, value) => updatePresence(id, value, "manual") : undefined,
    onPromote: promoteFromWaitlist,
    onEdit: setDetail,
    onPrintBadge: setBadgeReg,
    onToWaitlist: sendToWaitlist,
    onReplace: (r) => { setReplaceTarget(r); setReplaceSearch(""); setReplaceCandidate(null); },
    onExtend: (r) => {
      const date = extendDeadlines([r]);
      notify && notify(t.extendDone.replace("{name}", r.memberName || "").replace("{date}", date.split("-").reverse().join("/")));
    },
    onExempt: setConfirmExempt,
    onResend: handleResend,
    onDelete: setConfirmDelete,
  };

  // One table row / one card; the plain list and the grouped list share them.
  const COLS = 13;
  const renderRow = (r) => (
    <tr key={r.id} style={{ opacity: r.cancelled ? 0.5 : 1, background: bulkSel.includes(r.id) ? "var(--sidebar-active-bg)" : "" }}>
      <td><input type="checkbox" checked={bulkSel.includes(r.id)} onChange={() => toggleBulk(r.id)} /></td>
      <td className="col-tab" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
        {positionOf[r.id] != null && (
          <span style={{
            fontFamily: "monospace", fontSize: 11, fontWeight: 700,
            color: positionOf[r.id] > ORIG_CAPACITY ? "#9d174d" : "var(--muted)",
            background: positionOf[r.id] > ORIG_CAPACITY ? "#fce7f3" : "transparent",
            padding: positionOf[r.id] > ORIG_CAPACITY ? "1px 5px" : undefined,
            borderRadius: positionOf[r.id] > ORIG_CAPACITY ? 4 : undefined,
          }}>
            {positionOf[r.id]}
          </span>
        )}
      </td>
      <td>
        <StatusBadge r={r} event={event} allRegs={all} />
      </td>
      <td>
        <div style={{ fontWeight: 600 }}>{r.memberName}</div>
        {r.badgeName && r.badgeName !== r.memberName && (
          <div style={{ fontSize: 11, color: "#6b7280" }}><Tag size={14} aria-hidden="true" /> {r.badgeName}</div>
        )}
      </td>
      <td className="col-tab" style={{ fontSize: 12 }}>
        {r.familyName || <span style={{ color: "var(--muted)" }}>—</span>}
      </td>
      <td className="col-opt">
        {r.role ? (
          <span className={`badge ${ROLE_BADGE[r.role] || "tag"}`}>{r.role}</span>
        ) : (
          <span style={{ color: "#9ca3af", fontSize: 12 }}>—</span>
        )}
      </td>
      <td className="col-tab">
        <span className="tag">{r.category}</span>
      </td>
      <td style={{ fontSize: 12, color: "#6b7280" }}>{liveChurchOf(r)}</td>
      <td className="col-low" style={{ fontSize: 12 }}>{r.team}</td>
      <td className="col-low" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
        {r.exempt ? <span style={{ color: "#6b7280" }}>{t.exempt}</span> : fmt(r.fee)}
      </td>
      <td className="col-low" style={{ fontSize: 12, color: "#6b7280", whiteSpace: "nowrap" }}>
        {r.registeredAtTs
          ? new Date(r.registeredAtTs).toLocaleString("pt-BR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
          : r.registeredAt || "—"}
      </td>
      <td
        className="col-low"
        style={{
          fontFamily: "monospace",
          fontSize: 11,
          fontWeight: 600,
          color: "#1a3a6b",
          whiteSpace: "nowrap",
        }}
      >
        {r.regNumber}
      </td>
      <td className="sticky-actions">
        <RegActions reg={r} {...actionProps} resending={resendingId === r.id} />
      </td>
    </tr>
  );
  const renderCard = (r) => (
    <InfoCard
      key={r.id}
      title={<>{r.memberName}{r.badgeName && r.badgeName !== r.memberName && <span style={{ fontWeight: 400, fontSize: 12, color: "var(--text-secondary)" }}> · <Tag size={12} aria-hidden="true" /> {r.badgeName}</span>}</>}
      code={<>{r.regNumber}{positionOf[r.id] != null && <span> · #{positionOf[r.id]}</span>}</>}
      aside={<StatusBadge r={r} event={event} allRegs={all} />}
      meta={<>
        <span>{liveChurchOf(r)}</span>
        {r.familyName && <span>{t.regFamilyH} {r.familyName}</span>}
        {r.team && <span>{r.team}</span>}
        <span style={{ fontWeight: 600, color: "var(--text)" }}>{r.exempt ? t.exempt : fmt(r.fee)}</span>
        {r.registeredAtTs && <span>{new Date(r.registeredAtTs).toLocaleString("pt-BR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>}
      </>}
      badges={<>
        <span className="tag">{r.category}</span>
        {r.role && <span className={`badge ${ROLE_BADGE[r.role] || "tag"}`}>{r.role}</span>}
      </>}
      actions={<RegActions reg={r} {...actionProps} resending={resendingId === r.id} />}
      dimmed={r.cancelled}
      selected={bulkSel.includes(r.id)}
      onSelect={() => toggleBulk(r.id)}
      selectLabel={r.memberName}
    />
  );

  return (
    <div>
      <div className="page-head">
        <h2 style={{ fontFamily: "'Lora',Georgia,serif", fontSize: 22 }}>{t.registrations}</h2>
        <div className="page-actions">
          {bulkSel.length > 0 && (
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => {
                const eligible = bulkSel.filter((id) => { const r = all.find((x) => x.id === id); return r && !r.cancelled && !r.waitlisted; });
                if (eligible.length === 0) return;
                sendToWaitlist(eligible);
                setBulkSel([]);
              }}>
                <Ticket size={14} aria-hidden="true" /> Lista de espera ({bulkSel.length})
              </button>
              {bulkExtendable.length > 0 && (
                <button className="btn btn-ghost btn-sm" onClick={() => {
                  const date = extendDeadlines(bulkExtendable);
                  notify && notify(t.extendBulkDone.replace("{n}", bulkExtendable.length).replace("{date}", date.split("-").reverse().join("/")));
                  setBulkSel([]);
                }}>
                  <Clock size={14} aria-hidden="true" /> {t.actExtend} ({bulkExtendable.length})
                </button>
              )}
              <button className="btn btn-warn btn-sm" onClick={() => setConfirmBulkCancel(true)}>
                <Ban size={14} aria-hidden="true" /> Cancelar {bulkSel.length} selecionado(s)
              </button>
              <button className="btn btn-danger btn-sm" onClick={() => setConfirmDelete({ bulk: true, ids: bulkSel })}>
                <Trash2 size={14} aria-hidden="true" /> Excluir {bulkSel.length} selecionado(s)
              </button>
            </>
          )}
          <button className="btn btn-ghost btn-sm" onClick={openBadgeDialog} title={churchNote ? `${t.badgeCsvTitle} — ${t.regChurchExportNote.replace("{church}", churchNote)}` : t.badgeCsvTitle}><IdCard size={14} aria-hidden="true" /> {t.badgeCsv}</button>
          <button className="btn btn-ghost btn-sm" onClick={exportContactsCSV} disabled={exportingContacts} title={churchNote ? `${t.contactsCsvTitle} — ${t.regChurchExportNote.replace("{church}", churchNote)}` : t.contactsCsvTitle}><Contact size={14} aria-hidden="true" /> {exportingContacts ? "…" : t.contactsCsv}</button>
          {event?.registrations_locked && (
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--neutral-fg)", padding: "6px 10px", background: "var(--neutral-bg)", border: "1px solid var(--border)", borderRadius: 6 }}><Lock size={14} aria-hidden="true" /> Encerrado</span>
          )}
          <button className="btn btn-primary" onClick={() => setShowReg(true)}>{t.addNew}</button>
        </div>
      </div>
      <ContactChangeRequests memberIds={all.filter((r) => !r.cancelled).map((r) => r.memberId)} notify={notify} />
      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <div className="sb" style={{ flex: 1, minWidth: 160 }}>
          <span className="si-icon"><Search size={16} aria-hidden="true" /></span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t.searchMember}...`}
          />
        </div>
        {churchOptions.length > 1 && <ChurchMultiFilter options={churchOptions} hidden={churchHidden} onChange={pickChurches} />}
        <div ref={filterTabsRef} className="tab-bar">
          {[
            [t.allTab, "all"],
            [t.paidTab, "paid"],
            [t.pendingTab, "pending"],
            [t.exemptTab, "exempt"],
            [t.waitlistTab, "waitlist"],
            [t.excenteTab, "excedente"],
            [t.overdueTab, "overdue"],
            [t.cancelledTab, "cancelled"],
            ...(requireContact ? [[`${t.noContactTab} (${missingContactCount})`, "nocontact"]] : []),
          ].map(([l, k]) => (
            <button
              key={k}
              className={`tab ${filter === k ? "active" : ""}`}
              onClick={() => setFilter(k)}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="reg-group-pick">
          <span id="reg-group-label" className="reg-group-pick-label">{t.regGroupLabel}</span>
          <div className="pt" role="radiogroup" aria-labelledby="reg-group-label">
            {[["none", t.regGroupNone], ["family", t.regGroupFamily], ["church", t.regGroupChurch], ["category", t.regGroupCategory]].map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={groupBy === k} className={`pt-btn${groupBy === k ? " active" : ""}`} onClick={() => setGroupBy(k)}>{l}</button>
            ))}
          </div>
        </div>
        <ViewToggle mode={viewMode} onChange={setViewMode} />
      </div>
      {/* Capacity history strip */}
      {active.length > 0 && (
        <div style={{ display: "flex", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
          {reg200 && (
            <div style={{ fontSize: 12, padding: "6px 12px", borderRadius: 8, background: "#fef3c7", border: "1px solid #f59e0b", color: "#92400e" }}>
              <strong>#{ORIG_CAPACITY}</strong>: {reg200.memberName}
              {reg200.registeredAtTs && (
                <span style={{ marginLeft: 6, opacity: .8 }}>
                  — {new Date(reg200.registeredAtTs).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                </span>
              )}
            </div>
          )}
          {overOriginal.length > 0 && (
            <div style={{ fontSize: 12, padding: "6px 12px", borderRadius: 8, background: "#fce7f3", border: "1px solid #ec4899", color: "#9d174d" }}>
              <strong>{overOriginal.length}</strong> além dos {ORIG_CAPACITY} originais
            </div>
          )}
          {event?.registrations_locked && (
            <div style={{ fontSize: 12, padding: "6px 12px", borderRadius: 8, background: "#f1f5f9", border: "1px solid var(--border)", color: "var(--muted)" }}>
              Encerrado com <strong>{active.length}</strong> inscrição(ões) ativa(s)
            </div>
          )}
        </div>
      )}
      {viewMode === "cards" ? (
        groups ? (
          <div>
            {filtered.length === 0 && <p style={{ color: "var(--muted)", padding: 20 }}>{t.noRecords}</p>}
            {groups.map((g) => (
              <section key={String(g.key)} className="reg-group" aria-label={groupLabel(g)}>
                <div className="reg-group-head">
                  <label className="reg-group-check">{groupCheck(g)}</label>
                  <h3>{groupLabel(g)}</h3>
                  {groupSummary(g)}
                </div>
                <div className="info-cards">{g.regs.map(renderCard)}</div>
              </section>
            ))}
          </div>
        ) : (
        <div className="info-cards">
          {filtered.length === 0 && <p style={{ color: "var(--muted)", padding: 20 }}>{t.noRecords}</p>}
          {filtered.map(renderCard)}
        </div>
        )
      ) : (
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input type="checkbox"
                    checked={filtered.length > 0 && filtered.every((r) => bulkSel.includes(r.id))}
                    onChange={(e) => setBulkSel(e.target.checked ? filtered.map((r) => r.id) : [])} />
                </th>
                <th className="col-tab" style={{ width: 36, textAlign: "right", color: "var(--muted)", fontSize: 11 }}>#</th>
                <Th k="statusSort">{t.statusH}</Th>
                <Th k="memberName" className="col-name">{t.memberName}</Th>
                <Th k="familyName" className="col-tab">{t.regFamilyH}</Th>
                <Th k="role" className="col-opt">{t.cargo}</Th>
                <Th k="category" className="col-tab">{t.cat}</Th>
                <Th k="church">{t.churchH}</Th>
                <Th k="team" className="col-low">{t.teamH}</Th>
                <Th k="fee" className="col-low">{t.feeH}</Th>
                <Th k="registeredAtTs" className="col-low">{t.regDate}</Th>
                <th className="col-low">{t.regNum}</th>
                <th className="sticky-actions">{t.actions}</th>
              </tr>
            </thead>
            {groups ? groups.map((g) => (
              <tbody key={String(g.key)}>
                <tr className="reg-group-row">
                  <td>{groupCheck(g)}</td>
                  <th scope="colgroup" colSpan={COLS - 1}>
                    <span className="reg-group-name">{groupLabel(g)}</span>
                    {groupSummary(g)}
                  </th>
                </tr>
                {g.regs.map(renderRow)}
              </tbody>
            )) : (
            <tbody>
              {filtered.map(renderRow)}
            </tbody>
            )}
          </table>
        </div>
      </div>
      )}
      {showReg && (
        <RegModal
          event={event}
          members={members}
          setMembers={setMembers}
          families={families}
          gas={gas}
          dbTeams={dbTeams}
          dbCategories={dbCategories}
          dbFunctions={dbFunctions}
          isFull={isFull}
          existingRegs={active}
          prefill={null}
          lang={lang}
          isAdmin={true}
          adminRestriction={null}
          onClose={() => setShowReg(false)}
          onSave={(d) => {
            addReg(d);
            setShowReg(false);
          }}
          onRequestOverride={(d) => {
            submitApproval({ ...d, requestedBy: user?.name, requestedById: user?.id });
            setShowReg(false);
          }}
        />
      )}
      {detail && (
        <DetailModal
          reg={detail}
          event={event}
          dbTeams={dbTeams}
          regs={regs}
          members={members}
          gas={gas}
          canEditPayment={true}
          canDirectGrant={true}
          allEventRegs={all}
          onReactivate={(customDate) => reactivateReg(detail.id, { customDate })}
          onExtend={(customDate) => {
            const extensionDays = event?.paymentExtensionDays ?? event?.payment_extension_days ?? 5;
            const newDeadline = customDate || addDays(new Date().toISOString().slice(0, 10), extensionDays);
            updateReg(detail.id, { deadlineExtendedTo: newDeadline }, { status: "Prazo Estendido", note: "Prazo estendido até " + newDeadline });
          }}
          onClose={() => setDetail(null)}
          onUpdate={(u) => {
            // A plain checkbox-uncheck on "Cancelado" would otherwise bypass the
            // capacity check, duplicate-active-reg guard, and fresh-deadline
            // assignment reactivateReg does — route that specific transition there.
            if (detail.cancelled && u.cancelled === false) {
              const rest = { ...u };
              delete rest.cancelled;
              reactivateReg(detail.id, {});
              if (Object.keys(rest).length) updateReg(detail.id, rest);
            } else {
              updateReg(detail.id, u);
            }
            setDetail(null);
          }}
        />
      )}
      {replaceTarget && (() => {
        const takenIds = new Set(all.filter((r) => !r.cancelled).map((r) => r.memberId));
        const filtered = replaceSearch.length >= 2
          ? (members || []).filter((m) => !takenIds.has(m.id) && norm(m.name).includes(norm(replaceSearch))).slice(0, 10)
          : [];
        return (
          <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setReplaceTarget(null)}>
            <div className="modal" style={{ maxWidth: 420 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <h3 style={{ fontFamily: "'Lora',Georgia,serif", fontSize: 18 }}><RefreshCw size={14} aria-hidden="true" /> Substituir Inscrito</h3>
                <button className="btn btn-ghost btn-sm" onClick={() => setReplaceTarget(null)} aria-label={t.close}><X size={14} aria-hidden="true" /></button>
              </div>
              <div style={{ background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 13 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{replaceTarget.memberName}</div>
                <div style={{ color: "var(--muted)", fontFamily: "monospace", fontSize: 11 }}>{replaceTarget.regNumber}</div>
                <div style={{ color: "var(--muted)", marginTop: 4 }}>
                  {replaceTarget.fee ? `R$${replaceTarget.fee}` : "—"} · {replaceTarget.paid ? "Pago" : "Não pago"}{replaceTarget.exempt ? " · Isento" : ""}
                </div>
              </div>
              {!replaceCandidate ? (
                <>
                  <label style={{ fontWeight: 600, fontSize: 13, display: "block", marginBottom: 6 }}>Registrar em seu lugar:</label>
                  <input
                    value={replaceSearch}
                    onChange={(e) => setReplaceSearch(e.target.value)}
                    placeholder="Buscar participante..."
                    autoFocus
                    style={{ marginBottom: 4 }}
                  />
                  {filtered.length > 0 && (
                    <div style={{ border: "1px solid var(--border)", borderRadius: 8, maxHeight: 220, overflowY: "auto", background: "var(--bg)", marginBottom: 8 }}>
                      {filtered.map((m) => (
                        <div
                          key={m.id}
                          onClick={() => setReplaceCandidate(m)}
                          style={{ padding: "9px 14px", cursor: "pointer", fontSize: 13, borderBottom: "1px solid var(--border)" }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bg2)"; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = ""; }}
                        >
                          <span style={{ fontWeight: 500 }}>{m.name}</span>
                          {m.church && <span style={{ marginLeft: 8, fontSize: 11, color: "var(--muted)" }}>{m.church}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                  {replaceSearch.length >= 2 && filtered.length === 0 && (
                    <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>Nenhum participante elegível encontrado</div>
                  )}
                  <button className="btn btn-ghost btn-sm" onClick={() => setReplaceTarget(null)}>{t.cancel}</button>
                </>
              ) : (
                <>
                  <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 13 }}>
                    <div style={{ fontWeight: 700, fontSize: 15, color: "#166534" }}>{replaceCandidate.name}</div>
                    {replaceCandidate.church && <div style={{ color: "var(--muted)" }}>{replaceCandidate.church}</div>}
                    <div style={{ color: "var(--muted)", marginTop: 4 }}>
                      Recebe: {replaceTarget.fee ? `R$${replaceTarget.fee}` : "—"} · {replaceTarget.paid ? "Pago" : "Não pago"}{replaceTarget.exempt ? " · Isento" : ""}
                    </div>
                  </div>
                  <div className="fr">
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        const newReg = replaceReg({
                          oldRegId: replaceTarget.id,
                          newMemberId: replaceCandidate.id,
                          newMemberName: replaceCandidate.name,
                          newBadgeName: replaceCandidate.badgeName || replaceCandidate.name,
                          newChurch: replaceCandidate.church || replaceTarget.church,
                          newCategory: replaceCandidate.category || replaceTarget.category,
                        });
                        setReplaceTarget(null);
                        if (newReg) setBadgeReg(newReg);
                      }}
                    >
                      Confirmar Substituição
                    </button>
                    <button className="btn btn-ghost" onClick={() => setReplaceCandidate(null)}>Voltar</button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}
      {badgeDialog && (() => {
        const { tables, unassigned } = splitBadgeRegsByTables(badgeCsvRegs(churchRegs(), event?.id), badgeDialog.tables, liveChurchOf);
        const tableOf = (field, v) => badgeDialog.tables.findIndex((tb) => (tb[field] || []).includes(v));
        const tableName = (i) => badgeDialog.tables[i].name || `${t.badgeTableDefault} ${i + 1}`;
        const groupLabel = (g) => (g.startsWith("role:") ? `${g.slice(5)} · ${t.badgeGroupRole}` : `${g.slice(5)} · ${t.badgeGroupTeam}`);
        const checkRow = (i, field, value, label) => {
          const on = tableOf(field, value);
          return (
            <label key={value} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, fontSize: 14, cursor: "pointer", margin: 0 }}>
              <input type="checkbox" checked={on === i} onChange={() => setBadgeTables((ts) => assignToTable(ts, field, value, on === i ? null : i))} style={{ width: 18, height: 18 }} />
              <span>{label}</span>
              {on !== -1 && on !== i && <span style={{ fontSize: 12, color: "var(--muted)" }}>· {tableName(on)}</span>}
            </label>
          );
        };
        // "Todas" for a table's churches: on takes every church (from other tables too), off clears this table.
        const allChurchesRow = (i) => {
          const list = badgeDialog.churches;
          const mine = list.filter((c) => tableOf("churches", c) === i).length;
          const elsewhere = list.some((c) => { const o = tableOf("churches", c); return o !== -1 && o !== i; });
          return (
            <label style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, fontSize: 14, fontWeight: 600, cursor: "pointer", margin: 0, borderBottom: "1px solid var(--border)" }}>
              <input type="checkbox" checked={mine === list.length}
                ref={(el) => { if (el) el.indeterminate = mine > 0 && mine < list.length; }}
                onChange={() => setBadgeTables((ts) => assignAllToTable(ts, "churches", list, i, mine !== list.length))}
                style={{ width: 18, height: 18 }} />
              <span>{t.badgeTableAllChurches}</span>
              {elsewhere && mine !== list.length && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)" }}>· {t.badgeTableAllMoves}</span>}
            </label>
          );
        };
        const subhead = { fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: ".04em", margin: "8px 0 0" };
        const total = tables.reduce((n, tb) => n + tb.regs.length, 0) + unassigned.length;
        return (
          <Modal onClose={() => setBadgeDialog(null)} maxWidth={480}>
            <h3 style={{ fontFamily: "'Lora',Georgia,serif", fontSize: 18, marginBottom: 4 }}>{t.badgeTablesTitle}</h3>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}>{t.badgeTablesHelp}</p>
            {badgeDialog.tables.map((tb, i) => (
              <fieldset key={i} className="card" style={{ padding: 12, margin: "0 0 10px" }}>
                <legend className="sr-only">{tb.name || `${t.badgeTableDefault} ${i + 1}`}</legend>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                  <input
                    aria-label={t.badgeTableName}
                    value={tb.name}
                    placeholder={`${t.badgeTableDefault} ${i + 1}`}
                    onChange={(e) => setBadgeTables((ts) => ts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                    style={{ flex: 1, fontWeight: 600 }}
                  />
                  <span style={{ fontSize: 13, color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{t.badgeTablePeople.replace("{n}", tables[i].regs.length)}</span>
                  {badgeDialog.tables.length > 1 && (
                    <button type="button" className="btn btn-tertiary btn-sm" aria-label={t.badgeTableRemove.replace("{name}", tb.name || `${t.badgeTableDefault} ${i + 1}`)}
                      onClick={() => setBadgeTables((ts) => ts.filter((_, j) => j !== i))}>
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p style={subhead}>{t.badgeTableChurches}</p>
                {badgeDialog.churches.length > 1 && allChurchesRow(i)}
                {badgeDialog.churches.map((c) => checkRow(i, "churches", c, c))}
                {badgeDialog.groups.length > 0 && (
                  <details open={(tb.groups || []).length > 0}>
                    <summary style={{ ...subhead, cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>{t.badgeTableGroups}</summary>
                    <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 4px" }}>{t.badgeTableGroupsHelp}</p>
                    {badgeDialog.groups.map((g) => checkRow(i, "groups", g, groupLabel(g)))}
                  </details>
                )}
              </fieldset>
            ))}
            <button type="button" className="btn btn-secondary btn-sm" style={{ marginBottom: 12 }}
              onClick={() => setBadgeTables((ts) => [...ts, { name: `${t.badgeTableDefault} ${ts.length + 1}`, churches: [], groups: [] }])}>
              <Plus size={14} aria-hidden="true" /> {t.badgeTableAdd}
            </button>
            {unassigned.length > 0 && (
              <p className="badge badge-warn" style={{ display: "block", whiteSpace: "normal", fontSize: 13, marginBottom: 12 }}>
                {t.badgeTablesUnassigned.replace("{n}", unassigned.length)}
              </p>
            )}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button className="btn btn-tertiary" onClick={() => setBadgeDialog(null)}>{t.cancel}</button>
              <button className="btn btn-primary" onClick={exportBadgeCSV} disabled={!total}><IdCard size={14} aria-hidden="true" /> {t.badgeTablesExport}</button>
            </div>
          </Modal>
        );
      })()}
      {badgeReg && (
        <Modal onClose={() => setBadgeReg(null)}>
          <h3 style={{ fontFamily: "'Lora',Georgia,serif", fontSize: 18, marginBottom: 4 }}>
            Crachá — {badgeReg.memberName}
          </h3>
          <p style={{ fontSize: 12, color: "#6b7280", marginBottom: 16 }}>{badgeReg.regNumber}</p>
          <BadgePrint regs={[badgeReg]} event={event} lang={lang} />
          <button className="btn btn-ghost" style={{ width: "100%", marginTop: 8 }} onClick={() => setBadgeReg(null)}>
            {t.close}
          </button>
        </Modal>
      )}
      {confirmExempt && (
        <ExemptConfirm
          reg={confirmExempt}
          onCancel={() => setConfirmExempt(null)}
          onConfirm={() => {
            updateReg(confirmExempt.id, { exempt: true }, { status: "Isento pelo Pastor", note: "Marcado como isento pelo pastor" });
            notify && notify(t.exemptDone.replace("{name}", confirmExempt.memberName || ""));
            setConfirmExempt(null);
          }}
        />
      )}
      {confirmDelete && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setConfirmDelete(null)}>
          <div className="modal" style={{ maxWidth: 380, textAlign: "center" }}>
            <div style={{ marginBottom: 12, color: "var(--danger)", lineHeight: 0 }} aria-hidden="true"><Trash2 size={36} strokeWidth={1.5} /></div>
            <h3 style={{ fontFamily: "'Lora',Georgia,serif", fontSize: 18, marginBottom: 8 }}>Excluir inscrição?</h3>
            <p style={{ color: "var(--muted)", fontSize: 14, marginBottom: 20 }}>
              {confirmDelete.bulk
                ? <>Excluir <strong>{confirmDelete.ids.length}</strong> inscrições? Esta ação não pode ser desfeita.</>
                : <>Remover <strong>{confirmDelete.memberName}</strong> ({confirmDelete.regNumber})? Esta ação não pode ser desfeita.</>}
            </p>
            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setConfirmDelete(null)}>Cancelar</button>
              <button className="btn btn-danger-solid" style={{ flex: 1 }} onClick={async () => {
                const ids = confirmDelete.bulk ? confirmDelete.ids : [confirmDelete.id];
                // Separate real UUIDs from optimistic tmp-ids
                const realIds = ids.filter((id) => id && !String(id).startsWith("tmp-"));
                const tmpIds  = ids.filter((id) => id && String(id).startsWith("tmp-"));
                let hadError = false;
                if (realIds.length > 0) {
                  const { error } = await sb.from("registrations").delete().in("id", realIds);
                  if (error) { notify && notify("Erro ao excluir: " + error.message); hadError = true; }
                }
                if (!hadError || tmpIds.length > 0) {
                  setRegs && setRegs((p) => p.filter((r) => !ids.includes(r.id)));
                  notify && notify(`${ids.length} inscrição(ões) excluída(s).`);
                }
                setBulkSel([]);
                setConfirmDelete(null);
              }}>Excluir</button>
            </div>
          </div>
        </div>
      )}
      {confirmBulkCancel && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setConfirmBulkCancel(false)}>
          <div className="modal" style={{ maxWidth: 380, textAlign: "center" }}>
            <div style={{ marginBottom: 12, color: "var(--danger)", lineHeight: 0 }} aria-hidden="true"><Ban size={36} strokeWidth={1.5} /></div>
            <h3 style={{ fontFamily: "'Lora',Georgia,serif", fontSize: 18, marginBottom: 8 }}>Cancelar inscrições em atraso?</h3>
            <p style={{ color: "var(--muted)", fontSize: 14, marginBottom: 20 }}>
              Cancelar <strong>{bulkSel.length}</strong> inscrições com pagamento em atraso? Esta ação não pode ser desfeita.
            </p>
            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setConfirmBulkCancel(false)}>Manter</button>
              <button className="btn btn-danger-solid" style={{ flex: 1 }} onClick={() => {
                bulkSel.forEach((id) => {
                  updateReg(id, { cancelled: true, cancelReason: "nonpayment_manual" }, { status: "Cancelado", note: "Cancelado em lote — pagamento em atraso" }, { silent: true });
                });
                notify && notify(`${bulkSel.length} inscrição(ões) cancelada(s) por atraso no pagamento.`);
                setBulkSel([]);
                setConfirmBulkCancel(false);
              }}>Sim, cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
