import { useState } from "react";
import Modal from "@/components/Modal";
import SearchSelect from "@/components/SearchSelect";
import { STRINGS } from "@/i18n/strings";
import { useAppDataContext } from "@/context/AppDataContext";
import { visitProfile, canCreate, VISIT_REASONS } from "@/lib/visits";
import { createVisit, completeVisit, updateVisit } from "@/lib/visitsApi";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

// mode "new": a request or a visit already done. "complete": record an open visit. "edit": change an existing one.
export default function VisitFormModal({ lang, mode, visit, prefill = {}, onClose, onSaved }) {
  const t = STRINGS[lang === "en" ? "en" : "pt"].visits;
  const { user, gas = [], members = [], families = [] } = useAppDataContext() || {};
  const profile = visitProfile(user);
  const isPastor = profile.roles.includes("pastor");
  const isAdmin = profile.roles.includes("admin");
  const myGas = gas.filter((g) => isPastor || isAdmin || profile.gaIds.includes(g.id));

  const [f, setF] = useState(() => ({
    targetKind: visit?.targetKind || prefill.targetKind || "member",
    memberId: visit?.memberId || prefill.memberId || "",
    familyId: visit?.familyId || "",
    targetName: visit?.targetName || "",
    guestPhone: visit?.guestPhone || "",
    guestAddress: visit?.guestAddress || "",
    church: visit?.church || myGas[0]?.church || "",
    gaId: visit?.gaId || (myGas.length === 1 ? myGas[0].id : ""),
    kind: visit?.kind || (isPastor ? "pastoral" : "ga"),
    joint: visit ? visit.joint : false,
    reason: visit?.reason || prefill.reason || "routine",
    done: mode === "complete" || visit?.status === "done",
    requestNote: visit?.requestNote || "",
    scheduledFor: visit?.scheduledFor || "",
    visitedOn: visit?.visitedOn || today(),
    leaderMemberId: visit?.leaderMemberId || "",
    visitors: visit?.visitors || [],
    presentMemberIds: visit?.presentMemberIds || [],
    notes: visit?.notes || "",
    followUp: false,
    followUpOn: "",
    secretaryCanSee: visit?.secretaryCanSee || false,
  }));
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const [freeName, setFreeName] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const gaChoice = isPastor || isAdmin ? null : f.kind === "pastoral" ? "pastoralRequest" : "ga";
  const family = families.find((x) => x.id === (visit?.familyId || f.familyId));
  const familyMembers = family ? members.filter((m) => (family.memberIds || []).includes(m.id) || m.familyId === family.id) : [];
  const memberLabel = (m) => m.name;

  const pickFamily = (id) => {
    const fam = families.find((x) => x.id === id);
    const ids = fam ? members.filter((m) => (fam.memberIds || []).includes(m.id) || m.familyId === fam.id).map((m) => m.id) : [];
    set({ familyId: id, presentMemberIds: ids });
  };

  const gaIdForCheck = f.targetKind === "member" ? members.find((m) => m.id === f.memberId)?.gaId || null : f.targetKind === "guest" ? f.gaId || null : (myGas[0]?.id ?? null);
  const allowed = mode !== "new" || f.targetKind === "family" || canCreate(profile, { kind: f.kind, joint: f.joint, gaId: gaIdForCheck });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErr("");
    const done = {
      visitedOn: f.visitedOn, leaderMemberId: f.leaderMemberId, visitors: f.visitors, presentMemberIds: f.presentMemberIds,
      notes: f.notes, secretaryCanSee: f.secretaryCanSee, followUpOn: f.followUp ? f.followUpOn : null,
    };
    try {
      let result;
      if (mode === "complete") result = await completeVisit(visit.id, done);
      else if (mode === "edit") result = { visit: await updateVisit(visit.id, { reason: f.reason, joint: f.joint, requestNote: f.requestNote, guestPhone: f.guestPhone, guestAddress: f.guestAddress, secretaryCanSee: f.secretaryCanSee, ...(visit.status === "done" ? done : {}) }) };
      else {
        result = await createVisit({
          targetKind: f.targetKind, memberId: f.memberId, familyId: f.familyId, targetName: f.targetName, guestPhone: f.guestPhone,
          guestAddress: f.guestAddress, church: f.church, gaId: f.gaId, kind: f.kind, joint: f.kind === "pastoral" && gaChoice ? true : f.joint,
          reason: f.reason, status: f.done ? "done" : "requested", requestNote: f.requestNote, scheduledFor: f.scheduledFor || null,
          ...(f.done ? done : { secretaryCanSee: f.secretaryCanSee }),
        });
      }
      onSaved(result);
    } catch (e2) {
      setErr(t.errors[e2.message] || t.errors.generic); // the modal stays open with what was typed
    } finally {
      setSaving(false);
    }
  };

  const field = { display: "flex", flexDirection: "column", gap: 4 };
  return (
    <Modal onClose={onClose} maxWidth={620}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h3 style={{ margin: 0 }}>{mode === "new" ? t.newVisit : mode === "complete" ? t.record : t.edit}</h3>

        {mode === "new" && (
          <fieldset style={{ border: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t.person}</legend>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {["member", "family", "guest"].map((k) => (
                <label key={k} className="cb"><input type="radio" name="targetKind" checked={f.targetKind === k} onChange={() => set({ targetKind: k })} /> {t.targetKinds[k]}</label>
              ))}
            </div>
            {f.targetKind === "member" && (
              <SearchSelect value={f.memberId} onSelect={(id) => set({ memberId: id })} items={members} getId={(m) => m.id} getLabel={memberLabel} placeholder={t.searchMember} />
            )}
            {f.targetKind === "family" && (
              <SearchSelect value={f.familyId} onSelect={pickFamily} items={families} getId={(x) => x.id} getLabel={(x) => x.name} placeholder={t.searchFamily} />
            )}
            {f.targetKind === "guest" && (
              <>
                <label style={field}>{t.guestName}<input value={f.targetName} onChange={(e) => set({ targetName: e.target.value })} required maxLength={120} /></label>
                <label style={field}>{t.guestPhone}<input value={f.guestPhone} onChange={(e) => set({ guestPhone: e.target.value })} maxLength={40} inputMode="tel" /></label>
                <label style={field}>{t.guestAddress}<input value={f.guestAddress} onChange={(e) => set({ guestAddress: e.target.value })} maxLength={300} /></label>
                <label style={field}>{t.ga}
                  <select value={f.gaId} onChange={(e) => set({ gaId: e.target.value, church: gas.find((g) => g.id === e.target.value)?.church || f.church })}>
                    {(isPastor || isAdmin) && <option value="">{t.noGa}</option>}
                    {myGas.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </label>
              </>
            )}
          </fieldset>
        )}

        {mode === "new" && (
          <fieldset style={{ border: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
            <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t.kind}</legend>
            {gaChoice ? (
              <>
                <label className="cb"><input type="radio" name="kind" aria-label={t.kindsLong.ga} checked={f.kind === "ga"} onChange={() => set({ kind: "ga", joint: false })} /> {t.kindsLong.ga}</label>
                <label className="cb"><input type="radio" name="kind" aria-label={t.requestPastoral} checked={f.kind === "pastoral"} onChange={() => set({ kind: "pastoral", joint: true, done: false })} /> {t.requestPastoral}</label>
              </>
            ) : (
              ["pastoral", "ga"].map((k) => (
                <label key={k} className="cb"><input type="radio" name="kind" aria-label={t.kindsLong[k]} checked={f.kind === k} onChange={() => set({ kind: k })} /> {t.kindsLong[k]}</label>
              ))
            )}
          </fieldset>
        )}

        {!(gaChoice && f.kind === "pastoral") && (
          <label className="cb"><input type="checkbox" checked={f.joint} onChange={(e) => set({ joint: e.target.checked })} /> {f.kind === "pastoral" ? t.jointPastoral : t.jointGa}</label>
        )}

        <label style={field}>{t.reason}
          <select value={f.reason} onChange={(e) => set({ reason: e.target.value })}>
            {VISIT_REASONS.map((r) => <option key={r} value={r}>{t.reasons[r]}</option>)}
          </select>
        </label>

        {mode === "new" && !(gaChoice && f.kind === "pastoral") && (
          <div style={{ display: "flex", gap: 12 }}>
            <label className="cb"><input type="radio" name="done" checked={!f.done} onChange={() => set({ done: false })} /> {t.isRequest}</label>
            <label className="cb"><input type="radio" name="done" checked={f.done} onChange={() => set({ done: true })} /> {t.alreadyDone}</label>
          </div>
        )}

        {!f.done && (
          <>
            <label style={field}>{t.requestNote}<textarea value={f.requestNote} onChange={(e) => set({ requestNote: e.target.value })} maxLength={2000} rows={3} /></label>
            {mode === "new" && <label style={field}>{t.scheduledFor}<input type="date" value={f.scheduledFor} onChange={(e) => set({ scheduledFor: e.target.value })} /></label>}
          </>
        )}

        {f.done && (
          <>
            <label style={field}>{t.visitedOn}<input type="date" value={f.visitedOn} max={today()} onChange={(e) => set({ visitedOn: e.target.value })} required /></label>
            <div style={field}>
              <span>{t.leader} *</span>
              <SearchSelect value={f.leaderMemberId} onSelect={(id) => set({ leaderMemberId: id })} items={members} getId={(m) => m.id} getLabel={memberLabel} placeholder={t.searchMember} />
              <small style={{ color: "var(--muted)" }}>{t.leaderHelp}</small>
            </div>
            <div style={field}>
              <span>{t.team}</span>
              <SearchSelect value="" onSelect={(id) => { const m = members.find((x) => x.id === id); if (m && !f.visitors.some((v) => v.memberId === id)) set({ visitors: [...f.visitors, { memberId: m.id, name: m.name }] }); }} items={members} getId={(m) => m.id} getLabel={memberLabel} placeholder={t.searchMember} />
              <div style={{ display: "flex", gap: 6 }}>
                <input value={freeName} onChange={(e) => setFreeName(e.target.value)} placeholder={t.guestName} maxLength={120} />
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => { if (freeName.trim()) { set({ visitors: [...f.visitors, { name: freeName.trim() }] }); setFreeName(""); } }}>{t.addFreeName}</button>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {f.visitors.map((v, i) => (
                  <span key={`${v.memberId || v.name}-${i}`} className="badge badge-gray">
                    {v.name} <button type="button" aria-label="×" onClick={() => set({ visitors: f.visitors.filter((_, j) => j !== i) })} style={{ all: "unset", cursor: "pointer", marginLeft: 4 }}>×</button>
                  </span>
                ))}
              </div>
            </div>
            {familyMembers.length > 0 && (
              <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
                <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t.present}</legend>
                {familyMembers.map((m) => (
                  <label key={m.id} className="cb" style={{ display: "block" }}>
                    <input type="checkbox" checked={f.presentMemberIds.includes(m.id)} onChange={(e) => set({ presentMemberIds: e.target.checked ? [...f.presentMemberIds, m.id] : f.presentMemberIds.filter((x) => x !== m.id) })} /> {m.name}
                  </label>
                ))}
              </fieldset>
            )}
            <label style={field}>{t.notes}<textarea value={f.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={4000} rows={4} /><small style={{ color: "var(--muted)" }}>{t.notesHelp}</small></label>
            <label className="cb"><input type="checkbox" checked={f.followUp} onChange={(e) => set({ followUp: e.target.checked })} /> {t.needsFollowUp}</label>
            {f.followUp && <label style={field}>{t.followUpOn}<input type="date" value={f.followUpOn} min={today()} onChange={(e) => set({ followUpOn: e.target.value })} required /></label>}
          </>
        )}

        {(f.joint || f.kind === "pastoral") && (isPastor || isAdmin || profile.roles.includes("ga_leader")) && (
          <label className="cb"><input type="checkbox" checked={f.secretaryCanSee} onChange={(e) => set({ secretaryCanSee: e.target.checked })} /> {t.secretaryCanSee}</label>
        )}

        {err && <div role="alert" style={{ color: "var(--danger)", fontSize: 13 }}>{err}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t.cancel}</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !allowed || (f.done && !f.leaderMemberId)}>{saving ? t.saving : t.save}</button>
        </div>
      </form>
    </Modal>
  );
}
