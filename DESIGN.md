# meBall — Design System (`DESIGN.md`)

## 1. Aesthetic Thesis & Brand Tone
- **Archetype:** Dual-Theme Matchday Broadcast (`Pitch Dark` default) + Editorial Sports Broadsheet (`Daylight Paper`).
- **Tone:** Crisp, high-contrast, scannable, utilitarian, Thai-first bilingual (`TH` / `EN`).
- **What it is NOT:** Not a purple/indigo AI SaaS dashboard, not a neon cyberpunk betting site, not a quant research terminal. Zero visible formulas, zero score matrices, zero nested card-in-card box soup.

## 2. Color & Surface Tokens

| Token | Pitch Dark (`[data-theme="dark"]`) | Editorial Light (`[data-theme="light"]`) | Role |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#090b0e` | `#f7f6f2` | Page background |
| `--bg-surface` | `#111419` | `#ffffff` | Primary surface / panels |
| `--bg-elevated` | `#181d24` | `#efece6` | Hover / nested subtle surface |
| `--border-hairline` | `rgba(255, 255, 255, 0.08)` | `rgba(17, 19, 24, 0.10)` | `1px` crisp structural borders |
| `--ink-primary` | `#f3f5f8` | `#111318` | Primary text & winning scores |
| `--ink-muted` | `#8e98a8` | `#5a6270` | Secondary labels & `ไม่น่าเล่น` |
| `--accent-pick` | `#10b981` | `#047857` | `1X2` recommended pick |
| `--accent-hdp` | `#f59e0b` | `#b45309` | `ต่อ/รอง` (Handicap) pick |
| `--accent-live` | `#f43f5e` | `#dc2626` | `LIVE` status & loss indicators |

## 3. Typography Tokens
- `--font-display`: `"Space Grotesk", "IBM Plex Sans Thai", sans-serif`
- `--font-body`: `"Inter", "IBM Plex Sans Thai", -apple-system, BlinkMacSystemFont, sans-serif`
- `--font-mono`: `"JetBrains Mono", ui-monospace, SFMono-Regular, monospace`
- **Thai Calibration:** `letter-spacing: 0` on Thai text, `line-height: 1.72`, `font-variant-numeric: tabular-nums` for kickoff times, scores, and track record percentages.

## 4. Layout & Motion Rules
- **Adaptive Shell:** Single-row Desktop Topbar (`max-w-4xl`) + Mobile Bottom Tab Bar (`>= 56px` + safe area).
- **Touch Targets:** Minimum `44x44px` on all interactive controls.
- **Motion:** `cubic-bezier(0.22, 1, 0.36, 1)` (`150–220ms`), GPU-only (`transform`, `opacity`), zero `transition-all`, full `@media (prefers-reduced-motion: reduce)` support.

## 5. Project-Specific Banned Slop
- No purple/indigo gradients (`MD301`), no neon glow halos (`MD302`), no decorative glassmorphism stacks (`MD304`), no `border-l-4` stripe crutches (`MD305`), no nested bordered cards inside bordered cards (`MD309`).
