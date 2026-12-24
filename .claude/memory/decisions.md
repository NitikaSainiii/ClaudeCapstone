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
2026-12-16 | planning | impl-plan.md approved (7 waves, 35 tasks); P-1..P-5 proceed on the recommended defaults (Windows CI job, keep @types/node pin, PORT and LEAF_DATA_DIR, minimal README, human runs browser checklist) | human
2026-12-16 | testing-design | test-cases.md (204 TCs) and 32 skeleton test files approved; src and tests unlocked | human
2026-12-16 | development | Wave 1 (foundation) approved; not-found contract: readFile returns undefined; commit pending pre-commit hook fix | human
2026-12-16 | development | Wave 2 (storage) approved; parser also rejects ratings pointing at no item; commit pending hook fix | human
2026-12-16 | development | Wave 3 (core domain) approved; findItemById shared from ratings.ts; commit pending hook fix | human
2026-12-16 | development | Wave 4 (receipt, shop service) approved; service built with await createShopService; commit pending hook fix | human
2026-12-16 | development | Wave 5 (HTTP edge) approved; W5-1: addRating returns { rating, averageRating }; commit pending hook fix | human
2026-12-16 | development | Wave 6 (entry point, CI coverage and Windows job, README) approved; commit pending hook fix | human
2026-12-16 | development | Wave 7 and development stage approved; full gate green; browser checklist left for the testing stage; nothing committed yet (hook issue) | human
2026-12-16 | code-review | CR-01: pin a vitest version that supports Node 20; CR-02: amend DR-1 to match code (exit 1 on unreadable file); CR-03: add startup tests for bad PORT and occupied port, manual shutdown steps in verification.md; CR-05: accept no fsync and document; CR-06: single-line description input, keep FR-2; CR-07: add a fourth log event for corrupt start | human
2026-12-16 | code-review | code-review.md approved; fixes applied; CR-04, CR-08..CR-16 open and accepted; graceful shutdown stays a manual check in verification.md | human
2026-12-18 | testing | verification.md approved with manual items open (browser checklist, shutdown, Node 20/22 and Windows CI after push); hook cwd drive-letter fix by human; IMPLEMENTATION_PLAN.md kept | human
2026-12-18 | pr-generation | CHANGELOG and pr-description.md approved; human approved commit, push of capstone2-claude and PR against main | human
