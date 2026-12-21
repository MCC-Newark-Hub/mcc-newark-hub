import { useEffect, useMemo, useState } from "react";
import { useT, fill } from "@/i18n/strings";
import { CATEGORIES } from "@/constants";
import Modal from "@/components/Modal";
import { cleanPrefix } from "@/lib/regNumber";
import { nextEventId } from "@/lib/eventId";
import { buildEventCopyRegs, copyDraft, shiftedDeadline } from "@/lib/eventCopy";
import { copyRegistrations, createCopiedEvent, insertCopiedTeams, loadCopySources } from "@/lib/eventCopySave";

const hint = { fontSize: 12, color: "var(--muted)", marginTop: 4 };
const box = (kind) => ({
  background: `var(--${kind}-bg)`, border: `1px solid var(--${kind}-border)`, color: `var(--${kind}-fg)`,
  borderRadius: 8, padding: "8px 12px", fontSize: 13,
});

// "Criar a partir deste": a new event with the source's settings and teams, and optionally
// its registrants and the workers' families. Rules in src/lib/eventCopy.js.
export default function CopyEventModal({ source, events, members, families, user, onClose, onCreated, onRegsSaved, notify, logAudit }) {
  const t = useT();
  const [draft, setDraft] = useState(() => copyDraft(source));
  const [deadlineEdited, setDeadlineEdited] = useState(false);
  const [sources, setSources] = useState(null); // { rosters, regs, localChurches }
  const [loadError, setLoadError] = useState("");
  const [teamNames, setTeamNames] = useState([]);
  const [includeRegs, setIncludeRegs] = useState(false);
  const [includeWorkers, setIncludeWorkers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null); // { event, rosters } once the event exists (rosters null: teams not saved)
  const [failed, setFailed] = useState(false); // a step after the event failed: "Tentar de novo" resumes it

  useEffect(() => {
    let live = true;
    loadCopySources(source.id).then((res) => {
      if (!live) return;
      if (res.error) { setLoadError(res.error); return; }
      setSources(res);
      setTeamNames(res.rosters.map((r) => r.team));
    });
    return () => { live = false; };
  }, [source.id]);

  const set = (patch) => setDraft((d) => {
    const next = { ...d, ...patch };
    if ("date" in patch && !deadlineEdited) next.registrationDeadline = shiftedDeadline(next);
    return next;
  });

  const activeSourceRegs = (sources?.regs || []).filter((r) => !r.cancelled).length;
  const prefixOwner = draft.prefix && events.find((e) => e.prefix === draft.prefix);
  const missing = !draft.name.trim() || !draft.prefix || !draft.date;

  const preview = useMemo(() => {
    if (!sources || (!includeRegs && !includeWorkers)) return null;
    return buildEventCopyRegs({
      sourceEvent: source,
      event: { id: "NEW", prefix: draft.prefix || "X", capacity: draft.capacity, fees: draft.fees, registration_deadline: draft.registrationDeadline || null },
      sourceRegs: sources.regs,
      sourceRosters: sources.rosters.filter((r) => teamNames.includes(r.team)),
      members, families, localChurches: sources.localChurches,
      includeWorkers, includeRegs, today: new Date().toLocaleDateString("en-CA"),
    }).summary;
  }, [sources, includeRegs, includeWorkers, teamNames, draft.prefix, draft.capacity, draft.fees, draft.registrationDeadline, members, families, source]);

  const byName = user?.name || "Sistema";

  const saveRegs = async (ev, rosters) => {
    if (!includeRegs && !includeWorkers) return { saved: 0, waitlisted: 0, error: null };
    const res = await copyRegistrations({ sourceEvent: source, event: ev, sources, teamNames, members, families, includeWorkers, includeRegs, byName });
    if (res.saved) onRegsSaved?.(ev);
    if (res.error) { setError(fill(t.evCopyRegsError, { saved: res.saved, error: res.error })); setFailed(true); }
    else {
      logAudit?.("event_copy_registrations", "event", ev.id, ev.name, { from: source.id, saved: res.saved, waitlisted: res.waitlisted, includeRegs, includeWorkers });
      notify(fill(t.evCopyDone, { teams: rosters.length, regs: res.saved }));
      onClose();
    }
    return res;
  };

  const finish = async (ev, rosters) => {
    if (!includeRegs && !includeWorkers) {
      notify(fill(t.evCopyDone, { teams: rosters.length, regs: 0 }));
      onClose();
      return;
    }
    await saveRegs(ev, rosters);
  };

  const create = async () => {
    if (missing || prefixOwner || saving) return;
    setSaving(true);
    setError("");
    const res = await createCopiedEvent({ draft, newId: nextEventId(events), sources, teamNames });
    if (res.stage === "event") {
      setError(fill(t.evCopyEventError, { error: res.error }));
      setSaving(false);
      return;
    }
    setCreated(res);
    onCreated(res.event, res.rosters || []);
    logAudit?.("event_created", "event", res.event.id, res.event.name, { capacity: res.event.capacity, copiedFrom: source.id, teams: (res.rosters || []).length });
    if (res.error) {
      setError(fill(t.evCopyTeamsError, { error: res.error }));
      setFailed(true);
      setSaving(false);
      return;
    }
    await finish(res.event, res.rosters);
    setSaving(false);
  };

  // Resumes from the step that failed: the teams, then the registrations.
  const retry = async () => {
    setSaving(true);
    setError("");
    setFailed(false);
    let rosters = created.rosters;
    if (!rosters) {
      const teams = await insertCopiedTeams({ eventId: created.event.id, sources, teamNames });
      if (teams.error) {
        setError(fill(t.evCopyTeamsError, { error: teams.error }));
        setFailed(true);
        setSaving(false);
        return;
      }
      rosters = teams.rosters;
      setCreated({ ...created, rosters });
      onCreated(null, rosters);
    }
    await finish(created.event, rosters);
    setSaving(false);
  };

  const close = () => { if (!saving) onClose(); };

  return (
    <Modal onClose={close} maxWidth={620}>
      <h3 style={{ fontFamily: "'Lora',Georgia,serif", fontSize: 20, marginBottom: 4 }}>{fill(t.evCopyTitle, { name: source.name })}</h3>
      <p style={{ ...hint, marginTop: 0, marginBottom: 16 }}>{fill(t.evCopySettingsNote, { name: source.name })}</p>

      {created ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={box("ok")}>{fill(t.evCopyCreated, { name: created.event.name, id: created.event.id })}</div>
          {error && <div role="alert" style={box("danger")}>{error}</div>}
          <div className="fr">
            {failed && (
              <button className="btn btn-primary" onClick={retry} disabled={saving}>{saving ? t.evCopySaving : t.evCopyRetry}</button>
            )}
            <button className="btn btn-ghost" onClick={close} disabled={saving}>{t.evCopyClose}</button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label htmlFor="cp-name">{t.memberName} *</label>
            <input id="cp-name" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="fr">
            <div>
              <label htmlFor="cp-prefix">{t.prefix} *</label>
              <input id="cp-prefix" value={draft.prefix} maxLength={10} placeholder={source.prefix} onChange={(e) => set({ prefix: cleanPrefix(e.target.value) })} />
              {prefixOwner && <p role="alert" style={{ ...hint, color: "var(--danger-fg)" }}>{fill(t.evCopyPrefixTaken, { name: prefixOwner.name })}</p>}
            </div>
            <div>
              <label htmlFor="cp-location">{t.location}</label>
              <input id="cp-location" value={draft.location} onChange={(e) => set({ location: e.target.value })} />
              <p style={hint}>{t.evCopyLocationHint}</p>
            </div>
          </div>
          <div className="fr">
            <div>
              <label htmlFor="cp-date">{t.date} *</label>
              <input id="cp-date" type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} />
            </div>
            <div>
              <label htmlFor="cp-time">{t.evCopyTime}</label>
              <input id="cp-time" type="time" value={draft.time} onChange={(e) => set({ time: e.target.value })} />
            </div>
          </div>
          <div className="fr">
            <div>
              <label htmlFor="cp-cap">{t.maxCapacity}</label>
              <input id="cp-cap" type="number" min={1} value={draft.capacity} onChange={(e) => set({ capacity: Number(e.target.value) })} />
            </div>
            <div>
              <label htmlFor="cp-pay">{t.evCopyPayDays}</label>
              <input id="cp-pay" type="number" min={1} max={90} value={draft.paymentDeadlineDays} onChange={(e) => set({ paymentDeadlineDays: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <label htmlFor="cp-deadline">{t.evCopyRegDeadline}</label>
            <input
              id="cp-deadline"
              type="date"
              value={draft.registrationDeadline}
              onChange={(e) => { setDeadlineEdited(true); set({ registrationDeadline: e.target.value }); }}
            />
            {draft.deadlineLead != null && <p style={hint}>{fill(t.evCopyDeadlineHint, { name: source.name, days: draft.deadlineLead })}</p>}
          </div>
          <div className="cb">
            <input id="cp-contact" type="checkbox" checked={!!draft.requireContact} onChange={(e) => set({ requireContact: e.target.checked })} />
            <label htmlFor="cp-contact" style={{ textTransform: "none", fontSize: 13 }}>{t.evCopyContact}</label>
          </div>
          <div>
            <label>{t.feesPerCat}</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 6 }}>
              {CATEGORIES.map((c) => (
                <div key={c} style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span style={{ fontSize: 12, width: 96, color: "var(--muted)", flexShrink: 0 }}>{c}</span>
                  <input
                    type="number"
                    min={0}
                    aria-label={c}
                    style={{ width: "auto", flex: 1, minWidth: 0 }}
                    value={draft.fees[c] ?? 0}
                    onChange={(e) => set({ fees: { ...draft.fees, [c]: Number(e.target.value) } })}
                  />
                </div>
              ))}
            </div>
          </div>

          {loadError && <div role="alert" style={box("danger")}>{fill(t.evCopyLoadError, { error: loadError })}</div>}
          {!sources && !loadError && <p style={hint}>{t.evCopyLoading}</p>}
          {sources && (
            <>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <label style={{ margin: 0 }}>{t.evCopyTeams} ({teamNames.length}/{sources.rosters.length})</label>
                  {sources.rosters.length > 0 && (
                    <div style={{ display: "flex", gap: 4 }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTeamNames(sources.rosters.map((r) => r.team))}>{t.evCopyAll}</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTeamNames([])}>{t.evCopyNone}</button>
                    </div>
                  )}
                </div>
                {sources.rosters.length === 0 ? (
                  <p style={hint}>{t.evCopyNoTeams}</p>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 4, marginTop: 8 }}>
                    {sources.rosters.map((r, i) => (
                      <div key={r.id || r.team} className="cb" style={{ minHeight: 32 }}>
                        <input
                          id={`cp-team-${i}`}
                          type="checkbox"
                          checked={teamNames.includes(r.team)}
                          onChange={(e) => setTeamNames((p) => (e.target.checked ? [...p, r.team] : p.filter((x) => x !== r.team)))}
                        />
                        <label htmlFor={`cp-team-${i}`} style={{ textTransform: "none", fontSize: 13 }}>
                          {r.team} <span style={{ color: "var(--muted)", fontWeight: 500 }}>{fill(t.evCopyTeamMembers, { n: (r.memberIds || []).length })}</span>
                        </label>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label>{t.evCopyRegsTitle}</label>
                <div className="cb" style={{ marginTop: 6 }}>
                  <input id="cp-regs" type="checkbox" checked={includeRegs} onChange={(e) => setIncludeRegs(e.target.checked)} />
                  <label htmlFor="cp-regs" style={{ textTransform: "none", fontSize: 13 }}>{fill(t.evCopyIncludeRegs, { name: source.name, n: activeSourceRegs })}</label>
                </div>
                <div className="cb" style={{ marginTop: 6 }}>
                  <input id="cp-workers" type="checkbox" checked={includeWorkers} onChange={(e) => setIncludeWorkers(e.target.checked)} />
                  <label htmlFor="cp-workers" style={{ textTransform: "none", fontSize: 13 }}>{t.evCopyIncludeWorkers}</label>
                </div>
                <p style={hint}>{t.evCopyRegsNote}</p>
              </div>

              <div style={box(preview?.waitlisted ? "warn" : "info")} aria-live="polite">
                {fill(t.evCopySummaryTeams, { n: teamNames.length })}
                {preview && (
                  <>
                    {" · "}
                    {fill(t.evCopySummaryRegs, { n: preview.total })}
                    {includeWorkers && includeRegs && ` (${fill(t.evCopySummarySplit, { workers: preview.workers, previous: preview.previous })})`}
                    {" · "}
                    {preview.waitlisted ? fill(t.evCopyWaitlist, { n: preview.waitlisted }) : fill(t.evCopyFits, { capacity: draft.capacity })}
                  </>
                )}
              </div>
            </>
          )}

          {error && <div role="alert" style={box("danger")}>{error}</div>}
          <div className="fr">
            <button className="btn btn-primary" onClick={create} disabled={missing || !!prefixOwner || !sources || saving}>
              {saving ? t.evCopySaving : t.evCopyCreate}
            </button>
            <button className="btn btn-ghost" onClick={close} disabled={saving}>{t.cancel}</button>
          </div>
          {missing && <p style={{ ...hint, marginTop: 0 }}>{t.evCopyRequired}</p>}
        </div>
      )}
    </Modal>
  );
}
