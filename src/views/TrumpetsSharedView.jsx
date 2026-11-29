import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Search } from "lucide-react";
import ICMLogo from "@/components/ICMLogo";
import { STRINGS, fill } from "@/i18n/strings";
import { fetchSharedList } from "@/lib/trumpetsApi";
import { groupByInviter, matchesShared, statusCounts, LIST_ORDERS, isListOrder } from "@/lib/trumpets";

const REFRESH_MS = 60000;
const VIEW_KEY = "mcc_tf_shared_view";
// "inviter" was the old saved value (one grouping, most first)
const readView = () => {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === "inviter" ? "most" : isListOrder(v) ? v : "name";
  } catch { return "name"; }
};
const writeView = (v) => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ } };

const CSS = `
.tsv-page{min-height:100vh;box-sizing:border-box;background:linear-gradient(160deg,var(--icm-crimson-deep,#8B0000) 0%,var(--icm-crimson,#b41926) 50%,var(--icm-navy-deep,#03223f) 100%);display:flex;justify-content:center;padding:24px 16px}
.tsv-card{background:var(--card);color:var(--text);border-radius:20px;width:100%;max-width:720px;align-self:flex-start;padding:24px 20px;box-shadow:0 24px 64px rgba(3,34,63,.4)}
.tsv-head{text-align:center;position:relative;margin-bottom:16px}
.tsv-head h1{font-family:'Lora',Georgia,serif;font-size:24px;margin:6px 0 2px;line-height:1.2}
.tsv-sub{font-size:15px;font-weight:600;color:var(--text-secondary)}
.tsv-stats{display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin:12px 0 16px}
.tsv-stat{background:var(--bg);border-radius:12px;padding:8px 14px;font-size:14px;color:var(--text-secondary)}
.tsv-stat b{font-family:'Montserrat',sans-serif;font-size:20px;color:var(--text);margin-right:4px}
.tsv-tools{display:flex;flex-direction:column;gap:10px;margin-bottom:14px;position:sticky;top:0;background:var(--card);padding:8px 0;z-index:1}
.tsv-search{position:relative}
.tsv-search svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--muted)}
.tsv-search input{width:100%;box-sizing:border-box;padding:12px 14px 12px 38px;font-size:16px;border-radius:12px;border:1px solid var(--border);background:var(--bg);color:var(--text)}
.tsv-order{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:700;color:var(--text-secondary)}
.tsv-order select{flex:1;min-height:44px;padding:8px 12px;font-size:16px;border-radius:12px;border:1px solid var(--border);background:var(--bg);color:var(--text)}
.tsv-group{margin-bottom:18px}
.tsv-group h2{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:15px;margin:0 0 6px;padding-bottom:6px;border-bottom:2px solid var(--border)}
.tsv-group h2 span{font-family:'Montserrat',sans-serif;font-size:13px;color:var(--muted);white-space:nowrap}
.tsv-list{list-style:none;margin:0;padding:0}
.tsv-list li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 2px;border-bottom:1px solid var(--border);font-size:16px}
.tsv-list li:last-child{border-bottom:0}
.tsv-name{font-weight:600;min-width:0;overflow-wrap:anywhere}
.tsv-by{font-size:13px;color:var(--text-secondary);font-weight:400;display:block;margin-top:2px}
.tsv-st{display:inline-flex;align-items:center;flex-shrink:0;font-size:12px;font-weight:700;padding:3px 9px;border-radius:99px}
.tsv-st.confirmed{background:#dbeafe;color:#1e40af}
.tsv-st.in_person{background:var(--ok-bg);color:var(--ok-fg)}
.tsv-st.online,.tsv-st.zoom,.tsv-st.youtube{background:#fef3c7;color:#92400e}
[data-theme="dark"] .tsv-st.confirmed{background:#0a2e4a;color:#7db8e8}
[data-theme="dark"] .tsv-st.online,[data-theme="dark"] .tsv-st.zoom,[data-theme="dark"] .tsv-st.youtube{background:#2e1e04;color:#fbbf24}
.tsv-note{text-align:center;color:var(--muted);font-size:14px;padding:28px 0}
.tsv-foot{text-align:center;font-size:12px;color:var(--muted);margin-top:16px}
`;

// Public page of a GA's shareable link (/trombetas/:token, migration 057): the guest names, who invited each one and
// their status — never phones or e-mails. A–Z (default) or grouped by inviter (most first, fewest first or A–Z), with a search. Refreshes every minute and
// when the phone wakes up. Outside PublicLayout, so it stays open in maintenance mode.
export default function TrumpetsSharedView({ lang, setLang }) {
  const { token } = useParams();
  const tt = STRINGS[lang === "en" ? "en" : "pt"].tf;
  const [state, setState] = useState({ status: "loading", list: null });
  const [query, setQuery] = useState("");
  const [view, setView] = useState(readView);

  const load = useCallback(async () => {
    try {
      const list = await fetchSharedList(token);
      setState({ status: "ok", list });
    } catch (e) {
      // keep showing the last list on a network hiccup; a link that was turned off says so
      setState((prev) => (e.message === "link_not_found" ? { status: "gone", list: null } : prev.list ? prev : { status: "error", list: null }));
    }
  }, [token]);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onShow); };
  }, [load]);

  const pickView = (v) => { setView(v); writeView(v); };
  const list = state.list;
  const shown = list ? list.guests.filter((g) => matchesShared(g, query)) : [];
  const split = statusCounts(list?.guests || []);
  const nameRow = (g, withBy) => (
    <li key={`${g.name}|${g.invitedBy}`}>
      <span className="tsv-name">{g.name}{withBy && <span className="tsv-by">{g.invitedBy ? fill(tt.sharedInvitedBy, { name: g.invitedBy }) : tt.sharedNoInviter}</span>}</span>
      {g.status && g.status !== "invited" && <span className={`tsv-st ${g.status}`}>{tt.statuses[g.status]}</span>}
    </li>
  );

  return (
    <div className="tsv-page">
      <style>{CSS}</style>
      <main className="tsv-card">
        <header className="tsv-head">
          {setLang && (
            <button onClick={() => setLang(lang === "en" ? "pt" : "en")} className="lang-btn" style={{ position: "absolute", right: 0, top: 0 }}>
              {lang === "en" ? "PT" : "EN"}
            </button>
          )}
          <ICMLogo height={52} />
          <p style={{ margin: "8px 0 0", fontSize: 12, fontWeight: 700, letterSpacing: "0.12em" }}>IGREJA CRISTÃ MARANATA</p>
          <h1>{list ? `${tt.title} ${list.year}` : tt.title}</h1>
          {list && <div className="tsv-sub">{list.ga}</div>}
        </header>

        {state.status === "loading" && <p className="tsv-note">{tt.loading}</p>}
        {state.status === "gone" && <p className="tsv-note">{tt.sharedGone}</p>}
        {state.status === "error" && <p className="tsv-note">{tt.sharedError}</p>}

        {list && (
          <>
            <div className="tsv-stats">
              <div className="tsv-stat"><b>{list.guests.length}</b>{tt.sharedGuests}</div>
              <div className="tsv-stat"><b>{split.confirmed}</b>{tt.statusesPlural.confirmed}</div>
              <div className="tsv-stat"><b>{split.in_person}</b>{tt.statusesPlural.in_person}</div>
              <div className="tsv-stat"><b>{split.online}</b>{tt.sharedOnline}</div>
            </div>

            <div className="tsv-tools">
              <div className="tsv-search">
                <Search size={18} aria-hidden="true" />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tt.sharedSearchShort} aria-label={tt.sharedSearch} />
              </div>
              <label className="tsv-order">
                {tt.listOrderLabel}
                <select value={view} onChange={(e) => pickView(e.target.value)}>
                  {LIST_ORDERS.map((o) => <option key={o} value={o}>{tt.listOrders[o]}</option>)}
                </select>
              </label>
            </div>

            {!list.guests.length ? (
              <p className="tsv-note">{tt.empty}</p>
            ) : !shown.length ? (
              <p className="tsv-note">{tt.sharedNoMatch}</p>
            ) : view !== "name" ? (
              groupByInviter(shown, view).map((grp) => (
                <section className="tsv-group" key={grp.inviter || "-"}>
                  <h2>{grp.inviter || tt.sharedNoInviter}<span>{fill(grp.guests.length === 1 ? tt.sharedOneGuest : tt.sharedNGuests, { n: grp.guests.length })}</span></h2>
                  <ul className="tsv-list">{grp.guests.map((g) => nameRow(g, false))}</ul>
                </section>
              ))
            ) : (
              <ul className="tsv-list">{shown.map((g) => nameRow(g, true))}</ul>
            )}
            <p className="tsv-foot">{tt.sharedFoot}</p>
          </>
        )}
      </main>
    </div>
  );
}
