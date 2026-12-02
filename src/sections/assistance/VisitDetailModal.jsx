import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { STRINGS, fill } from "@/i18n/strings";
import { useAppDataContext } from "@/context/AppDataContext";
import { visitHistory } from "@/lib/visitsApi";

const fmt = (d, lang) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(lang === "en" ? "en-US" : "pt-BR") : "—");

export default function VisitDetailModal({ lang, visit: v, onClose }) {
  const t = STRINGS[lang === "en" ? "en" : "pt"].visits;
  const { members = [], gas = [] } = useAppDataContext() || {};
  const memberId = v.memberId;
  const familyId = v.familyId;
  const hasPerson = !!(memberId || familyId); // a newcomer has no history to look up
  const [history, setHistory] = useState(hasPerson ? null : []);
  useEffect(() => {
    if (!memberId && !familyId) return;
    const who = memberId ? { memberId } : { familyId };
    let off = false;
    visitHistory(who).then((list) => { if (!off) setHistory(list.filter((x) => x.id !== v.id)); }).catch(() => { if (!off) setHistory([]); });
    return () => { off = true; };
  }, [memberId, familyId, v.id]);
  const nameOf = (id) => members.find((m) => m.id === id)?.name || id;
  const row = (label, value) => value ? <div style={{ display: "flex", gap: 12 }}><span style={{ minWidth: 120, color: "var(--muted)", fontSize: 12, textTransform: "uppercase" }}>{label}</span><span>{value}</span></div> : null;
  return (
    <Modal onClose={onClose} maxWidth={620}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h3 style={{ margin: 0 }}>{v.targetName}</h3>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <span className="badge badge-gray">{t.kindsLong[v.kind]}{v.joint ? ` · ${v.kind === "pastoral" ? t.withGa : t.withPastor}` : ""}</span>
          <span className="badge badge-gray">{t.reasons[v.reason]}</span>
          <span className="badge badge-gray">{t.statuses[v.status]}</span>
        </div>
        {row(t.leader, v.leaderName)}
        {row(t.visitedOn, v.visitedOn && fmt(v.visitedOn, lang))}
        {row(t.scheduledFor, v.scheduledFor && fmt(v.scheduledFor, lang))}
        {row(t.ga, gas.find((g) => g.id === v.gaId)?.name)}
        {row(t.present, v.presentMemberIds.map(nameOf).join(", "))}
        {row(t.team, v.visitors.map((x) => x.name).join(", "))}
        {row(t.guestPhone, v.guestPhone)}
        {row(t.guestAddress, v.guestAddress)}
        {row(t.requestNote, v.requestNote)}
        {row(t.notes, v.notes)}
        {v.redacted && <div style={{ fontSize: 12, color: "var(--muted)" }}>{t.redacted}</div>}
        <h4 style={{ margin: "12px 0 0" }}>{t.history}</h4>
        {history === null ? <div style={{ color: "var(--muted)" }}>…</div> : history.length === 0 ? <div style={{ color: "var(--muted)" }}>{t.noHistory}</div> : (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {history.map((h) => (
              <li key={h.id}>{h.status === "done" ? fill(t.visitedOnLabel, { date: fmt(h.visitedOn, lang) }) : t.statuses[h.status]} · {t.kinds[h.kind]} · {t.reasons[h.reason]}{h.leaderName ? ` · ${h.leaderName}` : ""}</li>
            ))}
          </ul>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end" }}><button className="btn btn-ghost" onClick={onClose}>{t.close}</button></div>
      </div>
    </Modal>
  );
}
