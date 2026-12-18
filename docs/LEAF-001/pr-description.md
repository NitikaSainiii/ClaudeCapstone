# feat: implement Leaf and Pot plant shop (LEAF-001)

Base: `main`. Head: `capstone2-claude`.

## Summary

This PR delivers LEAF-001, a small plant-shop web app. Users can add items, search, place purchase orders, rate items and open Markdown receipts. It uses Node 20+ and strict TypeScript with the built-in `http` server, plain HTML and JSON-file storage. It has no runtime dependencies.

It was built by an 11-stage agentic SDLC pipeline, and each stage was human-approved. The branch carries the code and tests, the pipeline tooling, and the stage artifacts in `docs/LEAF-001/`. Money is integer cents, writes are atomic and serialised, input is validated and escaped, and the server binds to loopback only.

## Changes Made

Every file in `git diff --name-status main...HEAD` is covered below. Two further files are changed by this stage: `CHANGELOG.md` gets its `[Unreleased]` entry, and `docs/LEAF-001/pr-description.md` is this file.

**Application code (`src/`, all added):** `client-script.ts`, `config.ts`, `database-parse.ts`, `database-store.ts`, `error-mapping.ts`, `errors.ts`, `escape.ts`, `handlers.ts`, `headers.ts`, `http-adapter.ts`, `items.ts`, `money.ts`, `node-file-system.ts`, `orders.ts`, `pages.ts`, `ratings.ts`, `receipt-store.ts`, `receipt.ts`, `router.ts`, `server.ts`, `shop-service.ts`, `system-clock.ts`, `types.ts`, `validation.ts`, `write-queue.ts`.
Reason: the shop implemented in layers. The core is pure and I/O goes through injected interfaces. Only `server.ts` touches `process`.

**Tests (`__tests__/`, all added):**
- Config: `vitest.config.ts`.
- Fixtures: `fixtures/.gitkeep`, `builders.ts`, `fake-file-system.ts`, `fixed-clock.ts`, `http-harness.ts`.
- Integration: `integration/.gitkeep`, `api-flows`, `capacity`, `database-store`, `http-security`, `node-file-system`, `receipt-content`, `shop-service` and `startup` tests.
- Unit: `unit/.gitkeep`, `client-script`, `config`, `database-parse`, `database-store`, `error-mapping`, `errors`, `escape`, `handlers`, `headers`, `http-adapter`, `items`, `money`, `no-only-skip`, `node-file-system`, `orders`, `package-guard`, `pages`, `ratings`, `receipt-store`, `receipt`, `router`, `shop-service`, `validation` and `write-queue` tests.

Reason: 223 tests that trace every FR and NFR to a test case.

**Build, lint and CI config (added):** `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `eslint.config.mjs`, `.prettierrc`, `.github/workflows/nodejs.yml`.
Reason: toolchain, the pinned `vitest` 4.1.12, `engines.node >=20.19.0`, and a CI matrix of Node 20.x and 22.x plus a Windows job.

**Project docs (added):** `AGENTS.md`, `CLAUDE.md`, `README.md`, `CHANGELOG.md`.
Reason: conventions, usage and the documented product limits, and the changelog.

**Stage artifacts (`docs/LEAF-001/`, added):** `user-story.md`, `intake-summary.md`, `requirements.md`, `architecture.md`, `api-design.md`, `design-review.md`, `impl-plan.md`, `test-cases.md`, `development-report.md`, `code-review.md`, `verification.md`.
Reason: the approved record for each stage.

**Workflow state and tooling (added):** `workflow/artifact-paths.mjs`, `workflow/hook-utils.mjs`, `workflow/stages.mjs`, `workflow/workflow-state.json`.
Reason: stage definitions and the gate state.

**Claude hooks (`.claude/hooks/`):** added `gate-guard.mjs`, `load-workflow-state.mjs`, `post-edit-check.mjs`, `pre-commit-pr.mjs`, `pre-phase.mjs`; modified `deny-env-access.mjs`.
Reason: enforce the approval gates, pre-commit checks and the secrets policy.

**Claude settings (`.claude/settings.json` modified).**
Reason: wire up hooks and permissions.

**Claude agents (`.claude/agents/`):**
- Added: `api-design.md`, `architecture.md`, `code-review.md`, `design-review.md`, `development.md`, `intake.md`, `orchestrator.md`, `planning.md`, `pr-generation.md`, `requirements.md`, `testing-design.md`, `testing.md`.
- Deleted: `architect.md`, `code-reviewer.md`, `design-reviewer.md`, `implementer.md`, `planner.md`, `pr-author.md`, `requirements-analyst.md`.

Reason: one agent per pipeline stage replaces the earlier role-named agents.

**Claude commands (`.claude/commands/`):** modified `1-requirements.md`, `2-architecture.md`, `3-design-review.md`, `4-impl-plan.md`, `5-implement.md`, `6-code-review.md`, `7-verify.md`, `8-pull-request.md`; added `sdlc.md`, `status.md`.
Reason: align the commands with the stage pipeline and add `/sdlc` and `/status`.

**Claude memory (`.claude/memory/`, all added):** `architecture-principles.md`, `conventions.md`, `decisions.md`, `glossary.md`, `known-risks.md`, `repository-context.md`.
Reason: persistent project context and the decision log.

**Claude rules (`.claude/rules/`):** added `artifact-routing.md`, `coding.md`, `plant-shop.md`, `sdlc-workflow.md`, `security.md`; modified `testing.md`; deleted `doc-sync.md`.
Reason: the pipeline, coding and security rules. `doc-sync.md` is removed along with the skill that used it.

**Claude skills (`.claude/skills/`):**
- Added: `architecture-design/SKILL.md`, `code-review/SKILL.md`, `design-review/SKILL.md`, `implementation-planning/SKILL.md`, `pr-generation/SKILL.md`, `requirements-analysis/SKILL.md`, `requirements-analysis/questions.md`, `test-design/SKILL.md`, `verify-plant-shop/SKILL.md`.
- Deleted: `verify-doc-sync/SKILL.md`.

Reason: playbooks for each stage, replacing the doc-sync verification skill.

## Test Evidence

The figures below come from `docs/LEAF-001/verification.md`. They were run on Windows 11 with Node 26.15.0, which was the only Node installed. They cover both the working tree and a clean copy of it.

| Command | Exit | Output |
|---|---|---|
| `npm run lint` | 0 | no findings, no warnings |
| `npm run prettier:check` | 0 | `All matched files use Prettier code style!` |
| `npm run check-types` | 0 | no output |
| `npm run build` | 0 | `build/server.js` created |
| `npm test` | 0 | `Test Files  24 passed (24)`, `Tests  174 passed (174)` |
| `npm run test:integration` | 0 | `Test Files  8 passed (8)`, `Tests  49 passed (49)` |
| `npm run test:coverage:all` | 0 | `Test Files  32 passed (32)`, `Tests  223 passed (223)`; thresholds met |
| `npm audit --audit-level=high` | 0 | `found 0 vulnerabilities` |

Coverage on `src/**` (gate 90%, `src/server.ts` excluded by design):

```
All files          |   98.88 |    98.24 |   99.49 |   98.85 |
Statements   : 98.88% ( 623/630 )
Branches     : 98.24% ( 335/341 )
Functions    : 99.49% ( 196/197 )
Lines        : 98.85% ( 603/610 )
```

NFR-8 p95 (1,000 items and 10,000 orders seeded; 100 searches and 100 page loads; targets 200 ms search and 500 ms page):

```
MEASURED p95 search=3.8ms (target 200ms) page=9.8ms (target 500ms)
```

Across five runs, search p95 was 3.8 to 12.0 ms and page p95 was 3.6 to 13.8 ms. These come from one local machine.

Other checks in `verification.md`:
- The clean-copy run (`npm ci`, then lint, prettier, types, unit, integration, build, coverage and audit) matched the working-tree results, with 223 tests passing.
- The receipt content-quality tests TC-182 to TC-191 passed.
- A live smoke run of add, search, order, rating and receipt, plus hostile-input probes (XSS, `__proto__`, control characters, over-cap numbers, oversized body, bad content type, foreign Host and Origin, path traversal), behaved as expected.

CI run link: not available yet. Nothing was pushed before this PR, so CI has not run. The link will be added once the workflow runs on push.

## Known Limitations

- **Node 20.x, Node 22.x and the Windows CI job were not run locally** (NFR-13, TC-200). They run on push. The `vitest` 4.1.12 pin and `engines.node >=20.19.0` (CR-01) are unproven until CI passes.
- **Browser checklist not done** (NFR-14, NFR-15, TC-201, TC-202). The browser results table for Chrome, Edge and Firefox is blank. The automated parts, TC-129 and TC-130, pass. The human reading of the README limits (TC-204) is also unconfirmed.
- **Graceful SIGINT and SIGTERM shutdown has no result** (CR-03). No automated test covers it, and `src/server.ts` and `drain` are excluded or uncovered. A signal sent from Git Bash on Windows did not trigger the handler. Manual steps are in `verification.md` section 8.1.
- **Accepted open review items:** CR-04 (the Host check is case-sensitive and fails closed), CR-08 to CR-16 as listed in `code-review.md` section 8. CR-05 (no `fsync`) is accepted and documented in the README.
- **API JSON shows `"description": null`** when a description is absent. Pages and receipts show `Not Found`.
- **Product limits (documented in the README):** one process per data directory, and no restock path.
- **Not committed before verification.** A clean clone with `core.autocrlf=false` was not possible, so the clean-copy run on Windows stands in for it.
- **p95 numbers** are from one local machine and are not a guarantee on CI hardware.

## Reviewer Checklist

- [ ] CI is green: `build` job on Node 20.x and 22.x, and the `windows` job
- [ ] Run `npm ci`, then `npm run lint`, `npm run check-types`, `npm run build` and `npm run test:coverage:all` locally; coverage is at least 90%
- [ ] `npm audit --audit-level=high` is clean and `package.json` has no runtime `dependencies`
- [ ] Browser checklist TC-201 and TC-202 done in Chrome, Edge and Firefox
- [ ] Graceful shutdown checked manually on POSIX or a real console (`verification.md` section 8.1)
- [ ] README limits read and confirmed (TC-204)
- [ ] Accepted open items CR-04 and CR-08 to CR-16 are acceptable to defer
- [ ] No secrets in the diff
- [ ] Every file in the diff is accounted for under Changes Made

🤖 Generated with [Claude Code](https://claude.com/claude-code)
