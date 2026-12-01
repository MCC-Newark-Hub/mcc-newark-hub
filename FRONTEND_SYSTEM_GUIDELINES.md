# Frontend System Guidelines

The engineering source of truth for how MCC Newark Hub looks, moves, and adapts.
Read this before building or changing any UI. `DESIGN.md` is the audit and phased plan
(the "why" and the backlog). This file holds the rules (the "how").

- **Established:** 2026-09-24, from the audit described in [§ 9](#9-audit-baseline-2026-09-24).
- **Lenses:** Impeccable's *Operate* mode for the staff app and the public forms
  (scanability, consistency, task completion), with its layout and typography rules.
  Emil Kowalski's design-engineering rules for motion and interaction feel.
- **Authority order:** this file, then the tokens in `src/index.css`, then the Figma file.
  When code and Figma disagree, the code wins and Figma gets updated (see [§ 8](#8-figma)).

---

## 1. Non-negotiables

The rules a PR reviewer checks first:

1. **Tokens, not literals.** Colors come from `var(--…)` in `src/index.css`. A raw hex
   (`#6b7280`, `#9ca3af`, …) in JSX is a bug: it ignores dark mode.
2. **One spacing scale and one type scale** ([§ 3](#3-spacing), [§ 4](#4-typography)).
   Values outside them need a comment that explains why.
3. **Only animate `transform` and `opacity`.** Never animate `width`, `height`, `margin`,
   `padding`, `top` or `left`.
4. **Name every transitioned property.** `transition: all` is banned.
5. **Every pressable element gets `:active { transform: scale(.97) }`.** `.btn` already
   has it. Custom buttons must add it.
6. **Every motion gets a `prefers-reduced-motion` path** ([§ 5.6](#56-reduced-motion)).
7. **Hover effects are gated** behind `@media (hover: hover) and (pointer: fine)`.
8. **Tap targets are at least 44×44px on touch layouts.** Form inputs use at least a 16px
   font on phones, otherwise iOS zooms the page on focus.
9. **Reuse before you restyle.** Use `.card`, `.table`, `.btn`, `.badge`, `.tab` and
   `.modal` before hand-rolling a `const card = {…}` style object.
10. **Every UI change updates `CHANGELOG.md` `[Unreleased]`** (repo rule; see `CLAUDE.md`).

---

## 2. Color tokens

Defined in `src/index.css` `:root`, with overrides under `[data-theme="dark"]`. Use the
semantic tokens. Use the brand tokens (`--icm-*`) only when you need the literal brand
color, for example a gradient.

| Role | Token | Light | Dark | Use |
|---|---|---|---|---|
| Primary action | `--primary` / `--primary-hover` | `#8B0000` / `#b41926` | same | Primary buttons, active tab |
| Accent | `--accent` | `#b41926` | same | Secondary emphasis |
| Text | `--text` | `#03223f` | `#f8f7f3` | Body and headings |
| Secondary text | `--text-secondary` | `#4a5568` | `#b8ccd9` | Longer supporting copy |
| Muted | `--muted` | `#7a746e` | `#7a9bb5` | Labels, meta, captions. **Only on `--card`, not `--bg`** (see below) |
| Surfaces | `--bg`, `--bg2`, `--card`, `--modal-bg` | cream / white | navy scale | Page, panel, card, modal |
| Lines | `--border`, `--border-light`, `--input-border` | warm greys | navy greys | Dividers, inputs |
| Status | `--ok`, `--warn`, `--danger` | `#2d6a4f` / `#b45309` / `#c0392b` | adjusted | Money, capacity, errors |
| Chrome | `--topbar-bg`, `--sidebar-*`, `--tab-active-*` | navy / white | navy | Shell only |
| Elevation | `--shadow`, `--shadow-md`, `--shadow-lg` | navy-tinted | black | Card, popover, modal |
| Radius | `--r-sm` 6 · `--r` 10 · `--r-lg` 12 · `--r-xl` 16 · `--r-pill` | | | Tags and small buttons · buttons and inputs · cards · modals · status pills |

**Contrast rules (measured):**

| Pair | Ratio | Verdict |
|---|---|---|
| `--muted` on `--card` (light) | 4.61:1 | Passes AA for small text |
| `--muted` on `--bg` (light) | 4.30:1 | **Fails AA** for text under 18px. Use `--text-secondary` on the page background |
| `--muted` on `--bg`/`--card` (dark) | 5.4–5.5:1 | Passes |
| `#9ca3af` on white (used 73× in JSX) | 2.54:1 | **Fails.** Replace with `--muted` |
| `#6b7280` on white (used 225× in JSX) | 4.83:1 | Passes, but it's a raw hex that ignores dark mode. Replace with `--muted` or `--text-secondary` |

**Status tints.** Screens currently hand-code pairs like `#fef3c7`/`#92400e` (amber) and
`#fef2f2`/`#991b1b` (red), which don't adapt to dark mode. Add these once and reuse them:

```css
:root{
  --ok-bg:#ecfdf5;   --ok-fg:#065f46;
  --warn-bg:#fffbeb; --warn-fg:#92400e;
  --danger-bg:#fef2f2; --danger-fg:#991b1b;
  --neutral-bg:#f3f4f6; --neutral-fg:#4b5563;
}
[data-theme="dark"]{
  --ok-bg:rgba(45,138,78,.16);   --ok-fg:#86efac;
  --warn-bg:rgba(180,83,9,.18);  --warn-fg:#fcd34d;
  --danger-bg:rgba(192,57,43,.18); --danger-fg:#fca5a5;
  --neutral-bg:rgba(255,255,255,.06); --neutral-fg:#b8ccd9;
}
```

"Empty but expected" states (a service nobody covers yet, a month not generated) use
**amber, not red**. Red is reserved for errors and data loss (DESIGN.md § 4).

---

## 3. Spacing

**Scale (4px base with a 2px/6px micro step):** 2 · 4 · 6 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48

```css
:root{
  --space-0-5:2px; --space-1:4px; --space-1-5:6px; --space-2:8px; --space-3:12px;
  --space-4:16px;  --space-5:20px; --space-6:24px; --space-8:32px; --space-10:40px; --space-12:48px;
}
```

| Context | Value |
|---|---|
| Icon ↔ label gap, badge padding | 4–6 |
| Inside a control (button/input vertical padding) | 8–10 (existing `.btn`: `9px 18px`, grandfathered) |
| Between related fields / list rows | 8–12 |
| Card padding | 20 (`.card`), 16 on phones |
| Between groups inside a card | 16–24 |
| Between cards / sections | 24–32 |
| Public page outer padding | 32 desktop, 16 phone gutter |

**Today's drift:** inline JSX uses 20 distinct spacing values. Most are on-scale (4, 8, 12,
16, 20, 24), but **3, 5, 7, 10, 13, 14, 18, 22 and 28** also appear. 10 (176 uses) and
14 (109 uses) are the big ones. When you touch a component, snap these to the nearest
step: 10 → 8 or 12, 14 → 12 or 16, 18 → 16 or 20. **Group by proximity before adding a
border or a box.** A container shouldn't make up for weak spacing.

---

## 4. Typography

Two families, deliberately paired (and whitelisted in `.impeccable/config.json`):

- **Lora** (serif) for page titles, section titles, card titles, and the public hero.
- **Montserrat** for all UI text, labels, tables, buttons and inputs.

**Role scale.** In Operate mode the scale is fixed and does not shift fluidly by viewport:

| Role | Size / weight | Family | Existing class |
|---|---|---|---|
| Overline / field label | 11 / 700, uppercase, `.6px` tracking | Montserrat | `label`, `.table th` (10 → move to 11) |
| Caption / meta | 12 / 500 | Montserrat | `.section-sub` is 13 |
| UI small / table | 13 / 500–600 | Montserrat | `.btn`, `.table`, `.si` |
| Body UI | 14 / 400–500 | Montserrat | default text |
| Input text | **16 on ≤768px**, 14 on desktop | Montserrat | `input, select, textarea` |
| Card title | 18 / 700 | Lora | |
| Section title | 22 / 700 | Lora | `.section-title` |
| Page title (public) | 24–28 / 700 | Lora | public `h1` |
| Display (rare: stat numbers, hero) | 36 / 48 / 800 | Montserrat (numbers), Lora (words) | |

```css
:root{
  --text-2xs:11px; --text-xs:12px; --text-sm:13px; --text-base:14px; --text-md:16px;
  --text-lg:18px;  --text-xl:22px; --text-2xl:28px; --text-3xl:36px; --text-4xl:48px;
}
```

**Weights:** 400, 500, 600 and 700, plus 800 for display numbers. **900 is not loaded**
(the Google Fonts import stops at 800), so its 2 uses render as 800. Drop them.

**Today's drift:** inline JSX uses **30 distinct font sizes**, including 6.5, 8, 9, 10,
10.5, 11.5, 12.5, 15, 17, 19, 21, 26, 30, 34, 38 and 52. Snap them to the role scale:
9 and 10 → 11 (anything under 11px is below the readable floor), 15 → 14 or 16,
17/19/20 → 18, 24/26 → 22 or 28, 30–40 → 36.

---

## 5. Motion

### 5.1 Tokens (Emil's curves)

The built-in CSS keywords (`ease`, `ease-out`) are too weak. Use these instead:

```css
:root{
  /* Enter / exit and any UI feedback: starts fast, settles gently */
  --ease-out:   cubic-bezier(0.23, 1, 0.32, 1);
  /* Something already on screen moving or morphing to a new place */
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  /* Bottom sheets and drawers (iOS-like, from Ionic) */
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);

  --dur-press:   160ms; /* button :active */
  --dur-fast:    150ms; /* hover, color, border, focus ring */
  --dur-base:    200ms; /* dropdowns, popovers, toast in */
  --dur-overlay: 240ms; /* modal, bottom sheet in */
  --dur-exit:    160ms; /* every exit: faster than its entrance */
}
```

Impeccable's "confident arrival" curve `cubic-bezier(0.16, 1, 0.3, 1)` is close to
`--ease-out`. Use `--ease-out` so the app has one arrival curve.

### 5.2 Choosing the curve

| What's happening | Curve |
|---|---|
| Element enters or leaves (modal, toast, popover, sheet) | `--ease-out` |
| Element already on screen moves or morphs | `--ease-in-out` |
| Hover or color change | `ease` (the keyword is fine here) |
| Constant motion (spinner, indeterminate bar) | `linear` |
| **Never** | `ease-in` on any UI element: it delays the moment the user is watching |

### 5.3 Should it animate at all?

| How often it's seen | Decision | In this app |
|---|---|---|
| 100+ times a day | **No animation** | Check-in scans, keyboard shortcuts, tab switches inside a view |
| Tens of times a day | Minimal (color/opacity at `--dur-fast`) | Table row hover, sidebar hover |
| Occasional | Standard | Modals, toasts, dropdowns, the "•••" topbar menu |
| Rare | Room for an authored moment | Registration success, first publish of a schedule |

Every animation must answer "what does this explain?": feedback, spatial continuity,
state change, or preventing a jarring swap. "It looks nice" on a frequently seen element
isn't a reason.

### 5.4 Patterns that are already right (copy them)

- **Button press:** `.btn:active{transform:scale(.97)}` with `transform 160ms` (`index.css:86,96`).
- **Modal entrance:** `@starting-style{opacity:0;transform:scale(.96)}`, 180ms, centered
  origin (modals are exempt from origin-aware scaling) (`index.css:133–137`).
- **Toast:** enter and exit are both transitions, not keyframes, so a rapid second toast
  retargets smoothly. The exit (160ms) is faster than the entrance (220ms) (`index.css:154–161`).

### 5.5 Patterns to use for new work

```css
/* Popover / dropdown: scale from the trigger, not the center */
.popover{
  transform-origin:top right;             /* match where the trigger sits */
  transition:opacity var(--dur-base) var(--ease-out), transform var(--dur-base) var(--ease-out);
  @starting-style{opacity:0;transform:scale(.95);}
}
/* Never enter from scale(0): start at .95 with opacity 0 */

/* Progress / capacity bars: scale, don't resize */
.cap-fill{
  width:100%; transform-origin:left; transform:scaleX(var(--fill,0));
  transition:transform 400ms var(--ease-out);
}

/* Hover lift, only where a real pointer exists */
@media (hover:hover) and (pointer:fine){
  .tile:hover{transform:translateY(-2px);box-shadow:var(--shadow-md);}
}
.tile{transition:transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) ease, border-color var(--dur-fast) ease;}
.tile:active{transform:scale(.97);}
```

A few more rules:

- **Stagger** (lists that enter together): 30–80ms between items, and never block input.
- **Springs** (gestures, drag-to-dismiss, anything interruptible): `{ type:"spring", duration:.5, bounce:.2 }`.
  No motion library is installed. Prefer CSS transitions or WAAPI before adding one.

### 5.6 Reduced motion

This block lives once in `index.css` (added 2026-12-01). It removes spatial movement and
keeps the opacity/color changes that carry meaning. Extend it when you add a new motion:

```css
@media (prefers-reduced-motion: reduce){
  .btn:active,.tile:active{transform:none;}
  .modal{transition:opacity 150ms ease;}
  .modal{@starting-style{transform:none;}}
  .toast,.toast.toast-leaving{transform:none;transition:opacity 150ms ease;}
  .cap-fill{transition:none;}
}
```

Don't use a blanket `*{transition:none!important;animation-duration:.01ms!important}`.
It erases feedback that users rely on.

### 5.7 Motion audit: current code

| Before | After | Why |
|---|---|---|
| `.tab`, `.si`, `.pt-btn`, `.lang-btn`, `.theme-btn`: `transition: all .15s` (`index.css:144,150,174,210,212`) | `transition: background-color var(--dur-fast) ease, color var(--dur-fast) ease, border-color var(--dur-fast) ease` | `all` animates properties you never meant to animate, including layout |
| `.cap-fill{transition:width .5s}` (`index.css:177`) | `transform:scaleX()` + `transition: transform 400ms var(--ease-out)` | Animating `width` triggers layout on every frame |
| `transition: "width .3s"` in `OracaoTab.jsx:438`, `PrayerPublicView.jsx:494`, `KitchenTab.jsx:127`; `"width .5s, background .5s"` in `RegistrationThermometer.jsx:25` | Same `scaleX` pattern; color via `transition: background-color var(--dur-fast) ease` | Same layout thrash; 500ms is also over the 300ms UI ceiling |
| `HubHome.jsx:95–110`: hover lift set in `onMouseEnter`/`onMouseLeave` via inline `style` | `.tile` class with `@media (hover:hover)` hover and an `:active` scale | JS hover fires on touch taps (sticky lift on phones) and bypasses reduced motion |
| Hub tiles, calendar "+ obreiro" select, public month arrows: no `:active` state | `:active{transform:scale(.97)}` | Every pressable element must confirm the press |
| `.btn` hover rules not gated | Wrap `.btn-*:hover` in `@media (hover:hover) and (pointer:fine)` | Touch devices keep the hover color after a tap |
| `transition: ... ease-out` keyword on `.btn`, `.modal`, `.toast` | `var(--ease-out)` | The keyword curve is weak. The custom curve gives immediate response |
| `body{transition:background .25s,color .25s}` | Keep (theme toggle is rare and the fade explains the change) | A legitimate state change, not decoration |
| `src/App.css` (`transition: border-color 0.3s`, `box-shadow 0.3s`) | Delete the file | It isn't imported anywhere (only `index.css` is loaded); it's leftover Vite scaffolding that misleads audits |
| No reduced-motion path | [§ 5.6](#56-reduced-motion) block | Accessibility requirement (WCAG 2.3.3 / Impeccable audit) |

---

## 6. Layout and responsive behavior

### 6.1 Breakpoints: three tiers

| Tier | Width | Navigation | Topbar |
|---|---|---|---|
| Phone | < 768px | `.bottom-nav` (4 items + "Mais") | Compact, secondary controls behind "•••" |
| Tablet | 768–1199px | Sidebar as an 84px icon rail (icon over a short label, full label in `title`) | Compact, secondary controls behind "•••" |
| Desktop | ≥ 1200px | Full 220px sidebar | Every control inline |

- CSS: `@media(max-width:767px)` for phone, `@media(max-width:1199px)` for "not desktop",
  `@media(min-width:768px) and (max-width:1199px)` for tablet only. Never 768 as a max-width.
- JS: `useBreakpoint()` from `src/hooks/useBreakpoint.js` returns `"phone" | "tablet" | "desktop"`
  (and `breakpointFor(width)` for one-off reads). Do not read `innerWidth` against a literal.
- Other existing rules: grids reflow at 900px; tighter buttons at 480px; a few rules at 640px.

Make responsive changes **structural** (reflow, collapse, reorder), not just smaller.
The bottom nav, the bottom-sheet modal and the calendar-to-list switch are the model.

### 6.2 Measured state (production, 2026-09-24)

Tested at 375×812, 768×1024 and 1280×800 on `/login`, `/24h-prayers`, `/culto-profetico`
and `/portaria`:

| Check | Result |
|---|---|
| Horizontal overflow | **None** at any width. `scrollWidth` equals the viewport everywhere |
| Public card width on desktop | Capped (820–1000px) and centered. Reads well |
| Tap targets under 44px (phone) | **PT/EN toggle 36×24**, month arrows 39×32, `/culto-profetico` tabs 30px tall, inputs 38–40px tall |
| Input font on phone | **14px**, so iOS Safari zooms on focus. Fix: `@media(max-width:768px){input,select,textarea{font-size:16px}}` |
| Native date input (Lista de Louvores) | Unstyled platform control. Already in DESIGN.md Phase 4 |
| Month title | "Setembro **De** 2026": `text-transform:capitalize` also capitalizes "de". Capitalize only the first letter in JS |

### 6.3 Rules

- **Mobile first-class, not squeezed.** Check-in and clerk desk work happens on phones.
- **Gutters:** 16px on phones, 20–32px on larger screens. No horizontal page scroll. Wide
  tables go in `overflow-x:auto` wrappers, like the door matrix does.
- **One header.** Staff views set their title through `useTopbarContent()`
  (`src/context/TopbarContext.js`). Never render a second topbar.
- **Public pages share one shell** (gradient background, centered card, logo, language
  toggle). Extract `PublicPageShell` (DESIGN.md Phase 3) and stop copying the wrapper.
- **Long content:** names wrap (`overflow-wrap:anywhere`) rather than squeeze. Test with a
  60-character name and with EN strings, which run longer than PT.

---

## 7. Components

| Need | Use | Don't |
|---|---|---|
| Panel / grouped content | `.card` (flat: border, no shadow, `--r-lg`; shadows only on things that float). No colored side stripe | `const card = { background:…, borderRadius:12, … }` (as in `DoorTab.jsx`), `borderLeft: 4px solid …` |
| Tabular data | `.table` inside `overflow-x:auto` | Inline `th`/`td` style objects |
| Actions | `.btn` + a level: `.btn-primary` (the one main action on a screen), `.btn-secondary` (bordered; `-ghost` is the same), `.btn-tertiary` (text only: "Mais", "Cancelar"). `.btn-danger` is an outline; `.btn-danger-solid` only for the final "yes" in a confirmation. `.btn-ok`/`-warn` only when the color is the meaning (mark paid). Sizes `-sm` (32px) / `-xs` (28px), both with a 44px tap area on touch. `.is-loading` + `disabled` while saving. Lucide icon first, then the label | `<button style={{…}}>`, emoji in buttons, a red solid button next to ordinary actions |
| Status (Pago, Pendente, Cancelado…) | `.badge` + a tone (`-ok`/`-warn`/`-danger`/`-info`/`-neutral`) + `.has-dot`; `StatusBadge` for registrations | Hand-coded `#ecfdf5`/`#065f46`, emoji (✓ ⏰ ⚡) inside the pill |
| Attribute (category, role, language, group) | `.tag` (neutral, square corners); roles via `ROLE_BADGE[role] \|\| "tag"` | A colored pill: color is for status, not for what someone is |
| Feedback | `notify()` toast (via `useAppDataContext().notify`) | Sticky local banners for transient messages |
| Dialog | `.modal-bg` > `.modal` | Custom fixed overlays |
| Section switcher (views of one page) | `.tab` (+ `role="tab"`, `aria-selected`; count in `.badge-neutral`) | Custom pill buttons, `btn-primary`/`btn-ghost` pairs used as tabs |
| Pick one of a few options (filters, Tabela/Cards) | `.pt` > `.pt-btn`, or `ViewToggle` | Hand-made toggles |

The codebase has **~3,000 inline `style={{…}}` objects**, and only 23 files use the shared
`.card`/`.table` classes. Don't rewrite old screens just to fix this. Leave each screen
you touch closer to the shared classes than you found it.

---

## 8. Figma

- **File:** <https://www.figma.com/design/rDkpUjMet4ZU5AgWtxFlWB>
- **Today it holds** two frames: `Desktop — merged header` (1280×64) and
  `Mobile — merged header (collapsed)` (375×52). They're the Phase 2 topbar mockup, and
  the shipped `HubTopbar.jsx` matches them. The file has **no variables or styles**.
- **Going forward:**
  1. Mock structural changes (new shells, navigation, layouts) in Figma before coding
     them, as was done for Phase 2. Small refinements can go straight to code.
  2. Create Figma variables that mirror [§ 2](#2-color-tokens)–[§ 5](#5-motion) (colors
     with light/dark modes, spacing, type roles) so mockups use the same tokens as the code.
  3. After a UI change ships, update the matching frame. Code stays the authority.

---

## 9. Audit baseline (2026-09-24)

The starting point future audits compare against.

| Area | State | Score (0–4, Impeccable audit scale) |
|---|---|---|
| Color system | Solid semantic tokens with full dark mode, undermined by ~1,300 raw hex literals in JSX | 2 |
| Typography | Deliberate Lora + Montserrat pairing; 30 ad-hoc sizes; no role tokens | 2 |
| Spacing | Mostly on a 4px grid; 9 off-scale values in use; no tokens | 2 |
| Motion | Press feedback, modal and toast are right. `transition: all` ×5, width animations ×5, no custom curves, **no reduced-motion** | 2 |
| Responsive | No overflow; real mobile layouts. Small tap targets and 14px inputs (iOS zoom) | 3 |
| Accessibility | `--muted` on `--bg` 4.3:1; `#9ca3af` text 2.54:1; missing reduced-motion | 2 |

**Impeccable detector (`impeccable detect src`), 9 findings:**
- `layout-transition` ×5 (the width animations above).
- `side-tab` ×3. `EventsTab.jsx:168` uses the 4px left border to mark the selected
  event, which carries meaning, so keep it or move it to `--sidebar-active-border`.
  `RegistrationDashboard.jsx:149,469` are decorative navy stripes: remove them or replace
  them with a heading.
- `overused-font` ×1 (`font-family: Arial` in `ReportsTab.jsx:372`, a print/export
  context; either whitelist it with a reason or use Montserrat).

---

## 10. Workflow and commands

### 10.1 Impeccable

Run these in Claude Code with the Impeccable plugin installed. Each loads this repo's
context (`DESIGN.md`, tokens) before acting.

| When | Command | What it does |
|---|---|---|
| Once, now | `/impeccable init` | Writes `PRODUCT.md` (users, jobs, tone). **Missing today**, and the other commands work better with it |
| Before a PR that touches UI | `/impeccable audit src/<path>` | a11y, performance, theming and responsive scan with a scored report |
| Reviewing a screen's UX | `/impeccable critique src/views/<View>.jsx` | Heuristic UX review |
| Spacing/rhythm off | `/impeccable layout <target>` | Applies [§ 3](#3-spacing) and grouping rules |
| Type hierarchy off | `/impeccable typeset <target>` | Snaps sizes to the role scale in [§ 4](#4-typography) |
| Adding or fixing motion | `/impeccable animate <target>` | Motion with purpose, reduced-motion path included |
| Phone/tablet issues | `/impeccable adapt <target>` | Tap targets, reflow, input sizing |
| Errors, empty states, long names, EN strings | `/impeccable harden <target>` | Edge cases and i18n |
| Pulling repeated styles into shared classes | `/impeccable extract <target>` | Feeds Phase 3 (`PublicPageShell`, `.card`/`.table` adoption) |
| Last pass before merge | `/impeccable polish <target>` | Final quality pass |
| After this system changes | `/impeccable document` | Regenerates DESIGN.md from the code |
| Hook status | `/impeccable hooks status` | The detector hook runs after UI edits (already on in this repo) |
| CLI scan (no agent) | `impeccable detect src` | The anti-pattern scan used for [§ 9](#9-audit-baseline-2026-09-24) |
| Accepting a finding on purpose | `impeccable ignores` | Records an ignore with a reason in `.impeccable/config.json`. Always give the reason |

### 10.2 Emil review format

When reviewing UI code (human or agent), report motion and interaction findings as one
table:

| Before | After | Why |
|---|---|---|
| `transition: all 300ms` | `transition: transform 200ms var(--ease-out)` | Name properties; stay under 300ms |

The `emil-design-eng` skill lives in `.claude/skills/emil-design-eng`. Invoke it for
any motion work.

### 10.3 PR checklist (UI changes)

- [ ] Colors are tokens and dark mode was checked
- [ ] Spacing and font sizes are on-scale (or commented)
- [ ] Transitions name properties, use the `--ease-*` tokens, stay ≤300ms (overlays ≤500ms), and exit faster than they enter
- [ ] Only `transform`/`opacity` animate; a reduced-motion path exists
- [ ] Pressables have `:active` scale; hovers are gated to fine pointers
- [ ] Checked at 375, 768 and 1280: no overflow, tap targets ≥44px, inputs 16px on phones
- [ ] PT and EN strings both present and tested for length
- [ ] Shared classes reused (`.card`, `.table`, `.btn`, `.badge`, `.modal`, `notify()`)
- [ ] `/impeccable audit` run on the changed files; findings fixed or ignored with a reason
- [ ] `CHANGELOG.md` `[Unreleased]` updated

---

## 11. Adoption order

Suggested sequencing, merged with DESIGN.md's phases:

1. ~~**Tokens PR** (no visual change): add the `--ease-*`, `--dur-*`, `--space-*`,
   `--text-*` and status-tint tokens, plus the reduced-motion block. Point `.btn`,
   `.modal` and `.toast` at the curve tokens.~~ Done 2026-12-01, together with
   `src/test/hexRatchet.test.js`: it counts raw hex colors in `src/**/*.jsx` and fails
   when the count goes up. When a PR removes hex literals, lower `HEX_BUDGET` in that
   test to the new count so the debt can only shrink.
2. **Motion fixes:** replace `transition: all` ×5 and the width animations ×5 with the
   `scaleX` pattern (this also closes the open `.cap-fill` item). Move the HubHome tile
   hover to CSS.
3. **Touch fixes:** 16px inputs on phones, 44px targets for the language toggle, month
   arrows and tabs, and the "De" capitalization.
4. **Contrast:** replace `#9ca3af` (73) and `#6b7280` (225) with tokens; keep `--muted`
   off `--bg`.
5. **DESIGN.md Phase 3:** `PublicPageShell`, and `.card`/`.table` in `DoorTab` and newer screens.
6. **DESIGN.md Phase 4:** group the Admin sidebar and style the date field.
