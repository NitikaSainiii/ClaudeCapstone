# Decisions

Append-only log. The orchestrator adds one line per approved decision: `YYYY-MM-DD | stage | decision | decided by`.

2026-12-16 | setup | Node installed per-user (no admin); toolchain scaffolded | human
2026-12-16 | intake | Intake summary approved; Q1-Q16 defaults to be confirmed in requirements | human
2026-12-16 | requirements | requirements.md approved; caps price 0-1000, stock 0-10000, order qty 1-20; one item per order; .corrupt backup | human
2026-12-16 | requirements | OQ-4: oversell returns 409; OQ-7: stock-0 items hidden from search | human
