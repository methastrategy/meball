# meBall — Data Sources & Provider Integration Specification

## 1. Provider Ecosystem & Roles

| Provider | Primary Role | Base URL / Access | Auth Method |
|---|---|---|---|
| **API-Football (API-Sports)** | Fixtures, live scores, lineups, player match stats, injuries | `https://v3.football.api-sports.io` | `x-apisports-key` header |
| **Football-Data.org** | Standings, fixtures fallback | `https://api.football-data.org/v4` | `X-Auth-Token` header |
| **Football-Data.co.uk** | Historical match results, match stats, closing market odds (CSV) | `https://www.football-data.co.uk/data.php` | Open access (HTTP GET) |
| **The Odds API** | Licensed real-time & historical bookmaker market snapshots | `https://api.the-odds-api.com/v4` | Query parameter `apiKey` |
| **Sandbox / Mock Provider** | Deterministic fixture data for CI/CD and offline verification | Internal Python module | N/A |

## 2. API-Football Endpoints Contract

```text
GET /fixtures?date={YYYY-MM-DD}
GET /fixtures?live=all
GET /fixtures?id={fixture_id}
GET /fixtures/lineups?fixture={fixture_id}
GET /fixtures/statistics?fixture={fixture_id}
GET /fixtures/events?fixture={fixture_id}
GET /injuries?fixture={fixture_id}
GET /teams/statistics?league={league_id}&season={season}&team={team_id}
```

### Rate Limiting & Quota Management

- Standard Free/Pro tiers enforce daily quotas (e.g. 100 or 7,500 requests/day) and concurrency caps (10-30 req/min).
- The Ingestion Engine uses a token-bucket rate limiter with automatic exponential backoff ($2^n \times 500\text{ms}$ with jitter).
- Live polling is restricted to active match days and throttles from 15s to 60s when request budget drops below 20%.

## 3. Entity Resolution & Canonical Identity

Different providers use distinct IDs for clubs, competitions, and players.
- Canonical ID: UUIDv4 assigned at entity creation.
- Provider Mapping: `provider_entity_map` table stores `(provider_name, external_id, entity_type) -> canonical_id`.
- Resolution rules:
  1. Exact external ID match in `provider_entity_map`.
  2. Normalized name + country + competition season match.
  3. Disambiguation flag: if fuzzy match score $< 0.95$, queue for manual admin confirmation. Never conflate reserve/U21 teams with senior squads.
