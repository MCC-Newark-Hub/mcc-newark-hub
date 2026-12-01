// Dev-only style sampler (/dev/ui). Shows every shared visual piece on one page so a
// look-and-feel change can be reviewed (and screenshotted) without opening screens that
// hold real member data. App.jsx only registers the route when import.meta.env.DEV is
// true, so production builds drop this file. The sampler's own headings are developer
// tooling and stay English; every sample inside uses the app's real PT/EN strings.
import { useState } from "react";
import { Plus, Download, Trash2, MoreHorizontal, Search } from "lucide-react";
import { useT } from "@/i18n/strings";
import StatusBadge from "@/components/StatusBadge";
import ViewToggle from "@/components/ViewToggle";

const SAMPLE_EVENT = { fees: { Adulto: 50, Criança: 0 } };
const SAMPLE_REGS = [
  { id: 1, regNumber: 12, memberName: "Maria Exemplo", role: "Obreiro", category: "Adulto", church: "Newark, NJ", paid: true },
  { id: 2, regNumber: 13, memberName: "João Exemplo", role: "Diácono", category: "Adulto", church: "New York, NY" },
  { id: 3, regNumber: 14, memberName: "Ana Exemplo", role: "", category: "Criança", church: "Newark, NJ", exempt: true },
  { id: 4, regNumber: 15, memberName: "Pedro Exemplo", role: "Obreiro", category: "Adulto", church: "Philadelphia, PA", waitlisted: true },
  { id: 5, regNumber: 16, memberName: "Lucas Exemplo", role: "", category: "Jovem", church: "Newark, NJ", excedente: true },
  { id: 6, regNumber: 17, memberName: "Rita Exemplo", role: "Obreiro", category: "Adulto", church: "Newark, NJ", cancelled: true },
];

function Section({ title, children }) {
  return (
    <section style={{ marginBottom: 32 }}>
      <h2 className="section-title" style={{ fontSize: 18, marginBottom: 12 }}>{title}</h2>
      {children}
    </section>
  );
}

const row = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 };

export default function UiSampler({ lang, setLang }) {
  const t = useT();
  const [theme, setTheme] = useState("light");
  const [tab, setTab] = useState("all");
  const [view, setView] = useState("table");

  return (
    <div data-theme={theme} style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--text)" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "24px 16px 64px" }}>
        <div className="page-head" style={{ marginBottom: 24 }}>
          <div>
            <h1 className="section-title">UI sampler</h1>
            <p className="section-sub" style={{ marginBottom: 0 }}>Shared classes and components, as the app renders them.</p>
          </div>
          <div className="page-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLang(lang === "pt" ? "en" : "pt")}>
              {lang === "pt" ? "EN" : "PT"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
              {theme === "light" ? "Dark" : "Light"}
            </button>
          </div>
        </div>

        <Section title="Buttons">
          <div style={row}>
            <button type="button" className="btn btn-primary"><Plus size={16} aria-hidden="true" /> {t.save}</button>
            <button type="button" className="btn btn-accent">{t.save}</button>
            <button type="button" className="btn btn-ghost"><Download size={16} aria-hidden="true" /> CSV</button>
            <button type="button" className="btn btn-ok">{t.paid}</button>
            <button type="button" className="btn btn-warn">{t.pending}</button>
            <button type="button" className="btn btn-danger"><Trash2 size={16} aria-hidden="true" /> {t.cancel}</button>
            <button type="button" className="btn btn-secondary">{t.edit}</button>
            <button type="button" className="btn btn-tertiary">{t.cancel}</button>
            <button type="button" className="btn btn-danger-solid">{t.cancel}</button>
            <button type="button" className="btn btn-primary is-loading" disabled>{t.save}</button>
            <button type="button" className="btn btn-primary" disabled>{t.save}</button>
            <button type="button" className="btn btn-ghost" disabled>{t.cancel}</button>
          </div>
          <div style={row}>
            <button type="button" className="btn btn-primary btn-sm">{t.save}</button>
            <button type="button" className="btn btn-ghost btn-sm"><MoreHorizontal size={14} aria-hidden="true" /> {t.edit}</button>
            <button type="button" className="btn btn-danger btn-sm">{t.cancel}</button>
            <button type="button" className="btn btn-primary btn-xs">{t.save}</button>
            <button type="button" className="btn btn-ghost btn-xs">{t.edit}</button>
            <button type="button" className="link-btn">{t.edit}</button>
            <button type="button" className="icon-btn" aria-label={t.edit}><Trash2 size={16} aria-hidden="true" /></button>
          </div>
          <div style={row}>
            {/* Emoji-in-button, as several screens still do */}
            <button type="button" className="btn btn-ghost btn-sm">🎫 CSV</button>
            <button type="button" className="btn btn-ghost btn-sm">🗑 {t.cancel}</button>
          </div>
        </Section>

        <Section title="Badges and status">
          <div style={row}>
            {["ok", "warn", "danger", "info", "neutral"].map((c) => (
              <span key={c} className={`badge badge-${c} has-dot`}>{c}</span>
            ))}
            {["ok", "warn", "danger", "info", "neutral"].map((c) => (
              <span key={c} className={`badge badge-${c}`}>12</span>
            ))}
          </div>
          <div style={row}>
            <span className="tag">Adulto</span>
            <span className="tag">Obreiro</span>
            <span className="tag">English</span>
            <span className="badge tag">Diácono</span>
          </div>
          <div style={row}>
            {SAMPLE_REGS.map((r) => <StatusBadge key={r.id} r={r} event={SAMPLE_EVENT} />)}
          </div>
        </Section>

        <Section title="Labels and inputs">
          <div className="card" style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
            <div>
              <label htmlFor="s-name">{t.church}</label>
              <input id="s-name" placeholder="Newark, NJ" />
            </div>
            <div>
              <label htmlFor="s-cat">{t.category}</label>
              <select id="s-cat" defaultValue="Adulto"><option>Adulto</option><option>Jovem</option><option>Criança</option></select>
            </div>
            <div>
              <label htmlFor="s-search">{t.viewTable}</label>
              <div style={{ position: "relative" }}>
                <Search size={16} aria-hidden="true" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                <input id="s-search" style={{ paddingLeft: 32 }} placeholder="…" />
              </div>
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="s-notes">{t.edit}</label>
              <textarea id="s-notes" rows={2} />
            </div>
          </div>
        </Section>

        <Section title="Tabs and toggles">
          <div className="tab-bar" style={{ marginBottom: 12 }}>
            {[["all", "Todos"], ["paid", t.paid], ["pending", t.pending], ["exempt", t.exempt], ["cancelled", t.cancelled]].map(([id, label]) => (
              <button key={id} type="button" className={`tab${tab === id ? " active" : ""}`} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          <ViewToggle mode={view} onChange={setView} />
        </Section>

        <Section title="Cards">
          <div className="stat-grid-3" style={{ marginBottom: 12 }}>
            <div className="stat-card"><div style={{ fontSize: 28, fontWeight: 800 }}>230</div><div className="section-sub" style={{ margin: 0 }}>{t.paid}</div></div>
            <div className="stat-card"><div style={{ fontSize: 28, fontWeight: 800 }}>43</div><div className="section-sub" style={{ margin: 0 }}>{t.pending}</div></div>
            <div className="stat-card"><div style={{ fontSize: 28, fontWeight: 800 }}>4</div><div className="section-sub" style={{ margin: 0 }}>{t.excedente}</div></div>
          </div>
          <div className="card">
            <h3 style={{ fontFamily: "'Lora',serif", fontSize: 18, marginBottom: 8 }}>Maria Exemplo</h3>
            <p className="section-sub" style={{ marginBottom: 8 }}>Newark, NJ · {t.category}: Adulto</p>
            <div style={row}>
              <span className="tag">Adulto</span>
              <span className="tag">Obreiro</span>
              <StatusBadge r={SAMPLE_REGS[0]} event={SAMPLE_EVENT} />
            </div>
          </div>
        </Section>

        <Section title="Table">
          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>#</th><th>{t.status ?? "Status"}</th><th>Nome</th><th>{t.role}</th><th>{t.category}</th><th>{t.church}</th><th /></tr></thead>
                <tbody>
                  {SAMPLE_REGS.map((r) => (
                    <tr key={r.id}>
                      <td>{r.regNumber}</td>
                      <td><StatusBadge r={r} event={SAMPLE_EVENT} /></td>
                      <td style={{ fontWeight: 600 }}>{r.memberName}</td>
                      <td>{r.role || "—"}</td>
                      <td><span className="tag">{r.category}</span></td>
                      <td>{r.church}</td>
                      <td><button type="button" className="btn btn-ghost btn-xs">{t.edit}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Section>

        <Section title="Notices">
          {[["ok", t.paid], ["warn", t.pending], ["danger", t.cancelled]].map(([tone, text]) => (
            <div key={tone} style={{ background: `var(--${tone}-bg)`, color: `var(--${tone}-fg)`, borderRadius: "var(--r)", padding: "12px 16px", marginBottom: 8, fontSize: 14 }}>
              {text}
            </div>
          ))}
        </Section>
      </div>
    </div>
  );
}
