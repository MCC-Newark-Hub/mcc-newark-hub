import { useNavigate } from "react-router-dom";
import { Calendar, BookOpen, Settings, Clock, GraduationCap, Music, HeartHandshake, ChevronRight } from "lucide-react";
import { canSeeSection } from "@/lib/sectionAccess";

const SECTIONS = [
  {
    id: "events",
    path: "/events",
    icon: Calendar,
    color: "#8B0000",
    pt: { label: "Eventos", desc: "Inscrições, equipes, check-in e relatórios" },
    en: { label: "Events", desc: "Registrations, teams, check-in and reports" },
    live: true,
  },
  {
    id: "cms",
    path: "/cms",
    icon: BookOpen,
    color: "#03223f",
    pt: { label: "Diretório", desc: "Membros, famílias, grupos e funções" },
    en: { label: "Directory", desc: "Members, families, groups and roles" },
    live: true,
  },
  {
    id: "assistance",
    path: "/assistance",
    icon: HeartHandshake,
    color: "#b45309",
    pt: { label: "Assistência", desc: "Frequência dos cultos e acompanhamento" },
    en: { label: "Care", desc: "Service attendance and pastoral follow-up" },
    live: true,
  },
  {
    id: "schedule",
    path: "/schedule",
    icon: Clock,
    color: "#065f46",
    pt: { label: "Escalas", desc: "Portaria, flores e agenda de oração 24h" },
    en: { label: "Schedules", desc: "Door duty, flowers and 24h prayer agenda" },
    live: true,
  },
  {
    id: "worship",
    path: "/worship",
    icon: Music,
    color: "#7c3aed",
    pt: { label: "Culto Profético", desc: "Lista de louvores, catálogo e histórico" },
    en: { label: "Prophetic Service", desc: "Praise song lists, catalogue and history" },
    live: true,
  },
  {
    id: "apprentice",
    path: "/apprentice",
    icon: GraduationCap,
    color: "#6d28d9",
    pt: { label: "Aprendiz", desc: "Projeto Aprendiz — em breve" },
    en: { label: "Apprentice", desc: "Apprentice Project — coming soon" },
    live: false,
  },
  {
    id: "settings",
    path: "/settings",
    icon: Settings,
    color: "#4b5563",
    pt: { label: "Configurações", desc: "Usuários, PINs e auditoria" },
    en: { label: "Settings", desc: "Users, PINs and audit log" },
    live: true,
  },
];

export default function HubHome({ user, lang }) {
  const navigate = useNavigate();
  const pt = lang !== "en";
  // Who sees which tile lives in sectionAccess (the routes check the same list).
  const visible = SECTIONS.filter((s) => canSeeSection(user, s.id));

  return (
    <div style={{ minHeight: "calc(100vh - 56px)", background: "var(--bg)", padding: "40px 20px" }}>
      <div style={{ maxWidth: 740, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <h1 style={{ fontFamily: "'Lora',Georgia,serif", color: "var(--text)", fontSize: 26, fontWeight: 700, marginBottom: 6 }}>
            {pt ? "Bem-vindo, " : "Welcome, "}{user?.name?.split(" ")[0] || ""}
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: 14 }}>
            {pt ? "Escolha um módulo para continuar." : "Choose a module to continue."}
          </p>
        </div>

        <div className="hub-tiles">
          {visible.map((s) => {
            const Icon = s.icon;
            const label = pt ? s.pt.label : s.en.label;
            const desc  = pt ? s.pt.desc  : s.en.desc;
            return (
              <button
                key={s.id}
                type="button"
                className="hub-tile"
                onClick={() => s.live && navigate(s.path)}
                disabled={!s.live}
                style={{ "--tile-color": s.color }}
              >
                <span className="hub-tile-icon" style={{ background: s.color + "18" }}>
                  <Icon size={24} color={s.color} aria-hidden="true" />
                </span>
                <span className="hub-tile-label">{label}</span>
                <span className="hub-tile-desc">{desc}</span>
                {s.live
                  ? <ChevronRight className="hub-tile-chevron" size={18} aria-hidden="true" />
                  : <span className="badge badge-neutral hub-tile-soon">{pt ? "Em breve" : "Soon"}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
