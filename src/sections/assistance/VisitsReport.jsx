import { useEffect, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { STRINGS } from "@/i18n/strings";
import { reportCsvRows } from "@/lib/visits";
import { visitReport } from "@/lib/visitsApi";
import { toCsv, downloadCsvFile } from "@/lib/csv";

const iso = (d) => d.toISOString().slice(0, 10);
const startOfMonth = () => { const d = new Date(); return iso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1))); };

export default function VisitsReport({ lang }) {
  const t = STRINGS[lang === "en" ? "en" : "pt"].visits;
  const [from, setFrom] = useState(startOfMonth());
  const [to, setTo] = useState(iso(new Date()));
  const [report, setReport] = useState(null);
  useEffect(() => {
    let off = false;
    if (from && to && from <= to) visitReport(from, to).then((r) => { if (!off) setReport(r); }).catch(() => { if (!off) setReport({ churches: [], leaders: [] }); });
    return () => { off = true; };
  }, [from, to]);
  const cell = { padding: "6px 8px", borderBottom: "1px solid var(--border)", textAlign: "right" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <label>{t.from}<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>{t.to}<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="btn btn-sm btn-ghost" disabled={!report} onClick={() => downloadCsvFile(`visitas-${from}-${to}.csv`, toCsv(reportCsvRows(report, t.csv)))}>
          <FileSpreadsheet size={14} /> {t.downloadCsv}
        </button>
      </div>
      <h4 style={{ margin: 0 }}>{t.reportTitle}</h4>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
          <thead><tr>{[t.csv.church, t.csv.ga, t.csv.done, t.csv.open, t.csv.canceled, t.csv.pastoral, t.csv.gaKind, t.csv.away, t.csv.sick, t.csv.newcomer, t.csv.routine].map((h) => <th key={h} style={{ ...cell, textAlign: "left" }}>{h}</th>)}</tr></thead>
          <tbody>
            {(report?.churches || []).flatMap((c) => c.gas.map((g) => (
              <tr key={`${c.church}-${g.gaId || ""}`}>
                <td style={{ ...cell, textAlign: "left" }}>{c.church}</td>
                <td style={{ ...cell, textAlign: "left" }}>{g.gaId ? g.name : t.noGa}</td>
                {[g.done, g.open, g.canceled, g.byKind.pastoral, g.byKind.ga, g.byReason.away, g.byReason.sick, g.byReason.newcomer, g.byReason.routine].map((n, i) => <td key={i} style={cell}>{n}</td>)}
              </tr>
            )))}
          </tbody>
        </table>
      </div>
      {(report?.leaders || []).length > 0 && (
        <>
          <h4 style={{ margin: 0 }}>{t.perLeader}</h4>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{report.leaders.map((l) => <li key={l.name}>{l.name}: {l.done}</li>)}</ul>
        </>
      )}
    </div>
  );
}
