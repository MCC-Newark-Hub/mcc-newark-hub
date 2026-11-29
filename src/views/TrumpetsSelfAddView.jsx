import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Trash2, CheckCircle2, BookOpen } from "lucide-react";
import ICMLogo from "@/components/ICMLogo";
import { STRINGS, fill } from "@/i18n/strings";
import { cityOf, SELF_MAX, isAttendedStatus } from "@/lib/trumpets";
import { fetchSelfInfo, searchSelfMembers, pickSelfMember, submitSelfGuests, listSelfGuests, reportSelfPresence } from "@/lib/trumpetsApi";

const CHURCH_KEY = "mcc_tf_self_church";
const readText = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const writeText = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* private mode */ } };
const EMPTY_ROW = () => ({ name: "", phone: "", email: "" });

const CSS = `
.tsa-page{min-height:100vh;box-sizing:border-box;background:linear-gradient(160deg,var(--icm-crimson-deep,#8B0000) 0%,var(--icm-crimson,#b41926) 50%,var(--icm-navy-deep,#03223f) 100%);display:flex;justify-content:center;padding:24px 16px}
.tsa-card{background:var(--card);color:var(--text);border-radius:20px;width:100%;max-width:560px;align-self:flex-start;padding:24px 20px;box-shadow:0 24px 64px rgba(3,34,63,.4)}
.tsa-head{text-align:center;position:relative;margin-bottom:16px}
.tsa-head h1{font-family:'Lora',Georgia,serif;font-size:24px;margin:6px 0 2px;line-height:1.2}
.tsa-sub{font-size:15px;color:var(--text-secondary)}
.tsa-box{background:var(--bg);border-radius:14px;padding:14px;margin-bottom:14px}
.tsa-label{display:block;font-size:14px;font-weight:700;margin-bottom:6px}
.tsa-input{width:100%;box-sizing:border-box;min-height:44px;padding:10px 12px;font-size:16px;border-radius:10px;border:1px solid var(--border);background:var(--card);color:var(--text)}
.tsa-matches{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.tsa-matches button{min-height:44px;text-align:left;padding:10px 12px;font-size:16px;border-radius:10px;border:1px solid var(--border);background:var(--card);color:var(--text);cursor:pointer}
.tsa-who{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;font-size:15px}
.tsa-who dt{color:var(--text-secondary)}
.tsa-who dd{margin:0;font-weight:700}
.tsa-row{display:flex;flex-direction:column;gap:6px;padding:10px 0;border-bottom:1px solid var(--border)}
.tsa-row:last-child{border-bottom:0}
.tsa-row-head{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:800;color:var(--text-secondary)}
.tsa-pair{display:grid;grid-template-columns:1fr 1fr;gap:6px}
@media (max-width:480px){.tsa-pair{grid-template-columns:1fr}}
.tsa-btn{min-height:48px;width:100%;font-size:16px}
.tsa-alert{color:var(--danger);font-weight:700;font-size:14px;margin:8px 0}
.tsa-note{text-align:center;color:var(--muted);font-size:15px;padding:24px 0}
.tsa-done{text-align:center;padding:12px 0}
.tsa-done svg{color:var(--ok-fg,#1f6b3a)}
.tsa-came{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid var(--border)}
.tsa-came:last-child{border-bottom:0}
.tsa-came-name{font-weight:700;font-size:16px}
.tsa-came-note{font-size:13px;color:var(--text-secondary)}
.tsa-came-badge{font-size:12px;font-weight:700;padding:3px 9px;border-radius:99px;background:var(--ok-bg);color:var(--ok-fg)}
.tsa-came-btn{min-height:44px}
.tsa-foot{text-align:center;font-size:12px;color:var(--muted);margin-top:16px}
`;

// Public members' page (/trombetas/convidar, migration 059): no PIN. A member picks the church, finds their own name,
// sees their GA and its leader, and sends the guests they invited. The guests wait as "A confirmar" on the leader's
// list and count nowhere until confirmed. Nothing on file is ever shown here. Works only while pastor / admin have
// the page open for the year. Outside PublicLayout, so it stays open in maintenance mode.
export default function TrumpetsSelfAddView({ lang, setLang }) {
  const en = lang === "en";
  const t = STRINGS[en ? "en" : "pt"].tf;
  const s = t.self;
  const [info, setInfo] = useState(null); // null = loading
  const [loadFailed, setLoadFailed] = useState(false);
  const [church, setChurch] = useState(() => readText(CHURCH_KEY));
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState([]);
  const [pick, setPick] = useState(null); // { member, ga, leader }
  const [rows, setRows] = useState([EMPTY_ROW()]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(null); // { added, skipped }
  const [mine, setMine] = useState([]); // the member's own guests, to report who came
  const searchSeq = useRef(0);

  useEffect(() => {
    fetchSelfInfo().then(setInfo).catch(() => setLoadFailed(true));
  }, []);

  // 3+ letters; a slower older answer never overwrites a newer one
  useEffect(() => {
    const text = query.trim();
    const seq = ++searchSeq.current;
    if (!church || text.length < 3) return;
    searchSelfMembers(church, text).then((list) => { if (seq === searchSeq.current) setMatches(list); }).catch(() => {});
  }, [church, query]);

  const loadMine = (memberId) => listSelfGuests(memberId).then(setMine).catch(() => {});
  // presence waits for the GA leader; null undoes it
  const report = (g, presence) => {
    setMine((prev) => prev.map((x) => (x.id === g.id ? { ...x, reported: presence } : x)));
    reportSelfPresence(pick.member.id, g.id, presence).catch((e) => {
      setMine((prev) => prev.map((x) => (x.id === g.id ? g : x)));
      setError(s.errors[e.message] || t.errors[e.message] || t.errors.generic);
    });
  };

  const churches = info?.churches || [];
  const churchValue = churches.includes(church) ? church : "";
  const pickChurch = (v) => { setChurch(v); writeText(CHURCH_KEY, v); setQuery(""); setMatches([]); setPick(null); setError(""); };
  const choose = async (m) => {
    setError("");
    setQuery("");
    setMatches([]);
    try {
      const p = await pickSelfMember(m.id);
      setPick(p);
      loadMine(p.member.id);
    } catch (e) {
      setError(s.errors[e.message] || t.errors[e.message] || t.errors.generic);
    }
  };
  const notMe = () => { setPick(null); setMine([]); setRows([EMPTY_ROW()]); setDone(null); setError(""); };
  const setRow = (i, k) => (e) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)));

  const send = async () => {
    const filled = rows.map((r) => ({ name: r.name.trim(), phone: r.phone.trim(), email: r.email.trim() })).filter((r) => r.name || r.phone || r.email);
    if (!filled.some((r) => r.name)) return setError(s.errors.none);
    const lineOf = (r) => rows.findIndex((x) => x.name.trim() === r.name && x.phone.trim() === r.phone && x.email.trim() === r.email);
    const nameless = filled.find((r) => !r.name);
    if (nameless) return setError(fill(s.lineError, { n: lineOf(nameless) + 1, msg: t.errors.invalid_name }));
    setSending(true);
    setError("");
    try {
      setDone(await submitSelfGuests(pick.member.id, filled));
      loadMine(pick.member.id);
    } catch (e) {
      const msg = s.errors[e.message] || t.errors[e.message] || t.errors.generic;
      setError(Number.isInteger(e.row) ? fill(s.lineError, { n: lineOf(filled[e.row]) + 1, msg }) : msg);
    } finally {
      setSending(false);
    }
  };
  const again = () => { setDone(null); setRows([EMPTY_ROW()]); setError(""); };

  const reasons = info ? (en && info.reasonsEn) || info.reasons : "";
  const leader = pick?.leader || s.theLeader;

  return (
    <div className="tsa-page">
      <style>{CSS}</style>
      <main className="tsa-card">
        <header className="tsa-head">
          {setLang && (
            <button onClick={() => setLang(en ? "pt" : "en")} className="lang-btn" style={{ position: "absolute", right: 0, top: 0 }}>{en ? "PT" : "EN"}</button>
          )}
          <ICMLogo height={52} />
          <p style={{ margin: "8px 0 0", fontSize: 12, fontWeight: 700, letterSpacing: "0.12em" }}>IGREJA CRISTÃ MARANATA</p>
          <h1>{info ? `${t.title} ${info.year}` : t.title}</h1>
          <div className="tsa-sub">{s.subtitle}</div>
        </header>

        {!info && !loadFailed && <p className="tsa-note">{t.loading}</p>}
        {loadFailed && <p className="tsa-note">{s.errors.load}</p>}
        {info && !info.open && <p className="tsa-note">{s.closed}</p>}

        {info?.open && (
          <>
            {reasons && (
              <Link to="/trombetas/motivos" className="btn btn-ghost" style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
                <BookOpen size={16} /> {s.seeReasons}
              </Link>
            )}

            {!pick && (
              <div className="tsa-box">
                <label className="tsa-label" htmlFor="tsa-church">{s.church}</label>
                <select id="tsa-church" className="tsa-input" value={churchValue} onChange={(e) => pickChurch(e.target.value)}>
                  <option value="">{s.pickChurch}</option>
                  {churches.map((c) => <option key={c} value={c}>{cityOf(c)}</option>)}
                </select>
                {churchValue && (
                  <div style={{ marginTop: 12 }}>
                    <label className="tsa-label" htmlFor="tsa-name">{s.yourName}</label>
                    <input id="tsa-name" className="tsa-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={s.namePlaceholder} autoComplete="off" />
                    {query.trim().length >= 3 && (
                      <div className="tsa-matches">
                        {matches.map((m) => <button key={m.id} type="button" onClick={() => choose(m)}>{m.name}</button>)}
                        {!matches.length && <div style={{ fontSize: 14, color: "var(--muted)" }}>{s.noMatch}</div>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {pick && (
              <div className="tsa-box">
                <dl className="tsa-who" style={{ margin: 0 }}>
                  <dt>{s.you}</dt><dd>{pick.member.name}</dd>
                  <dt>{s.group}</dt><dd>{pick.ga.name}</dd>
                  <dt>{s.leader}</dt><dd>{pick.leader || "—"}</dd>
                </dl>
                <button type="button" className="btn btn-ghost btn-sm" onClick={notMe} style={{ marginTop: 8 }}>{s.notMe}</button>
              </div>
            )}

            {error && <div role="alert" className="tsa-alert">{error}</div>}

            {pick && !!mine.length && (
              <section className="tsa-box" aria-labelledby="tsa-came-h">
                <h2 id="tsa-came-h" className="tsa-label" style={{ fontSize: 15, margin: "0 0 4px" }}>{s.cameTitle}</h2>
                <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 4 }}>{fill(s.cameHint, { leader })}</div>
                {mine.map((g) => (
                  <div className="tsa-came" key={g.id}>
                    <span className="tsa-came-name">{g.name}</span>
                    {g.pending ? (
                      <span className="tsa-came-note">{s.waitingInvite}</span>
                    ) : isAttendedStatus(g.status) ? (
                      <span className="tsa-came-badge">{t.statuses[g.status]}</span>
                    ) : g.reported ? (
                      <span className="tsa-came-note">
                        {fill(s.reportedAs, { status: t.statuses[g.reported] })}{" "}
                        <button type="button" className="btn btn-ghost btn-sm" aria-label={fill(s.undoOf, { name: g.name })} onClick={() => report(g, null)}>{s.undo}</button>
                      </span>
                    ) : (
                      <span style={{ display: "flex", gap: 6 }}>
                        {["in_person", "online"].map((p) => (
                          <button key={p} type="button" className="btn btn-ghost btn-sm tsa-came-btn" aria-label={`${g.name}: ${t.statuses[p]}`} onClick={() => report(g, p)}>{t.statuses[p]}</button>
                        ))}
                      </span>
                    )}
                  </div>
                ))}
              </section>
            )}

            {pick && !done && (
              <div className="tsa-box">
                <div className="tsa-label">{s.guestsTitle}</div>
                <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 4 }}>{fill(s.guestsHint, { leader })}</div>
                {rows.map((r, i) => (
                  <div className="tsa-row" key={i}>
                    <div className="tsa-row-head">
                      {fill(s.guestN, { n: i + 1 })}
                      {rows.length > 1 && (
                        <button type="button" className="btn btn-ghost btn-sm" aria-label={fill(s.removeN, { n: i + 1 })} onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}>
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                    <input className="tsa-input" aria-label={fill(s.nameN, { n: i + 1 })} placeholder={t.name} value={r.name} onChange={setRow(i, "name")} maxLength={120} />
                    <div className="tsa-pair">
                      <input className="tsa-input" type="tel" inputMode="tel" aria-label={fill(s.phoneN, { n: i + 1 })} placeholder={s.phoneOptional} value={r.phone} onChange={setRow(i, "phone")} />
                      <input className="tsa-input" type="email" inputMode="email" aria-label={fill(s.emailN, { n: i + 1 })} placeholder={s.emailOptional} value={r.email} onChange={setRow(i, "email")} />
                    </div>
                  </div>
                ))}
                {rows.length < SELF_MAX && (
                  <button type="button" className="btn btn-ghost" onClick={() => setRows((prev) => [...prev, EMPTY_ROW()])} style={{ display: "flex", gap: 6, alignItems: "center", margin: "8px 0" }}>
                    <Plus size={16} /> {s.addRow}
                  </button>
                )}
                <button type="button" className="btn btn-primary tsa-btn" disabled={sending} onClick={send}>{sending ? s.sending : s.send}</button>
              </div>
            )}

            {done && (
              <div className="tsa-box tsa-done" aria-live="polite">
                <CheckCircle2 size={40} aria-hidden="true" />
                <p style={{ fontSize: 17, fontWeight: 800, margin: "8px 0 4px" }}>{fill(done.added === 1 ? s.sentOne : s.sentN, { n: done.added })}</p>
                <p style={{ margin: "0 0 4px", color: "var(--text-secondary)" }}>{fill(s.sentHint, { leader })}</p>
                {!!done.skipped && <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{fill(s.skipped, { n: done.skipped })}</p>}
                <button type="button" className="btn btn-primary tsa-btn" onClick={again} style={{ marginTop: 12 }}>{s.again}</button>
              </div>
            )}
            <p className="tsa-foot">{s.foot}</p>
          </>
        )}
      </main>
    </div>
  );
}
