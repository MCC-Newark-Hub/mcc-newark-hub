import { useEffect, useRef, useState } from "react";
import { ChevronDown, Church } from "lucide-react";
import { useT } from "@/i18n/strings";
import { NO_CHURCH, toggleHiddenChurch, churchFilterSummary } from "@/lib/regChurchFilter";

// "Todas" checkbox plus one per church, in a panel under the button. `hidden` lists the churches
// switched off (see regChurchFilter.js).
export default function ChurchMultiFilter({ options, hidden, onChange }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const btnRef = useRef(null);
  const allRef = useRef(null);
  const shownCount = options.filter((c) => !hidden.includes(c)).length;
  const some = shownCount > 0 && shownCount < options.length;

  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = some;
  }, [some, open]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.type === "keydown") {
        if (e.key !== "Escape") return;
        setOpen(false);
        btnRef.current?.focus();
        return;
      }
      if (!boxRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const row = { display: "flex", alignItems: "center", gap: 10, minHeight: 44, padding: "0 12px", fontSize: 14, cursor: "pointer", margin: 0, fontWeight: 400, textTransform: "none", letterSpacing: 0 };
  const box = { width: 18, height: 18, margin: 0, flex: "none" };

  return (
    <div ref={boxRef} style={{ position: "relative" }}>
      <button
        ref={btnRef}
        type="button"
        className={`btn btn-sm ${hidden.length ? "btn-primary" : "btn-secondary"}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${t.regChurchFilterLabel}: ${churchFilterSummary(t, options, hidden)}`}
        title={t.regChurchFilterLabel}
        onClick={() => setOpen((o) => !o)}
        style={{ minHeight: 40, maxWidth: 280 }}
      >
        <Church size={14} aria-hidden="true" />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{churchFilterSummary(t, options, hidden)}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <fieldset
          className="popover"
          style={{
            position: "absolute", top: "calc(100% + 4px)", left: 0, zIndex: 50, margin: 0, padding: "6px 0",
            width: "min(320px, calc(100vw - 32px))", maxHeight: "min(60vh, 420px)", overflowY: "auto",
            background: "var(--card)", border: "1px solid var(--border)", borderRadius: "var(--r)", boxShadow: "var(--shadow-lg)",
            transformOrigin: "top left",
          }}
        >
          <legend className="sr-only">{t.regChurchFilterLabel}</legend>
          <label style={{ ...row, fontWeight: 600, borderBottom: "1px solid var(--border)" }}>
            <input ref={allRef} type="checkbox" style={box} checked={hidden.length === 0} onChange={() => onChange(toggleHiddenChurch(hidden, null, options))} />
            <span>{t.regChurchFilterAll}</span>
          </label>
          {options.map((c) => (
            <label key={c} style={row}>
              <input type="checkbox" style={box} checked={!hidden.includes(c)} onChange={() => onChange(toggleHiddenChurch(hidden, c, options))} />
              <span>{c === NO_CHURCH ? t.regChurchesNone : c}</span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
