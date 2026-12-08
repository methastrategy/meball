# meBall — Premium Black & Gold

## Product direction
Mobile-first football scores, with research progressively disclosed. The landing page is a matchday list, not a forecast dashboard. Brand identity is original; borrow interaction principles, not visual assets, from consumer scores apps.

## Consumer navigation
Scores, Leagues, Favorites, Analysis and Settings. Sidebar on large screens; safe-area bottom navigation on small screens. Scores and league/favorite views share the existing date and status filters. Favorites are currently match pins scoped to the selected date. Analysis links to Picks, forecasts, performance, lab and backtests. Research retains its existing workspace until the integration phase.

## Tokens
Dark: canvas #101010, surface #181818, elevated #242424, brand #d9b873, brand soft #2b251b, on-brand #16130e. Light: canvas #f5f5f4, surface #ffffff, elevated #eaeaea, brand #795616, brand soft #f0e6cf, on-brand #ffffff. Gold is a brand accent; retain separate semantic colors for picks, handicap, wins, losses and LIVE. Never encode a status by color alone. Avoid gradients, glow and stacked cards.

## Typography and responsive behavior
Keep existing Inter / IBM Plex Sans Thai / Space Grotesk typography and tabular scores. Use rem-based fluid sizing with clamp for team labels and headings, responsive spacing, user text scaling, visible focus, reduced-motion support and minimum 44px interactive targets. Verify at 320, 390, 768, 1024 and 1440px and 200% zoom.

## Match disclosure
Default rows show status/time, teams, crests, score and favorite control. Expand overview first; analysis is a separate tab. Existing live screening verdicts are not live predictions. The live schedule exposes no detailed statistics, lineups, or probability distribution. Do not fabricate them or link directly to a research fixture using a provider match ID. A verified fixture identity resolver and data availability contract are prerequisites for full Match Center integration.

## Delivery and quality gates
1. Foundation (branch implementation): neutral/gold theme, consumer navigation, existing date/league/status/search/pin functionality, expandable match overview and screening tab, links to research.
2. Match Center: verify provider fixture identity (competition, teams, kickoff, source IDs), expose real match events/stats/lineups/standings and model provenance only when available; provide explicit unavailable/ambiguous states; preserve pre-match vs in-play distinction.
3. Research: unify styling/navigation, preserve existing models, data release semantics and track records. No changes to formulas, calibration or provider selection without separate review.
4. QA: run web lint, typecheck, build and Playwright. Cover all navigation links, TH/EN and theme persistence, keyboard/focus, narrow mobile, pin/unpin, league/date/status/search, empty/error states, rapid date switching, polling, no fabricated stats and forecast identity. Compare results with main. Review deployment preview before merge. No production changes until checks pass.

Phase 1 is source implementation, not a certification that runtime tests have passed.
