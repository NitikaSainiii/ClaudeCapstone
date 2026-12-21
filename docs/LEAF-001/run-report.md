# LEAF-001 Run Report

Handoff record for the pipeline run: one section per stage, then cost. Facts come from the stage artifacts, `workflow/workflow-state.json`, `.claude/memory/decisions.md` and `git log`. Written 2026-12-20.

**Model note.** Each section gives the model the agent is configured with now (the `model:` line in `.claude/agents/`). That line was added after the run. During the run every agent used the default model, Claude Sonnet 5.5 (see the cost section), so the configured model is the plan for future runs, not what produced these artifacts.

## Summary: inputs, decisions, artifacts and handoffs

The sections below give the detail for each row.

| # | Stage (agent / model) | Input | Decisions made (by whom) | Artifact | Handed to |
|---|---|---|---|---|---|
| 1 | intake (haiku) | `user-story.md`, `AGENTS.md` | Defaults for Q1 to Q16 and the readiness verdict (specialist proposes, human approves) | `intake-summary.md` | requirements |
| 2 | requirements (sonnet) | intake summary, user story, human answers | Price cap 0 to 1000, stock cap 0 to 10000, order quantity 1 to 20, one item per order, `.corrupt` backup, oversell 409, stock-0 items hidden (human) | `requirements.md` (FR-1..20, NFR-1..18) | architecture |
| 3 | architecture (opus) | `requirements.md`, `package.json`, architecture principles | ODP-1 rating with 1 decimal, ODP-3 no thousands separator (human); ODP-2, ODP-4..8 deferred | `architecture.md` | api-design |
| 4 | api-design (sonnet) | `requirements.md`, `architecture.md` | Routes, status codes, error body, limits, escaping, receipt format (human approves; ODP-5..8 provisional) | `api-design.md` | design-review |
| 5 | design-review (opus) | requirements, architecture, api-design, `known-risks.md` | DR-1..DR-36, ODP-2, ODP-4..8, NDP-1..5 (human accepted all recommendations) | `design-review.md`, updated architecture, api-design, requirements | planning |
| 6 | planning (sonnet) | architecture, api-design, design-review | Wave order, task split, P-1..P-5 (human accepted defaults) | `impl-plan.md` (7 waves, 35 tasks) | testing-design |
| 7 | testing-design (sonnet) | `requirements.md`, `impl-plan.md` | Test level per requirement (human approves; unlocks `src/`) | `test-cases.md` (204 TCs), 32 skeleton test files | development |
| 8 | development (sonnet) | `impl-plan.md`, `test-cases.md`, `design-review.md`, `requirements.md` | Each wave approved by the human; not-found contract, W5-1 | `development-report.md`, `src/`, `__tests__/` | code-review |
| 9 | code-review (opus) | `git diff main...HEAD`, all artifacts | 16 findings CR-01..16; fix CR-01, 02, 03, 05, 06, 07, accept the rest (human) | `code-review.md` | testing |
| 10 | testing (sonnet) | whole repo, CI workflow | What counts as verified, and the manual items | `verification.md` | pr-generation |
| 11 | pr-generation (haiku) | `git log`, diff, `verification.md`, `code-review.md` | Approval of commit, push and PR (human) | `pr-description.md`, `CHANGELOG.md` | end of pipeline |

**How handoffs work.** Each specialist reads only the previous artifacts plus the rules and memory files. The orchestrator records each approved decision in `workflow/workflow-state.json` and `.claude/memory/decisions.md`, then advances `currentStage`. Every section below ends with a "Do not change" note for the next stage.

## 1. intake

- **Agent / model:** `intake` / haiku (ran on Sonnet 5.5)
- **Inputs:** `user-story.md`, `AGENTS.md`
- **What it did:**
  - Restated the story, listed actors, goals and assumptions.
  - Raised 16 open questions (Q1 to Q16), each with a recommended default.
  - Listed risk flags (security, data, concurrency).
  - Verdict: Ready, conditional on the human accepting or changing the Q1 to Q16 defaults.
- **Decisions:** summary approved; defaults to be confirmed in requirements.
- **Open items:** none carried; the questions moved to requirements.
- **Handoff:** next stage `requirements`. Read `intake-summary.md`. Do not change: the questions and their defaults (they feed the requirements clarifications log).

## 2. requirements

- **Agent / model:** `requirements` / sonnet
- **Inputs:** `intake-summary.md`, the human's answers to Q1 to Q16
- **What it did:**
  - Wrote 20 functional requirements (FR-1 to FR-20) and 18 non-functional (NFR-1 to NFR-18) with Given/When/Then.
  - Added a clarifications log, out-of-scope list and a traceability stub.
- **Decisions:** caps price 0 to 1000, stock 0 to 10000, order quantity 1 to 20; one item per order; `.corrupt` backup; OQ-4 oversell returns 409; OQ-7 stock-0 items hidden from search.
- **Open items:** none blocking; later stages added requirement changes through the design review.
- **Handoff:** next stage `architecture`. Read `requirements.md`. Do not change the FR/NFR numbering: every later artifact and test cites it.

## 3. architecture

- **Agent / model:** `architecture` / opus (ran on Sonnet 5.5)
- **Inputs:** `requirements.md`
- **What it did:**
  - Produced component and sequence diagrams (Mermaid), a component table and the error model.
  - Gave technology choices with alternatives, file layout and FR/NFR-to-component traceability.
  - Raised design decisions ODP-1 to ODP-8 for the human.
- **Decisions:** ODP-1 average rating shown with one decimal; ODP-3 no thousands separator (`$1000.00`); ODP-2 and ODP-4 to ODP-8 deferred to design review.
- **Open items:** ODP-2, ODP-4 to ODP-8 (closed in design review).
- **Handoff:** next stage `api-design`. Read `architecture.md`, `requirements.md`. Do not change: I/O at the edges, only `server.ts` touches `process`, no runtime dependencies, money in integer cents.

## 4. api-design

- **Agent / model:** `api-design` / sonnet
- **Inputs:** `requirements.md`, `architecture.md`
- **What it did:**
  - Defined the route table (pages and API routes), status codes and the uniform error body.
  - Fixed validation limits, HTML-escaping rules and the receipt format, with examples.
  - Added route-to-requirement traceability.
- **Decisions:** approved; details depending on ODP-5 to ODP-8 stayed provisional.
- **Open items:** ODP-5 to ODP-8 (closed in design review).
- **Handoff:** next stage `design-review`. Read `api-design.md`, `architecture.md`. Do not change the receipt template or the error body shape without a design-review decision.

## 5. design-review

- **Agent / model:** `design-review` / opus (ran on Sonnet 5.5)
- **Inputs:** `architecture.md`, `api-design.md`, `requirements.md`
- **What it did:**
  - Stress-tested shop-specific risks (concurrency, corrupt data, escaping, path traversal).
  - Proposed fixes numbered DR-1 to DR-36 and checked for contradictions and untestable requirements.
  - Updated architecture, api-design and requirements with change logs.
- **Decisions:** all recommendations accepted: ODP-2 p95 over 100 requests; ODP-4 no backup on a missing file, timestamped backup on a corrupt one; ODP-5 receipt first, then data file; ODP-6 400 `UNSUPPORTED_MEDIA_TYPE`; ODP-7 rating control per search row; ODP-8 404 for a bad or unknown receipt ID; NDP-1 to NDP-5 (client script plus noscript, injected Logger, description on receipt, manual browser checklist, no restock).
- **Open items:** DR-23 (CI coverage and Windows job) passed to planning.
- **Handoff:** next stage `planning`. Read `design-review.md` and the updated `architecture.md`, `api-design.md`, `requirements.md`. Do not change DR-1 to DR-36 without a recorded decision.

## 6. planning

- **Agent / model:** `planning` / sonnet
- **Inputs:** approved design artifacts, `design-review.md`
- **What it did:**
  - Wrote the Definition of Done and a dependency graph.
  - Split the work into 7 waves and 35 tasks, with blocked tasks, a Node-20-safe API list and schedule risks.
  - Listed open questions P-1 to P-5 with recommended defaults.
- **Decisions:** impl-plan approved; P-1 to P-5 proceed on the defaults (Windows CI job, keep the `@types/node` pin, `PORT` and `LEAF_DATA_DIR`, minimal README, human runs the browser checklist).
- **Open items:** none.
- **Handoff:** next stage `testing-design`. Read `impl-plan.md`, `requirements.md`, `design-review.md`. Do not change wave order or task IDs (T1.1 to T7.4); the development reports cite them.

## 7. testing-design

- **Agent / model:** `testing-design` / sonnet
- **Inputs:** `impl-plan.md`, `requirements.md`, `design-review.md`
- **What it did:**
  - Wrote 204 test cases (TC-1 to TC-204), traceability from every FR/NFR and DR to a TC, and notes for development.
  - Created 32 skeleton test files containing only `it.todo`.
- **Decisions:** approved; `src/` and `__tests__/` unlocked for development.
- **Open items:** none. (TC-205 to TC-207 were added later by the code-review fixes, making 207.)
- **Handoff:** next stage `development`. Read `test-cases.md`, `impl-plan.md`. Do not change: TC IDs (kept in test names), and no `.only` or `.skip`.

## 8. development

- **Agent / model:** `development` / sonnet
- **Inputs:** `impl-plan.md`, `test-cases.md`, skeleton tests, earlier design artifacts
- **What it did:**
  - Implemented the 7 waves one at a time, code and tests together: foundation, storage, core domain, receipt and service, HTTP edge, entry point and CI wiring, final integration.
  - Turned every `it.todo` into a real test.
  - Appended each wave to `development-report.md` with real command output.
  - Final gate: 223 tests, 98.85% lines, 98.24% branches (after the code-review fixes).
- **Decisions:** each wave approved separately. Wave 1: `readFile` returns `undefined` for not found. Wave 2: parser also rejects ratings that point at no item. Wave 3: `findItemById` shared from `ratings.ts`. Wave 4: service built with `await createShopService`. Wave 5: W5-1 `addRating` returns `{ rating, averageRating }`. Waves 6 and 7 approved; no defects found in `src/`.
- **Open items:** commits were blocked by the pre-commit hook until it was fixed on 2026-12-18; browser checklist handed to testing.
- **Handoff:** next stage `code-review`. Read `development-report.md`, `src/`, `__tests__/`. Do not change production code from the review stage; the reviewer only records findings.

## 9. code-review

- **Agent / model:** `code-review` / opus (ran on Sonnet 5.5)
- **Inputs:** the branch diff, all earlier artifacts, `.claude/rules/*.md`
- **What it did:**
  - Reviewed against a 7-area checklist and tried to break the code (hostile names, huge numbers, oversize bodies, traversal).
  - Recorded 16 findings: 0 Critical, 1 High, 2 Medium, 7 Low, 6 Info, with a requirement-to-code-to-test table.
- **Decisions:** CR-01 pin a vitest version that supports Node 20 (4.1.12, `engines.node >=20.19.0`); CR-02 amend DR-1 to match the code; CR-03 add startup tests TC-206 and TC-207, shutdown stays manual; CR-05 accept no fsync; CR-06 single-line description input; CR-07 add a fourth log event for a corrupt start (TC-205).
- **Open items:** CR-04, CR-08 to CR-16 open and accepted.
- **Handoff:** next stage `testing`. Read `code-review.md`, `development-report.md` (section "Code-review fixes"). Do not change: the accepted findings list.

## 10. testing

- **Agent / model:** `testing` / sonnet
- **Inputs:** `code-review.md`, the working tree, `.claude/skills/verify-plant-shop`
- **What it did:**
  - Ran every gate command, a clean-copy CI-equivalent run, the receipt content check and a live smoke run with hostile-input probes.
  - Measured p95 (search and page load) far under the 200 ms and 500 ms targets.
  - Built a requirement-to-evidence matrix.
- **Decisions:** verification approved with manual items open.
- **Open items:** Node 20 and 22 and the Windows CI job; browser checklist TC-201 and TC-202; TC-204 README read by the human; graceful SIGINT/SIGTERM shutdown (manual steps in `verification.md` section 8.1).
- **Handoff:** next stage `pr-generation`. Read `verification.md`, `code-review.md`. Do not claim the open items as passed.

## 11. pr-generation

- **Agent / model:** `pr-generation` / haiku (ran on Sonnet 5.5)
- **Inputs:** all artifacts, `git log`
- **What it did:**
  - Wrote the `CHANGELOG.md` entry and `pr-description.md`.
  - After human approval, the work was committed and the branch pushed. [PR #1](https://github.com/NitikaSainiii/ClaudeCapstone/pull/1) is open against `main`.
- **Decisions:** CHANGELOG and `pr-description.md` approved; human approved commit, push and the PR.
- **Open items:** the same manual items as testing; CI results for the PR are not recorded here.
- **Handoff:** end of pipeline (`workflow-state.json`: COMPLETE). Read `pr-description.md`. Do not change the approved artifacts; new work needs a new ticket or a recorded change request.

## Cost and usage

Estimated, from saved transcripts. Source: output of `npm run usage:report`, run on 2026-12-20. Rates are from `workflow/pricing.json`, copied from the Anthropic pricing page. This is not a bill, and the figures grow as the session continues.

**By model** (584 messages, each counted once by message ID)

| Model | Messages | Input | Output | Cache read | Cache write | Est. cost |
|---|---:|---:|---:|---:|---:|---:|
| claude-sonnet-5-5 | 581 | 1,400 | 798,707 | 48,507,574 | 3,249,321 | $23.13 |
| claude-haiku-5-5 | 3 | 6 | 1,829 | 14,716 | 24,968 | under $0.01 |
| Total | 584 | 1,406 | 800,536 | 48,522,290 | 3,274,289 | $23.13 |

**By agent**

| Agent (stage) | Messages | Output tokens | Est. cost |
|---|---:|---:|---:|
| main session (orchestrator and everything else in the main thread) | 310 | 207,142 | $11.13 |
| development (8) | 148 | 228,915 | $5.14 |
| design-review (5) | 27 | 118,358 | $1.98 |
| code-review (9) | 27 | 38,327 | $0.94 |
| requirements (2) | 15 | 41,431 | $0.74 |
| testing-design (7) | 6 | 44,674 | $0.74 |
| architecture (3) | 8 | 35,890 | $0.57 |
| testing (10) | 18 | 19,948 | $0.56 |
| planning (6) | 6 | 24,571 | $0.54 |
| api-design (4) | 5 | 22,560 | $0.37 |
| pr-generation (11) | 4 | 10,879 | $0.22 |
| general-purpose | 3 | 3,038 | $0.14 |
| intake (1) | 4 | 2,974 | $0.07 |
| web-fetch (pricing lookup, Haiku 5.5) | 3 | 1,829 | under $0.01 |
| **Total** | **584** | **800,536** | **$23.13** |

Notes: the figures cover the whole project folder's transcripts, including work after the pipeline finished (the model and README changes and this report). Most cost is cache reads of long contexts in the main session and `development`. Moving `architecture`, `design-review` and `code-review` to Opus would raise their cost, since Opus rates are about twice Sonnet's on every token type; intake and pr-generation on Haiku would cost a small fraction of their current figures.
