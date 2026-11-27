# meBall — Security Architecture & Threat Modeling

## 1. Threat Matrix & Mitigations

| Threat Vector | Potential Impact | meBall Mandatory Defense |
|---|---|---|
| **API Secret Exfiltration** | Financial loss via quota drain | Server-only credential isolation (`process.env.API_FOOTBALL_KEY` never prefixed with `NEXT_PUBLIC_`) |
| **Prompt Injection via News / Feeds** | Agent hijacking or false prediction injection | News and external strings treated as strictly untrusted text. No execution of commands inside summaries. |
| **SSRF (Server-Side Request Forgery)** | Internal network traversal | Outbound provider HTTP requests restricted to strictly allowlisted hostnames (`v3.football.api-sports.io`, `api.football-data.org`). |
| **SQL Injection** | Data compromise or corruption | 100% Parameterized queries via SQLAlchemy ORM / raw query parameterization; zero string interpolation in queries. |
| **Tampering of Prediction Records** | Cherry-picking false historical accuracy | Database-level insert-only immutable constraints; cryptographic hashes of feature snapshot + prediction outputs. |
| **DDoS / Provider Quota Drain** | Denial of service, financial costs | Reverse proxy rate limiting (Nginx/Cloudflare), Redis-backed token bucket per IP, local Redis cache with TTL. |

---

## 2. Secure Configuration Management

- All secrets and API credentials reside in server-side `.env` files.
- `.env` and `.env.local` are hard-coded in `.gitignore`.
- Automated CI pipeline runs `trufflehog` / git secret scanning on every pull request.
- Production builds fail immediately if fallback default dummy keys are detected in active environment profiles.
