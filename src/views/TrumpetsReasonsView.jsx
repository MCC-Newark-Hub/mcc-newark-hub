import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { UserPlus } from "lucide-react";
import ICMLogo from "@/components/ICMLogo";
import ReasonsMarkdown from "@/components/ReasonsMarkdown";
import { STRINGS } from "@/i18n/strings";
import { fetchPublicReasons } from "@/lib/trumpetsApi";
import TrumpetsSheetButton from "@/sections/assistance/TrumpetsSheetButton";

const CSS = `
.trv-page{min-height:100vh;box-sizing:border-box;background:linear-gradient(160deg,var(--icm-crimson-deep,#8B0000) 0%,var(--icm-crimson,#b41926) 50%,var(--icm-navy-deep,#03223f) 100%);display:flex;justify-content:center;padding:24px 16px}
.trv-card{background:var(--card);color:var(--text);border-radius:20px;width:100%;max-width:560px;align-self:flex-start;padding:24px 20px;box-shadow:0 24px 64px rgba(3,34,63,.4)}
.trv-head{text-align:center;position:relative;margin-bottom:16px}
.trv-head h1{font-family:'Lora',Georgia,serif;font-size:24px;margin:6px 0 2px;line-height:1.2}
.trv-box{background:var(--bg);border-radius:14px;padding:16px;margin-bottom:14px}
.trv-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.trv-actions .btn{min-height:44px}
.trv-note{text-align:center;color:var(--muted);font-size:15px;padding:24px 0}
`;

// Public page of the year's Trombetas motivos (/trombetas/motivos): read them and download them as an image. Linked
// from the members' page; the big-screen panel shows only numbers. No sign-in, outside PublicLayout.
export default function TrumpetsReasonsView({ lang, setLang }) {
  const en = lang === "en";
  const t = STRINGS[en ? "en" : "pt"].tf;
  const s = t.self;
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetchPublicReasons().then(setData).catch(() => setFailed(true));
  }, []);

  const text = data ? (en && data.reasonsEn) || data.reasons : "";
  const title = data ? `${t.title} ${data.year}` : t.title;

  return (
    <div className="trv-page">
      <style>{CSS}</style>
      <main className="trv-card">
        <header className="trv-head">
          {setLang && (
            <button onClick={() => setLang(en ? "pt" : "en")} className="lang-btn" style={{ position: "absolute", right: 0, top: 0 }}>{en ? "PT" : "EN"}</button>
          )}
          <ICMLogo height={52} />
          <p style={{ margin: "8px 0 0", fontSize: 12, fontWeight: 700, letterSpacing: "0.12em" }}>IGREJA CRISTÃ MARANATA</p>
          <h1>{title}</h1>
          <div style={{ fontSize: 15, color: "var(--text-secondary)" }}>{s.reasonsSubtitle}</div>
        </header>

        {!data && !failed && <p className="trv-note">{t.loading}</p>}
        {failed && <p className="trv-note">{s.errors.load}</p>}
        {data && !text.trim() && <p className="trv-note">{s.reasonsNone}</p>}
        {data && text.trim() && (
          <div className="trv-box">
            <ReasonsMarkdown reasons={text.split("\n")} color="var(--text)" headingColor="var(--text)" fontSize={16} />
          </div>
        )}
        <div className="trv-actions">
          {data && text.trim() && (
            <TrumpetsSheetButton tt={t} label={t.downloadReasons} className="btn btn-primary" filename={`trombetas-motivos-${data.year}`} title={title} reasonsText={text} rows={[]} />
          )}
          <Link to="/trombetas/convidar" className="btn btn-ghost" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
            <UserPlus size={16} /> {s.goAdd}
          </Link>
        </div>
      </main>
    </div>
  );
}
