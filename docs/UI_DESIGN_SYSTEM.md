# meBall — UI Design System & Frontend Architecture

## 1. Visual Hierarchy & Theme Philosophy

meBall presents football data with the clarity of a Bloomberg or FactSet terminal, optimized for rapid scanning, statistical transparency, and high data density without clutter.

### Color Tokens (Dark & Light Mode)

```css
:root {
  /* Quant Pitch Dark Theme (Default) */
  --bg-primary: #0a0e17;       /* Deep obsidian navy */
  --bg-surface: #121826;       /* Elevated dark card */
  --bg-surface-elevated: #1a2236; /* Hover / modal surface */
  --border-subtle: #243048;    /* Muted structural borders */
  --text-primary: #f8fafc;     /* Slate 50 */
  --text-secondary: #94a3b8;   /* Slate 400 */
  --text-muted: #64748b;       /* Slate 500 */
  
  /* Semantic Accent Accents */
  --accent-home: #38bdf8;      /* Sky blue (Home win) */
  --accent-draw: #fbbf24;      /* Amber (Draw) */
  --accent-away: #f43f5e;      /* Rose / Crimson (Away win) */
  --accent-quant: #10b981;     /* Emerald green (Model edge / Calibration) */
  --accent-stale: #f97316;     /* Orange (Stale data warning) */
  --accent-danger: #ef4444;    /* Red (Red card / API error) */
}
```

---

## 2. Bilingual Typography Standard (Universal Rule 3)

The typography stack strictly enforces Latin-first ordering to avoid rendering glyph anomalies:

```css
font-family: "Inter", "IBM Plex Sans Thai", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
```

### Thai Text Rules:
- `letter-spacing: 0` (Never apply positive letter spacing to Thai glyphs).
- `line-height >= 1.7` (Preserves Thai upper vowel and tone markers without clipping).
- `font-size: 105% - 110%` relative to Latin body text for optical weight parity.

---

## 3. 44px Interactive Touch Surface Invariant

To guarantee mobile usability and compliance with WCAG 2.2 touch targets:
- Every interactive element (buttons, tabs, filter chips, fixture row links) must feature an isolated bounding box of at least **$44 \times 44\text{px}$**, even if the inner visual badge is smaller.

---

## 4. The 5 Universal Surface States

Every view, component, and table in meBall must implement:
1. **Loading State**: Pulse skeletons with layout stability (zero layout shift).
2. **Error State**: Actionable error message, error code, and retry trigger.
3. **Empty State**: Explains why no records are present (e.g. "No matches scheduled for this league today").
4. **Stale State**: Prominently displays "Data updated 12m ago — reconnecting feed" with a subtle amber badge.
5. **Abstain / Insufficient Data State**: Explicitly highlights why the model abstained (e.g. "Abstain: Starting lineup unknown + missing key goalkeeper data").
