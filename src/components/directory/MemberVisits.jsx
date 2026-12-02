import { useEffect, useState } from "react";
import { Link, useInRouterContext } from "react-router-dom";
import { STRINGS, fill } from "@/i18n/strings";
import { useAppDataContext } from "@/context/AppDataContext";
import { visitProfile } from "@/lib/visits";
import { visitHistory } from "@/lib/visitsApi";

const ROLES = ["admin", "pastor", "clerk", "ga_leader", "ga_secretary"];
const fmt = (d, lang) => new Date(`${d}T12:00:00`).toLocaleDateString(lang === "en" ? "en-US" : "pt-BR");

// The latest visits of a member, as far as the viewer may see them (the API filters).
export default function MemberVisits({ lang, memberId }) {
  const t = STRINGS[lang === "en" ? "en" : "pt"].visits;
  const { user } = useAppDataContext() || {};
  const allowed = visitProfile(user).roles.some((r) => ROLES.includes(r));
  const inRouter = useInRouterContext();
  const [list, setList] = useState(null);
  useEffect(() => {
    if (!allowed || !memberId) return;
    let off = false;
    visitHistory({ memberId }).then((v) => { if (!off) setList(v.slice(0, 5)); }).catch(() => { if (!off) setList([]); });
    return () => { off = true; };
  }, [allowed, memberId]);
  if (!allowed || !memberId) return null;
  return (
    <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12, marginTop: 12 }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{t.memberBlock}</div>
      {list === null ? <div style={{ color: "var(--muted)" }}>…</div> : list.length === 0 ? <div style={{ color: "var(--muted)", fontSize: 13 }}>{t.noHistory}</div> : (
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
          {list.map((v) => (
            <li key={v.id}>{v.status === "done" ? fill(t.visitedOnLabel, { date: fmt(v.visitedOn, lang) }) : t.statuses[v.status]} · {t.kinds[v.kind]} · {t.reasons[v.reason]}{v.leaderName ? ` · ${v.leaderName}` : ""}</li>
          ))}
        </ul>
      )}
      {inRouter && <Link to="/assistance" style={{ fontSize: 12 }}>{t.seeAll}</Link>}
    </div>
  );
}
