import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { STRINGS } from "@/i18n/strings";
import { useAppDataContext } from "@/context/AppDataContext";
import { visitProfile, canEdit, canCreateAny, canSeeReport, VISIT_REASONS } from "@/lib/visits";
import { listVisits, cancelVisit, scheduleVisit } from "@/lib/visitsApi";
import VisitCard from "./VisitCard";
import VisitFormModal from "./VisitFormModal";
import VisitDetailModal from "./VisitDetailModal";
import VisitScheduleModal from "./VisitScheduleModal";
import VisitsStale from "./VisitsStale";
import VisitsReport from "./VisitsReport";

const iso = (d) => d.toISOString().slice(0, 10);
const threeMonthsAgo = () => { const d = new Date(); d.setMonth(d.getMonth() - 3); return iso(d); };

// Assistência › Visitas (spec 2026-12-01). The API decides what each profile sees; this only hides buttons.
export default function VisitsTab({ lang }) {
  const t = STRINGS[lang === "en" ? "en" : "pt"].visits;
  const { user, gas = [], members = [], notify = () => {} } = useAppDataContext() || {};
  const profile = useMemo(() => visitProfile(user), [user]);
  const pills = ["open", "done", "stale", ...(canSeeReport(profile) ? ["report"] : [])];
  const [pill, setPill] = useState("open");
  const [filters, setFilters] = useState({ from: threeMonthsAgo(), to: iso(new Date()), gaId: "", kind: "", reason: "", q: "" });
  // The list belongs to the request that loaded it: a new pill, period or reload shows "…" until its own answer.
  const [nonce, setNonce] = useState(0);
  const listKey = pill === "open" ? `open|${nonce}` : pill === "done" ? `done|${filters.from}|${filters.to}|${nonce}` : null;
  const [loaded, setLoaded] = useState({ key: null, visits: null, error: "" });
  const visits = loaded.key === listKey ? loaded.visits : null;
  const error = loaded.key === listKey ? loaded.error : "";
  const setVisits = (fn) => setLoaded((l) => ({ ...l, visits: fn(l.visits) }));
  const [form, setForm] = useState(null); // { mode, visit?, prefill? }
  const [detail, setDetail] = useState(null);
  const [scheduling, setScheduling] = useState(null);
  const gaName = (id) => gas.find((g) => g.id === id)?.name || "";

  useEffect(() => {
    if (!listKey) return;
    let off = false;
    const opts = pill === "open" ? { status: "open" } : { status: "done", from: filters.from, to: filters.to };
    listVisits(opts)
      .then((v) => { if (!off) setLoaded({ key: listKey, visits: v, error: "" }); })
      .catch((e) => { if (!off) setLoaded({ key: listKey, visits: null, error: e.message === "dev_no_api" ? t.devNotice : t.loadFailed }); });
    return () => { off = true; };
  }, [listKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => (visits || []).filter((v) =>
    (!filters.gaId || v.gaId === filters.gaId) && (!filters.kind || v.kind === filters.kind) && (!filters.reason || v.reason === filters.reason) &&
    (!filters.q || v.targetName.toLowerCase().includes(filters.q.toLowerCase()))
  ), [visits, filters]);

  const replace = (v) => setVisits((list) => (list || []).map((x) => (x.id === v.id ? v : x)));
  const onCancel = async (v) => {
    if (!window.confirm(t.cancelConfirm)) return;
    try { await cancelVisit(v.id); setVisits((list) => (list || []).filter((x) => x.id !== v.id)); }
    catch (e) { notify(t.errors[e.message] || t.errors.generic); }
  };
  const saveSchedule = async (date) => {
    replace(await scheduleVisit(scheduling.id, date)); // an error keeps the modal open with its message
    setScheduling(null);
  };
  const onSaved = () => { setForm(null); setNonce((n) => n + 1); };

  const pillStyle = (on) => ({ padding: "6px 14px", borderRadius: 999, border: "1px solid var(--border)", background: on ? "var(--text, #111)" : "var(--card)", color: on ? "var(--card)" : "var(--text)", cursor: "pointer", fontSize: 13, fontWeight: on ? 700 : 500 });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div role="tablist" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {pills.map((p) => <button key={p} role="tab" aria-selected={pill === p} style={pillStyle(pill === p)} onClick={() => setPill(p)}>{t.tabs[p]}</button>)}
        </div>
        {canCreateAny(profile) && <button className="btn btn-primary" onClick={() => setForm({ mode: "new" })}><Plus size={16} /> {t.newVisit}</button>}
      </div>

      {pill === "done" && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input type="date" aria-label={t.from} value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
          <input type="date" aria-label={t.to} value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
          <select value={filters.gaId} onChange={(e) => setFilters({ ...filters, gaId: e.target.value })}><option value="">{t.allGas}</option>{gas.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <select value={filters.kind} onChange={(e) => setFilters({ ...filters, kind: e.target.value })}><option value="">{t.allKinds}</option><option value="pastoral">{t.kinds.pastoral}</option><option value="ga">{t.kinds.ga}</option></select>
          <select value={filters.reason} onChange={(e) => setFilters({ ...filters, reason: e.target.value })}><option value="">{t.allReasons}</option>{VISIT_REASONS.map((r) => <option key={r} value={r}>{t.reasons[r]}</option>)}</select>
          <input placeholder={t.search} value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        </div>
      )}

      {error && <div style={{ color: "var(--muted)", textAlign: "center", padding: 24 }}>{error}</div>}

      {!error && (pill === "open" || pill === "done") && (
        visits === null ? <div style={{ color: "var(--muted)" }}>…</div>
          : shown.length === 0 ? <div style={{ color: "var(--muted)", textAlign: "center", padding: 24 }}>{pill === "open" ? t.emptyOpen : t.emptyDone}</div>
          : (
            <div style={{ display: "grid", gap: 10 }}>
              {shown.map((v) => (
                <VisitCard key={v.id} lang={lang} visit={v} gaName={gaName(v.gaId)} editable={canEdit(profile, v)}
                  onOpen={() => setDetail(v)} onRecord={() => setForm({ mode: "complete", visit: v })} onSchedule={() => setScheduling(v)} onCancel={() => onCancel(v)} />
              ))}
            </div>
          )
      )}

      {pill === "stale" && (
        <VisitsStale lang={lang} profile={profile} members={members} canAsk={canCreateAny(profile)}
          onAsk={(m) => setForm({ mode: "new", prefill: { targetKind: "member", memberId: m.id, reason: "away" } })} />
      )}
      {pill === "report" && <VisitsReport lang={lang} />}

      {form && <VisitFormModal lang={lang} mode={form.mode} visit={form.visit} prefill={form.prefill} onClose={() => setForm(null)} onSaved={onSaved} />}
      {scheduling && <VisitScheduleModal lang={lang} visit={scheduling} onClose={() => setScheduling(null)} onSave={saveSchedule} />}
      {detail && <VisitDetailModal lang={lang} visit={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}
