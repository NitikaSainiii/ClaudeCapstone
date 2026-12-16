# Decisions

Append-only log. The orchestrator adds one line per approved decision: `YYYY-MM-DD | stage | decision | decided by`.

2026-12-16 | setup | Node installed per-user (no admin); toolchain scaffolded | human
2026-12-16 | intake | Intake summary approved; Q1-Q16 defaults to be confirmed in requirements | human
2026-12-16 | requirements | requirements.md approved; caps price 0-1000, stock 0-10000, order qty 1-20; one item per order; .corrupt backup | human
2026-12-16 | requirements | OQ-4: oversell returns 409; OQ-7: stock-0 items hidden from search | human
2026-12-16 | architecture | architecture.md approved; ODP-1: average rating shown with 1 decimal; ODP-3: no thousands separator ($1000.00) | human
2026-12-16 | architecture | ODP-2, ODP-4 to ODP-8 deferred to design review | human
2026-12-16 | api-design | api-design.md approved; details pending ODP-5 to ODP-8 stay provisional until design review | human
2026-12-16 | design-review | Accepted all recommendations: ODP-2 p95 over 100 requests; ODP-4 no backup on missing file, timestamped backup on corrupt; ODP-5 receipt first then data file; ODP-6 400 UNSUPPORTED_MEDIA_TYPE; ODP-7 rating control per search row; ODP-8 404 for bad or unknown receipt ID; NDP-1 client script allowed plus noscript; NDP-2 injected Logger; NDP-3 description added to receipt; NDP-4 manual browser checklist; NDP-5 no restock accepted | human
2026-12-16 | design-review | design-review.md approved; architecture, api-design and requirements updated (DR-1..DR-36); DR-23 CI items passed to planning | human
