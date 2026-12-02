// The frame every public page shares: brand gradient, one centered card, three widths
// (FRONTEND_SYSTEM_GUIDELINES.md § 6.3). size: "sm" (forms, 480px), "md" (boards, 820px),
// "lg" (calendars and wide tables, 1000px). `top` renders above the card (e.g. the language toggle).
export default function PublicShell({ size = "sm", top = null, after = null, children, cardStyle }) {
  return (
    <div className="public-page">
      {top}
      <div className={`public-card public-card-${size}`} style={cardStyle}>{children}</div>
      {after}
    </div>
  );
}
