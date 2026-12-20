# meBall v8 — Design System (`DESIGN.md`)

> **Locked Direction:** Direction A — *Modern Matchday Terminal* (`/medesign-skill` Operate Mode)
> **Updated:** meBall v8 Full-Width 6-Column Handicap & O/U 2.5 Matchday Terminal

---

## 1. Aesthetic Thesis & Brand Tone
- **Archetype:** High-precision financial/quant matchday workstation combining SofaScore's analytical density with LiveScore's visual calm.
- **Dual Theme:** Obsidian Charcoal Dark (`[data-theme="dark"]`, default) + Warm Editorial Paper Light (`[data-theme="light"]`).
- **Tone:** Crisp, high-contrast, scannable, utilitarian, bilingual Thai–English (`TH` / `EN`), tuned for 8-hour matchday scanning.
- **Signature Craft Detail:** `3px` crimson left edge bar (`.live-edge-bar`) on live match rows + asymmetric split-pane sticky Match Inspector.
- **What it is NOT:** Zero purple/indigo AI SaaS defaults, zero decorative gradients, zero neon glows, zero glassmorphism blur-stacking, zero ad clutter.

---

## 2. Color & Surface Tokens (`apps/web/app/globals.css`)

| Token | Dark (`[data-theme="dark"]`) | Light (`[data-theme="light"]`) | Semantic Role |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0b0d11` | `#f6f5f0` | Primary application canvas |
| `--bg-surface` | `#12161d` | `#ffffff` | Feed cards, inspector panels, toolbars |
| `--bg-elevated` | `#191f29` | `#eceae2` | Selected rows, hover states, nested chips |
| `--bg-muted` | `#141922` | `#f1efe8` | League accordion headers, inspector headers |
| `--border-hairline` | `rgba(255, 255, 255, 0.08)` | `rgba(17, 19, 24, 0.10)` | `1px` crisp structural borders |
| `--border-strong` | `rgba(255, 255, 255, 0.16)` | `rgba(17, 19, 24, 0.20)` | Active filter borders & focus frames |
| `--ink-primary` | `#f3f5f8` | `#111318` | Primary headings, active teams & scores |
| `--ink-secondary` | `#cbd5e1` | `#334155` | Secondary labels & metadata |
| `--ink-muted` | `#8b95a5` | `#5a6270` | Timestamps, muted losers & `Skip` pills |
| `--accent-live` | `#e11d48` | `#dc2626` | Live Crimson — live clock, `.live-edge-bar`, losses |
| `--accent-pick` | `#10b981` | `#047857` | Quant Emerald — `1X2` picks, wins, matrix heatmap |
| `--accent-hdp` | `#f59e0b` | `#b45309` | Tactical Amber — `HDP` picks, pinned watchlist, abstain |

---

## 3. Typography & Thai–Latin Craft
- `--font-display`: `"Space Grotesk", "IBM Plex Sans Thai", -apple-system, BlinkMacSystemFont, sans-serif`
- `--font-body`: `"Inter", "IBM Plex Sans Thai", -apple-system, BlinkMacSystemFont, sans-serif` (Latin precedes Thai)
- `--font-mono`: `"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace` with `font-variant-numeric: tabular-nums` (`.font-mono-num`)
- **Thai Rules:** `letter-spacing: 0 !important`, `line-height: 1.72 !important` on `[lang="th"]` and `.font-thai`.

---

## 4. Modern Matchday Terminal Layout & Responsive Rules
- **Topbar:** Compact `56px` (`h-14`) sticky header (`max-w-[1360px]`), 3-tab navigation (`Matches`, `Picks`, `Stats`), `Ctrl+K` quick-search trigger, Live counter pill, Theme toggle, and `TH/EN` toggle.
- **Sticky Date & Filter Strip:** `sticky top-[57px] z-20` with `DateRollerStrip` (`08:00 BKK` cutoff), search input, `Picks only (HDP / O/U)` switch, status pills, and league chips.
- **Top Collapsible Step Matrix (`/`):** Compact horizontal matrix table (`Step 2 / 3 / 4 / 5` active rows stacked above recent settled tickets) with `HDP Only` vs `HDP + O/U 2.5` toggle; every leg opens the Quant Drawer.
- **Full-Width 6-Column Matchday Table (`/`):** `เวลา/+1 | เจ้าบ้าน | ผล | ทีมเยือน | ราคาบอล & ไหล ▲▼ | ทรรศนะ (HDP / O/U)` grouped by collapsible league header bars. Favorite team (`ทีมต่อ`) highlighted with `--accent-fav`; numeric quarter-lines (`-0.25, -0.5, -0.75, -1.0, 0`) + Decimal odds + inline steam arrows.
- **Slide-Over Quant Drawer:** Clicking any match row or Step leg opens a right-hand slide-over drawer (`460px` desktop / bottom sheet mobile, `role="dialog"`, Escape-to-close) containing Decision Rationale, AH 5-Outcome bar, O/U 2.5 edge, Quarter-Kelly calculator, Score Matrix, Stats, and Lineups.
- **Mobile (`< md`):** Stacked responsive match rows inside `min-w-0` + `overflow-x-auto` table wrappers + bottom 3-tab navigation (`>= 56px` + safe area).
- **Touch Targets:** Minimum `44×44px` (`.touch-target`) on all interactive controls.
- **Motion:** `cubic-bezier(0.22, 1, 0.36, 1)` (`150–200ms`), GPU-only properties, zero `transition-all`, full `prefers-reduced-motion: reduce` support.

---

## 5. Mandatory 5 Surface States
Every feed, inspector tab, and picks view natively handles:
1. **Loading:** Structural pulse skeletons (`aria-busy="true"`).
2. **Error:** High-contrast crimson banner with explicit Retry CTA.
3. **Empty:** Contextual message with one-click filter reset CTA.
4. **Stale:** Bangkok (`UTC+7`) last-updated timestamp + manual force-refresh button.
5. **Insufficient Data / Abstain:** Explicit `ABSTAIN` reason badge; never fabricates probabilities or score matrices.

---

## 6. Project-Specific Banned Slop
- No purple/indigo gradients (`MD301`), no neon glow halos (`MD302`), no decorative glassmorphism stacks (`MD304`), no `border-l-4` stripe crutches (`MD305`), no nested bordered cards inside bordered cards (`MD309`).
