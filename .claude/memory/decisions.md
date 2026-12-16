# Decisions

Append-only log. The orchestrator adds one line per approved decision: `YYYY-MM-DD | stage | decision | decided by`.

2026-12-16 | setup | Node installed per-user (no admin); toolchain scaffolded | human
2026-12-16 | intake | Intake summary approved; Q1-Q16 defaults to be confirmed in requirements | human
2026-12-16 | requirements | requirements.md approved; caps price 0-1000, stock 0-10000, order qty 1-20; one item per order; .corrupt backup | human
2026-12-16 | requirements | OQ-4: oversell returns 409; OQ-7: stock-0 items hidden from search | human
2026-12-16 | architecture | architecture.md approved; ODP-1: average rating shown with 1 decimal; ODP-3: no thousands separator ($1000.00) | human
2026-12-16 | architecture | ODP-2, ODP-4 to ODP-8 deferred to design review | human
2026-12-16 | api-design | api-design.md approved; details pending ODP-5 to ODP-8 stay provisional until design review | human
