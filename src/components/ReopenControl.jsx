import { useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { PAUSE_FULL, PAUSE_WAITLIST } from "@/lib/pause";

// "Reabrir Inscrições" for an event whose registrations were closed ("Encerrar Inscrições").
// Three ways back: paused with nobody registering, paused with new people going to the
// waitlist, or fully open. Either way the unpaid people the closing moved to the waitlist
// go back to the main list as pending.
export default function ReopenControl({ event, onReopen, lang }) {
  const en = lang === "en";
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!event || !event.registrations_locked || !onReopen) return null;

  const run = async (target) => {
    setBusy(true);
    try {
      await onReopen(target);
    } finally {
      setBusy(false);
      setChoosing(false);
    }
  };

  if (!choosing) {
    return (
      <button className="btn btn-sm btn-ghost" onClick={() => setChoosing(true)}>
        <RotateCcw size={14} aria-hidden="true" /> {en ? "Reopen registrations" : "Reabrir Inscrições"}
      </button>
    );
  }
  return (
    <div role="group" aria-label={en ? "Reopen registrations" : "Reabrir inscrições"} style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
        <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => run(PAUSE_FULL)}
          title={en ? "Back to paused: nobody can register, not even to the waitlist" : "Volta para pausadas: ninguém se inscreve, nem na lista de espera"}>
          <Pause size={14} aria-hidden="true" /> {en ? "Paused" : "Pausadas"}
        </button>
        <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => run(PAUSE_WAITLIST)}
          title={en ? "Back to paused: new registrations go to the waitlist" : "Volta para pausadas: novas inscrições vão para a lista de espera"}>
          <Pause size={14} aria-hidden="true" /> {en ? "Paused with waitlist" : "Pausadas com lista de espera"}
        </button>
        <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => run("open")}
          title={en ? "Registrations open again; the waitlist moves into free spots" : "Inscrições abertas de novo; a lista de espera passa para as vagas livres"}>
          <Play size={14} aria-hidden="true" /> {en ? "Open" : "Abertas"}
        </button>
        <button className="btn btn-sm btn-tertiary" disabled={busy} onClick={() => setChoosing(false)}>
          {en ? "Cancel" : "Cancelar"}
        </button>
      </div>
      <span style={{ fontSize: 12, color: "var(--text-secondary)", maxWidth: 420, textAlign: "right" }}>
        {en
          ? "Pending people moved to the waitlist when registrations closed go back to the main list as pending."
          : "Os pendentes que foram para a lista de espera no encerramento voltam para a lista principal como pendentes."}
      </span>
    </div>
  );
}
