import { useEffect, useState } from "react";
import { Plus, Download, FileUp, Link2 } from "lucide-react";
import { fill } from "@/i18n/strings";
import { guestsCsv, MAIN_STATUSES, ONLINE_VIA, mainStatusOf, isOnlineStatus, isAttendedStatus, statusCounts, groupByInviter, LIST_ORDERS, isListOrder } from "@/lib/trumpets";
import { listGuests, createGuest, updateGuest, setStatus, deleteGuest, reviewGuest, reviewPresence } from "@/lib/trumpetsApi";
import TrumpetGuestModal from "./TrumpetGuestModal";
import TrumpetsSheetButton from "./TrumpetsSheetButton";
import TrumpetsImportModal from "./TrumpetsImportModal";
import TrumpetsShareModal from "./TrumpetsShareModal";
import { downloadCsvFile } from "@/lib/csv";

const byName = (a, b) => a.name.localeCompare(b.name, "pt");
const ORDER_KEY = "mcc_tf_leader_order";
const readOrder = () => { try { const v = localStorage.getItem(ORDER_KEY); return isListOrder(v) ? v : "name"; } catch { return "name"; } };
const writeOrder = (v) => { try { localStorage.setItem(ORDER_KEY, v); } catch { /* private mode */ } };

// The GA leader's own list: the only place guest names and phones appear (spec rev. 3). Add / edit / attendance /
// delete, a full CSV for the leader, the image for the WhatsApp group (motivos + names + who invited) and a shareable
// link to a read-only page of names (TrumpetsShareModal, /trombetas/:token).
// `myGas` are the leader's GAs; rows of any other GA (e.g. while an admin uses "Ver como") are filtered out.
export default function TrumpetsLeaderList({ tt, year, myGas, gas, members, notify, reasonsText, onChanged }) {
  const [gaId, setGaId] = useState(myGas[0]?.id || "");
  const [query, setQuery] = useState("");
  const [guests, setGuests] = useState(null);
  const [modal, setModal] = useState(null); // null | { guest?: Guest }
  const [importing, setImporting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [order, setOrder] = useState(readOrder); // A–Z by default, or grouped by who invited
  const fail = (e) => notify(tt.errors[e?.message] || tt.errors.generic);

  useEffect(() => {
    // the parent remounts this per year (key), so the list starts at null on each year
    let off = false;
    listGuests(year)
      .then((list) => !off && setGuests(list))
      .catch((e) => { if (!off) { setGuests([]); fail(e); } });
    return () => { off = true; };
  }, [year]); // eslint-disable-line react-hooks/exhaustive-deps

  const memberName = Object.fromEntries(members.map((m) => [m.id, m.name]));
  const ga = myGas.find((g) => g.id === gaId) || myGas[0];
  // guests sent from the members' page wait apart (pending) and count nowhere until the leader confirms them
  const pendingInGa = (guests || []).filter((g) => g.gaId === ga?.id && g.pending).sort(byName);
  const inGa = (guests || []).filter((g) => g.gaId === ga?.id && !g.pending).sort(byName);
  const q = query.trim().toLowerCase();
  const rows = inGa.filter((g) => !q || g.name.toLowerCase().includes(q));
  const pickOrder = (v) => { setOrder(v); writeOrder(v); };

  const replace = (g) => setGuests((prev) => (prev || []).map((x) => (x.id === g.id ? g : x)));
  const changed = () => onChanged?.();

  const pickStatus = (g, status) => {
    if (status === g.status || (status === "online" && isOnlineStatus(g.status))) return;
    replace({ ...g, status, reported: null, attendedAt: isAttendedStatus(status) ? g.attendedAt || new Date().toISOString() : null });
    setStatus(g.id, status).then((saved) => { replace(saved); changed(); }).catch(fail);
  };
  const split = statusCounts(inGa);
  const channels = ["zoom", "youtube"].filter((c) => split[c]).map((c) => `${tt.onlineVia[c]} ${split[c]}`).join(" · ");

  // a presence the member reported on the members' page: confirmed here it becomes the status, else it is ignored
  const reportedInGa = inGa.filter((g) => g.reported);
  const confirmPresence = (g, accept) => {
    replace(accept ? { ...g, status: g.reported, attendedAt: g.attendedAt || new Date().toISOString(), reported: null } : { ...g, reported: null });
    reviewPresence(g.id, accept).then((saved) => { replace(saved); if (accept) changed(); }).catch(fail);
  };

  const review = (g, accept) => {
    if (!accept && !window.confirm(fill(tt.discardConfirm, { name: g.name }))) return;
    if (accept) replace({ ...g, pending: false });
    else setGuests((prev) => prev.filter((x) => x.id !== g.id));
    reviewGuest(g.id, accept).then((saved) => { if (saved) replace(saved); changed(); }).catch(fail);
  };

  const save = async (input) => {
    if (modal?.guest) {
      replace({ ...modal.guest, ...input });
      setModal(null);
      updateGuest(modal.guest.id, input).then((saved) => { replace(saved); changed(); }).catch(fail);
      return;
    }
    const created = await createGuest(year, input); // throws → the modal shows the error
    setGuests((prev) => [...(prev || []), created]);
    setModal(null);
    changed();
  };

  const remove = () => {
    const g = modal.guest;
    if (!window.confirm(fill(tt.confirmRemove, { name: g.name }))) return;
    setGuests((prev) => prev.filter((x) => x.id !== g.id));
    setModal(null);
    deleteGuest(g.id).then(changed).catch(fail);
  };

  const rowOf = (g) => (
    <div key={g.id} className="tf-row">
      <div style={{ minWidth: 0 }}>
        <button type="button" className="tf-name" onClick={() => setModal({ guest: g })}>{g.name}</button>
        <div className="tf-muted">{g.phone && <a href={`tel:${g.phone}`}>{g.phone}</a>}{g.phone && g.email ? " · " : ""}{g.email}</div>
      </div>
      <div className="tf-muted tf-hide">{memberName[g.invitedByMemberId] || "—"}</div>
      <div className="tf-muted tf-hide" title={g.notes}>{g.notes}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
        <select className={`tf-status tf-st-${mainStatusOf(g.status)}`} aria-label={fill(tt.statusOf, { name: g.name })} value={mainStatusOf(g.status)} onChange={(e) => pickStatus(g, e.target.value)}>
          {MAIN_STATUSES.map((st) => <option key={st} value={st}>{tt.statuses[st]}</option>)}
        </select>
        {isOnlineStatus(g.status) && (
          <select className="tf-via" aria-label={fill(tt.viaOf, { name: g.name })} value={g.status} onChange={(e) => pickStatus(g, e.target.value)}>
            {ONLINE_VIA.map((v) => <option key={v} value={v}>{tt.onlineVia[v]}</option>)}
          </select>
        )}
      </div>
    </div>
  );

  const csvLabels = { name: tt.name, phone: tt.phone, email: tt.email, invitedBy: tt.invitedBy, ga: tt.ga, status: tt.status, statuses: tt.statuses, attended: tt.attended, yes: tt.yes, no: tt.no };

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <style>{`
        .tf-row{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1.3fr) minmax(0,1.5fr) auto;gap:12px;align-items:center;background:var(--card);border:1px solid var(--border);border-radius:10px;padding:10px 14px}
        .tf-row .tf-name{background:none;border:none;text-align:left;padding:0;cursor:pointer;color:var(--text);font:inherit;font-weight:700}
        .tf-row .tf-muted{color:var(--muted);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .tf-status{min-height:36px;padding:4px 8px;border-radius:99px;font-size:13px;font-weight:700;border:1px solid var(--border);background:var(--bg);color:var(--text);max-width:150px}
        .tf-status.tf-st-confirmed{background:#dbeafe;color:#1e40af;border-color:transparent}
        [data-theme="dark"] .tf-status.tf-st-confirmed{background:#0a2e4a;color:#7db8e8}
        .tf-status.tf-st-in_person{background:var(--ok-bg);color:var(--ok-fg);border-color:transparent}
        .tf-status.tf-st-online{background:#fef3c7;color:#92400e;border-color:transparent}
        [data-theme="dark"] .tf-status.tf-st-online{background:#2e1e04;color:#fbbf24}
        .tf-via{min-height:32px;padding:2px 8px;border-radius:99px;font-size:12px;border:1px solid var(--border);background:var(--bg);color:var(--text);max-width:150px}
        .tf-split{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:13px;color:var(--text-secondary)}
        .tf-split b{color:var(--text)}
        @media (max-width:640px){.tf-status{min-height:44px}}
        @media (max-width:640px){.tf-row{grid-template-columns:minmax(0,1fr) auto}.tf-row .tf-hide{display:none}}
      `}</style>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{tt.myList}{myGas.length === 1 ? ` · ${ga.name}` : ""}</h3>
        {myGas.length > 1 && (
          <select aria-label={tt.ga} value={ga?.id} onChange={(e) => setGaId(e.target.value)}>
            {myGas.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input type="search" placeholder={tt.search} value={query} onChange={(e) => setQuery(e.target.value)} style={{ flex: "1 1 160px" }} />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700 }}>
          {tt.listOrderLabel}
          <select value={order} onChange={(e) => pickOrder(e.target.value)}>
            {LIST_ORDERS.map((o) => <option key={o} value={o}>{tt.listOrders[o]}</option>)}
          </select>
        </label>
        <button className="btn btn-primary" onClick={() => setModal({})} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <Plus size={16} /> {tt.add}
        </button>
        <button className="btn btn-ghost" disabled={guests === null} onClick={() => setImporting(true)} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <FileUp size={16} /> {tt.importCsv}
        </button>
        <button className="btn btn-ghost" disabled={!ga} onClick={() => setSharing(true)} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <Link2 size={16} /> {tt.shareButton}
        </button>
        <TrumpetsSheetButton tt={tt} label={tt.groupImage} className="btn btn-ghost" filename={`trombetas-${year}-${ga?.id}`}
          title={`${tt.title} ${year}`} subtitle={ga?.name} reasonsText={reasonsText}
          rows={inGa.map((g) => ({ name: g.name, by: memberName[g.invitedByMemberId] || "" }))} />
        <button className="btn btn-ghost" disabled={!inGa.length} onClick={() => downloadCsvFile(`trombetas_${year}_${ga?.id}.csv`, guestsCsv(inGa, { gas, members, labels: csvLabels }))} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <Download size={16} /> {tt.exportCsv}
        </button>
      </div>

      {!!pendingInGa.length && (
        <section aria-labelledby="tf-pending-h" style={{ border: "2px solid var(--warn-border, #f59e0b)", borderRadius: 12, padding: "10px 14px", background: "var(--warn-bg, #fffbeb)", display: "flex", flexDirection: "column", gap: 8 }}>
          <h4 id="tf-pending-h" style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>{fill(tt.pendingTitle, { n: pendingInGa.length })}</h4>
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{tt.pendingHint}</div>
          {pendingInGa.map((g) => (
            <div key={g.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", background: "var(--card)", borderRadius: 10, padding: "8px 10px" }}>
              <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{g.name}</div>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>
                  {memberName[g.invitedByMemberId] ? fill(tt.sharedInvitedBy, { name: memberName[g.invitedByMemberId] }) : tt.sharedNoInviter}
                  {g.phone && <> · <a href={`tel:${g.phone}`}>{g.phone}</a></>}{g.email && ` · ${g.email}`}
                </div>
              </div>
              <button className="btn btn-primary btn-sm" aria-label={fill(tt.confirmOf, { name: g.name })} onClick={() => review(g, true)}>{tt.confirmGuest}</button>
              <button className="btn btn-ghost btn-sm" aria-label={fill(tt.discardOf, { name: g.name })} onClick={() => review(g, false)} style={{ color: "var(--danger)" }}>{tt.discardGuest}</button>
            </div>
          ))}
        </section>
      )}

      {!!reportedInGa.length && (
        <section aria-labelledby="tf-reported-h" style={{ border: "2px solid #93c5fd", borderRadius: 12, padding: "10px 14px", background: "var(--card)", display: "flex", flexDirection: "column", gap: 8 }}>
          <h4 id="tf-reported-h" style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>{fill(tt.reportedTitle, { n: reportedInGa.length })}</h4>
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{tt.reportedHint}</div>
          {reportedInGa.map((g) => (
            <div key={g.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", background: "var(--bg)", borderRadius: 10, padding: "8px 10px" }}>
              <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{g.name}</div>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>
                  {memberName[g.invitedByMemberId] ? `${memberName[g.invitedByMemberId]} · ` : ""}{fill(tt.reportedAs, { status: tt.statuses[g.reported] })}
                </div>
              </div>
              <button className="btn btn-primary btn-sm" aria-label={fill(tt.confirmPresenceOf, { name: g.name })} onClick={() => confirmPresence(g, true)}>{tt.confirmPresence}</button>
              <button className="btn btn-ghost btn-sm" aria-label={fill(tt.ignorePresenceOf, { name: g.name })} onClick={() => confirmPresence(g, false)}>{tt.ignorePresence}</button>
            </div>
          ))}
        </section>
      )}

      {!!inGa.length && (
        <div className="tf-split" aria-live="polite">
          <span><b>{inGa.length}</b> {tt.sharedGuests}</span>
          {["invited", "confirmed", "in_person"].map((st) => <span key={st}><b>{split[st]}</b> {tt.statusesPlural[st]}</span>)}
          <span><b>{split.online}</b> {tt.statusesPlural.online}{channels && ` (${channels})`}</span>
        </div>
      )}

      {guests === null ? (
        <div style={{ color: "var(--muted)" }}>{tt.loading}</div>
      ) : !rows.length ? (
        <div style={{ color: "var(--muted)", textAlign: "center", padding: 24 }}>{tt.empty}</div>
      ) : (
        order === "name" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{rows.map(rowOf)}</div>
        ) : (
          groupByInviter(rows.map((g) => ({ ...g, invitedBy: memberName[g.invitedByMemberId] || "" })), order).map((grp) => (
            <div key={grp.inviter || "-"} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <h4 style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 800 }}>{grp.inviter || tt.sharedNoInviter} · {grp.guests.length}</h4>
              {grp.guests.map(rowOf)}
            </div>
          ))
        )
      )}

      {importing && (
        <TrumpetsImportModal
          tt={tt}
          year={year}
          myGas={myGas}
          defaultGaId={ga?.id}
          members={members}
          existing={guests || []}
          onImported={({ guests: added }) => {
            if (!added.length) return;
            setGuests((prev) => [...(prev || []), ...added]);
            changed();
          }}
          onClose={() => setImporting(false)}
        />
      )}

      {sharing && ga && <TrumpetsShareModal tt={tt} year={year} ga={ga} onClose={() => setSharing(false)} />}

      {modal && (
        <TrumpetGuestModal
          tt={tt}
          guest={modal.guest}
          gaOptions={[ga, ...myGas.filter((g) => g.id !== ga.id)]}
          members={members}
          onSave={save}
          onDelete={modal.guest ? remove : null}
          onClose={() => setModal(null)}
        />
      )}
    </section>
  );
}
