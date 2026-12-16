# Implementation Plan: Agentic SDLC with Claude Code (Capstone 2)

**Use case:** Automated SDLC pipeline, demonstrated on a small plant-shop web app ("Leaf & Pot", placeholder name)
**Driver:** Claude Code in VS Code (agents, commands, rules, skills, memory, hooks)
**Ticket ID used for all artifacts:** `LEAF-001` (a local ID that replaces a Jira key)

---

## 0. How to use this file

1. Put this file in the repo root as `IMPLEMENTATION_PLAN.md`. The repo already contains the starter `.claude/` folder.
2. Open the repo in VS Code and start Claude Code (terminal: `claude`). Press `Shift+Tab` until **Plan mode** is on.
3. Paste the kickoff prompt from §13.
4. Claude Code builds the project **one milestone at a time (M0 to M9)**. After each milestone it must stop, show what it did and the acceptance results, and wait for the human to type `approve`.
5. When M9 is done, run the SDLC itself (Part B, §9 onward) using `/sdlc` or the numbered commands.

### Rules for Claude Code while executing this plan

- Do **not** write any application code (`src/**`) during the bootstrap (M0 to M9). The app is written by the pipeline in Step 5, with approvals. The bootstrap builds only the toolchain, the agent kit and the guard-rails.
- No runtime dependencies. Dev dependencies only (TypeScript, Vitest, ESLint, Prettier and their types).
- Never read, print or edit `.env*` files.
- Do not commit, push or open a PR unless the milestone says so and the human approves.
- Every hook and script must be **cross-platform Node (`.mjs`)**. Do not use `.sh` files, because the human may be on Windows.
- Report real command output. Never state that something passed without running it.

---

## 1. What the capstone asks (the contract)

| Doc requirement | Where this plan satisfies it |
|---|---|
| SDLC driven by agents, prompts, instructions, skills, hooks | `.claude/agents`, `commands`, `CLAUDE.md` + `rules` + `memory`, `skills`, `settings.json` + `hooks` (M2 to M7) |
| 1 Requirements: read story, AI asks questions, human answers, `requirements.md` committed | Step 1 (§10), commit gate |
| 2 Architecture: components, technology, data flow, `architecture.md` | Step 2 |
| 3 Design Review: risks and gaps, `design-review.md`, update architecture | Step 3 |
| 4 Impl planning: prioritised, dependency-ordered, blocked tasks, `impl-plan.md` | Step 4 |
| 5 Implementation: AI proposes, human approves, working code | Step 5, wave-by-wave approvals |
| 6 Review: 7-point checklist, findings addressed | Step 6 |
| 7 Verify: unit + integration tests, **content quality check of the output document** | Step 7 (the order receipt is the output document) |
| 8 PR: Summary, Changes Made, Test Evidence, Known Limitations, Reviewer Checklist, changelog | Step 8 |
| Capstone 2: same scope with Claude, separate implementation and artifacts | Own repo and branch `capstone2-claude`; nothing shared with the Copilot submission |

Artifact file names follow the doc exactly: `requirements.md`, `architecture.md`, `design-review.md`, `impl-plan.md`.

---

## 2. Fixed decisions

| Topic | Decision |
|---|---|
| App | Small plant shop: Add Item page, Search page, purchase order, optional rating, order receipt (Markdown) |
| Stack | Node 20+ and TypeScript (ESM), Node built-in `http` server, plain HTML pages, JSON-file storage |
| Test tool | Vitest, with `@vitest/coverage-v8` |
| Story source | Local file `docs/LEAF-001/user-story.md` (no Jira or Confluence MCP) |
| Artifact folder | `docs/LEAF-001/` |
| PR | Real GitHub repo owned by the human, branch `capstone2-claude`, base `main`, opened with the `gh` CLI after approval |
| Orchestrator | Runs as the **main session agent** (see §4.1), not as a subagent |

---

## 3. Target repository layout

```
.
├── CLAUDE.md                       # imports AGENTS.md, memory, rules
├── AGENTS.md                       # project conventions (tool-neutral)
├── CHANGELOG.md                    # Keep a Changelog, with [Unreleased]
├── IMPLEMENTATION_PLAN.md          # this file
├── package.json  tsconfig.json  eslint.config.mjs  .prettierrc  .gitignore
├── .github/workflows/nodejs.yml    # CI
├── .claude/
│   ├── settings.json
│   ├── agents/        orchestrator, intake, requirements, architecture, api-design,
│   │                  design-review, planning, testing-design, development,
│   │                  code-review, testing, pr-generation        (12)
│   ├── commands/      sdlc, status, 1-requirements ... 8-pull-request   (10)
│   ├── skills/        8 playbooks (one folder each, with SKILL.md)
│   ├── rules/         sdlc-workflow, security, coding, testing, artifact-routing, plant-shop
│   ├── memory/        repository-context, decisions, architecture-principles,
│   │                  known-risks, glossary, conventions
│   └── hooks/         deny-env-access, format-edited-ts (existing)
│                      load-workflow-state, gate-guard, pre-phase, pre-commit-pr, post-edit-check (new)
├── workflow/
│   ├── stages.mjs                  # single source of truth: stage order and artifacts
│   ├── workflow-state.json         # live state
│   └── artifact-paths.mjs          # safe path resolution for docs/<ID>/
├── docs/LEAF-001/                  # user-story.md + all generated artifacts
├── src/                            # created by Step 5 only
├── __tests__/ unit/ integration/ fixtures/ vitest.config.ts
└── data/                           # runtime JSON (git-ignored)
```

---

## 4. Design rules for the agent system (read before building the agents)

### 4.1 Orchestrator vs specialist agents

- Subagents run in isolated context and **cannot ask the human questions or spawn other subagents**.
- Therefore the **orchestrator runs in the main session** (settings key `"agent": "orchestrator"`, or `claude --agent orchestrator`). Verify the exact mechanism in the installed version. **Fallback:** the `/sdlc` command does the same job from the main session.
- Only the orchestrator talks to the human (questions, approvals, `AskUserQuestion`) and updates `workflow-state.json`.
- Interactive phases use two calls to the specialist:
  1. **Draft call:** the specialist reads inputs and returns a numbered question list (each with a recommended default) or an artifact draft.
  2. The orchestrator relays the questions to the human, collects answers, then calls the specialist again with the answers to write the artifact.
- Each specialist owns exactly one artifact (or a small fixed set) and writes only to its path.

### 4.2 Approval gate protocol

Every phase ends the same way:
1. Specialist writes the artifact.
2. Orchestrator sets `status = AWAITING_APPROVAL`, summarises the artifact (max 10 lines), and lists decisions the human must make.
3. Human replies `approve` (or gives change requests, in which case the specialist revises and the gate repeats).
4. On `approve`, the orchestrator adds the stage to `approvedStages`, records the decision with date, sets `currentStage` to the next stage. The Edit permission prompt on `workflow-state.json` is the second, visible confirmation.

### 4.3 Stage order (defined once in `workflow/stages.mjs`)

| # | Stage | Capstone step | Artifact(s) in `docs/LEAF-001/` |
|---|---|---|---|
| 1 | `intake` | 1 | `intake-summary.md` |
| 2 | `requirements` | 1 | `requirements.md` |
| 3 | `architecture` | 2 | `architecture.md` |
| 4 | `api-design` | 2 | `api-design.md` |
| 5 | `design-review` | 3 | `design-review.md` |
| 6 | `planning` | 4 | `impl-plan.md` |
| 7 | `testing-design` | 4 | `test-cases.md` (+ skeleton tests) |
| 8 | `development` | 5 | `development-report.md` + code |
| 9 | `code-review` | 6 | `code-review.md` |
| 10 | `testing` | 7 | `verification.md` |
| 11 | `pr-generation` | 8 | `pr-description.md`, `CHANGELOG.md` |

---

## 5. Milestones: Part A, build the kit (Claude Code does this)

Each milestone lists **tasks** and **acceptance checks**. Stop after each one.

### M0. Baseline and repo preparation

Tasks:
- Confirm the working directory contains the starter `.claude/` folder. List what exists.
- Confirm `git` is initialised and a remote exists. If not, tell the human what to run; do not guess a remote URL.
- Create branch `capstone2-claude` from `main` (human approves).
- Create `.gitignore`: `node_modules/`, `build/`, `coverage/`, `data/`, `.env`, `.env.*`, `.claude/settings.local.json`.
- Write a short status note listing **kept / changed / new** files (use §6 as the guide).

Acceptance: `git status` clean apart from planned files; branch name correct.

### M1. Toolchain scaffold (no app code)

Tasks:
- `package.json` with `"type": "module"`, `engines.node >=20`, and these scripts (the verify skill depends on exact names):

| Script | Purpose |
|---|---|
| `lint` | ESLint over `src` and `__tests__` |
| `prettier:check` / `prettier` | check / write for `src`, `__tests__` |
| `check-types` | `tsc --noEmit` |
| `build` | `tsc -p tsconfig.build.json` into `build/` |
| `start` | `node build/server.js` |
| `test` | Vitest, unit only, `--passWithNoTests` |
| `test:integration` | Vitest, integration only, `--passWithNoTests` |
| `test:coverage:all` | unit + integration with coverage on `src/**` (threshold lines and branches 90 %, entry point excluded) |

- Dev dependencies only: `typescript`, `vitest`, `@vitest/coverage-v8`, `eslint`, `@eslint/js`, `typescript-eslint`, `prettier`, `@types/node`. Record the installed versions in `memory/repository-context.md`.
- `tsconfig.json` (strict, ES2022, NodeNext), `tsconfig.build.json`, `eslint.config.mjs`, `.prettierrc`, `__tests__/vitest.config.ts`.
- `.github/workflows/nodejs.yml`: checkout, setup-node (matrix 20.x and 22.x), `npm ci`, then lint, prettier:check, check-types, test, test:integration, build, `npm audit --audit-level=high`.

Acceptance (run for real and show output): `npm ci`, `npm run lint`, `prettier:check`, `check-types`, `test`, `test:integration` all exit 0 on the empty project. `build` may be skipped until `src/` exists; say so.

### M2. Instruction layer: `AGENTS.md`, `CLAUDE.md`, rules, memory

Tasks:
- `AGENTS.md`: purpose, tech stack, commands, conventions (naming, error handling, no runtime deps, process boundary), definition of done, approval-gate rule.
- `CLAUDE.md`: a short file importing `@AGENTS.md`, `@.claude/memory/*.md` and the key rules, plus a "current workflow" pointer to `workflow/workflow-state.json`.
- `.claude/rules/` (concise, imperative, one topic each):
  - `sdlc-workflow.md`: stage order (from §4.3), the gate protocol (§4.2), and "never skip or reorder".
  - `security.md`: secrets, input validation, output escaping, error messages leak nothing, `.env` off limits.
  - `coding.md`: strict TS, small pure functions, I/O at the edges, exhaustive `switch`, typed errors with `{ cause }`.
  - `testing.md`: **keep the existing file**; extend it with the receipt content-check requirement.
  - `artifact-routing.md`: which artifact goes where (table in §4.3); markdown outside `docs/LEAF-001/` is only allowed for root files.
  - `plant-shop.md`: replaces `doc-sync.md`. App rules: validate before any write; only `server.ts`/entry point touches `process`; storage via injected file-system interface; all output HTML-escaped; money handled in integer cents; missing optional fields rendered as `Not Found`.
- `.claude/memory/` (each file under about 40 lines): `repository-context`, `decisions` (starts empty, orchestrator appends), `architecture-principles`, `known-risks`, `glossary`, `conventions`. Memory supports Jira/story and code and never overrides them.

Acceptance: `/memory` in Claude Code lists the imports; no rule contradicts another (the agent states it checked).

### M3. Workflow state and hooks

Tasks:

**`workflow/stages.mjs`**: exports the ordered stage list with `{ stage, step, artifacts[], requires }` from §4.3, plus the ticket ID. All hooks import it (DRY).

**`workflow/artifact-paths.mjs`**: `resolveArtifactPath(ticketId, fileName)` returns the absolute path inside `docs/<ticketId>/` and **throws** on `..`, absolute paths, or unknown file names.

**`workflow/workflow-state.json`** initial content:

```json
{
  "workflowId": "LEAF-001",
  "currentStage": "intake",
  "status": "NOT_STARTED",
  "approvedStages": [],
  "artifacts": {},
  "decisions": [],
  "risks": [],
  "blockers": [],
  "updatedAt": null
}
```

**Hooks** (all Node `.mjs`; read the tool call as JSON on stdin; exit code `2` blocks and the message on stderr is shown to Claude):

| Hook | Event and matcher | Behaviour |
|---|---|---|
| `deny-env-access.mjs` | PreToolUse, all tools | **Existing.** Keep as is. |
| `load-workflow-state.mjs` | SessionStart | Print current stage, status, approved stages and next action to stdout so the session starts oriented. If the file is missing or corrupt, print a clear warning (do not crash). |
| `gate-guard.mjs` | PreToolUse, `Write\|Edit` | Block markdown written outside `docs/LEAF-001/` (allowed exceptions: root `README.md`, `CHANGELOG.md`, `AGENTS.md`, `CLAUDE.md`, `IMPLEMENTATION_PLAN.md`, and anything under `.claude/`). Block unknown file names inside `docs/LEAF-001/`. Use `artifact-paths.mjs`. |
| `pre-phase.mjs` | PreToolUse, `Write\|Edit` | Map the target path to a stage via `stages.mjs`. Allow only if the **previous** stage is in `approvedStages`. Writes to `src/**` or `__tests__/**` require `testing-design` approved. Writing `workflow-state.json` is always allowed. |
| `pre-commit-pr.mjs` | PreToolUse, `Bash` | If the command is `git commit`: run `npm test` and `npm audit --audit-level=high`; block on failure. If `git push` or `gh pr create`: require `testing` in `approvedStages`, then run the same checks plus `npm run test:integration`. Otherwise allow. |
| `format-edited-ts.mjs` | PostToolUse, `Edit\|Write` | **Existing.** Keep as is. |
| `post-edit-check.mjs` | PostToolUse, `Edit\|Write` | For `src/**/*.ts`: run `npm run check-types`; for JSON files edited by Claude: confirm `JSON.parse` works. On failure, print the error to stderr (exit 2) so Claude fixes it. |

Acceptance (negative tests, show output for each):
1. Try writing `docs/LEAF-001/architecture.md` while `approvedStages` is empty: **blocked** by `pre-phase`.
2. Try writing `docs/random-notes.md`: **blocked** by `gate-guard`.
3. Try `Read(.env)`: **blocked**.
4. Start a new session: the state summary appears.
5. `resolveArtifactPath('LEAF-001', '../x.md')` throws.

### M4. The 12 agents (`.claude/agents/*.md`)

Each file: frontmatter (`name`, `description`, `tools`, optional `model`), then Role, Inputs, Process, Output structure, Rules, Gate. Minimum tools only. Start from the existing 7 agents, retargeted.

| Agent | Mode | Inputs | Output | Tools |
|---|---|---|---|---|
| `orchestrator` | main session | `workflow-state.json`, all rules | Runs stages in order, relays questions, enforces gates, updates state and `memory/decisions.md` | Read, Write, Edit, Grep, Glob, Bash, Agent, AskUserQuestion |
| `intake` | subagent | `user-story.md` | `intake-summary.md`: restated story, actors, goals, assumptions, open questions, risk flags, readiness verdict | Read, Grep, Glob, Write |
| `requirements` | 2-call | intake summary + answers | `requirements.md`: overview, clarifications log (question, answer, decider), `FR-n` with Given/When/Then, `NFR-n`, out of scope, assumptions, traceability stub with empty "Test(s)" column | Read, Grep, Glob, Write |
| `architecture` | subagent | requirements | `architecture.md`: goals, Mermaid component and sequence diagrams (add item, search, order), component table (module, responsibility, FR/NFR IDs, side effects), key types, error model, technology choices with alternatives, testing strategy, file layout, FR to component traceability, risks | Read, Grep, Glob, Write |
| `api-design` | subagent | requirements, architecture | `api-design.md`: routes, request and response schemas, status codes, uniform error body, validation limits (lengths, ranges), HTML-escaping rules, receipt format, examples | Read, Grep, Glob, Write |
| `design-review` | subagent | requirements, architecture, api-design | `design-review.md`: verdict, findings (ID, lens, severity, finding, decision, section affected), `DR-n` decisions, accepted and deferred items; then **updates** `architecture.md` and `api-design.md` with a change log citing `DR-n` | Read, Grep, Glob, Edit, Write |
| `planning` | subagent | architecture, api-design, design-review | `impl-plan.md`: Definition of Done, Mermaid dependency graph, waves, task table (ID, title, files, FR/DR refs, dependencies, size S/M/L, acceptance criteria), **blocked tasks and blockers**, deviations, schedule risks | Read, Grep, Glob, Write |
| `testing-design` | subagent | requirements, impl-plan | `test-cases.md`: `TC-n` per FR/NFR (happy path, "Not Found" and missing-field cases, validation, oversell, corrupt data file), matrix TC to FR; creates skeleton `__tests__/**` files with `it.todo` only | Read, Grep, Glob, Write |
| `development` | subagent | impl-plan, test-cases, rules | One wave per call: code and tests together; appends to `development-report.md` (files, results, deviations). Touches only task files; no new dependencies | Read, Grep, Glob, Edit, Write, Bash |
| `code-review` | subagent | git diff vs `main`, all artifacts | `code-review.md`: verdict, **7-area checklist** (Correctness, Security, Error Handling, Test Coverage, Code Clarity, DRY, Dependency Safety), findings table (ID, area, severity, `file:line`, scenario, fix), fills "Test(s)" column in `requirements.md`. **Does not edit production code** | Read, Grep, Glob, Edit, Write, Bash |
| `testing` | subagent | whole repo | `verification.md`: every command with real output, coverage, CI-equivalent clean-clone run, receipt content-quality check, requirement-by-requirement matrix, limitations | Read, Grep, Glob, Write, Bash |
| `pr-generation` | subagent | git log, diff, `verification.md`, `code-review.md` | `pr-description.md` with exactly the 5 required sections, `CHANGELOG.md` entry, Conventional Commits title. Opens the PR **only after approval** | Read, Grep, Glob, Edit, Write, Bash |

Acceptance: `/agents` lists all 12; each description is one sentence; no agent has a tool it does not need.

### M5. Skills (`.claude/skills/<name>/SKILL.md`)

One reusable playbook per artifact, each with a `description` that says **when** to use it, the steps, and the artifact template:

`requirements-analysis`, `architecture-design`, `design-review`, `implementation-planning`, `test-design`, `code-review` (contains the 7-area checklist table verbatim from the capstone doc), `verify-plant-shop` (**renamed from `verify-doc-sync`**; gate: lint, prettier, types, unit, integration, build, coverage 90 %, receipt content check), `pr-generation` (the 5 required sections and Keep a Changelog format).

Acceptance: every agent names the skill it uses; the verify skill's commands exactly match `package.json` scripts.

### M6. Slash commands (`.claude/commands/*.md`)

| Command | Runs | Notes |
|---|---|---|
| `/sdlc` | Orchestrator loop over all stages | Reads state, runs the next stage, stops at each gate |
| `/status` | Shows `workflow-state.json` in plain language | Read-only |
| `/1-requirements` | intake then requirements | Includes the question round |
| `/2-architecture` | architecture then api-design | |
| `/3-design-review` | design-review | |
| `/4-impl-plan` | planning then testing-design | |
| `/5-implement` | development, scope in `$ARGUMENTS` (default: next unblocked wave) | **Fix:** the starter uses `${input:scope}`, which is Copilot syntax |
| `/6-code-review` | code-review | |
| `/7-verify` | testing | |
| `/8-pull-request` | pr-generation | |

Each command: one-line `description`, which agent it calls, the artifact it must produce, "stop for my approval".

### M7. `settings.json` wiring

```json
{
  "agent": "orchestrator",
  "permissions": {
    "allow": [
      "Bash(npm run lint)", "Bash(npm run check-types)", "Bash(npm run prettier:check)",
      "Bash(npm run build)", "Bash(npm test)", "Bash(npm run test:*)", "Bash(npm ci)",
      "Bash(npm ls:*)", "Bash(npm audit:*)", "Bash(npx vitest run:*)",
      "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)", "Bash(git branch:*)"
    ],
    "ask": [
      "Bash(git add:*)", "Bash(git commit:*)", "Bash(git push:*)", "Bash(gh pr create:*)"
    ],
    "deny": [
      "Read(./.env)", "Read(./.env.*)", "Edit(./.env)", "Edit(./.env.*)",
      "Bash(rm -rf:*)", "Bash(rm -r:*)", "Bash(del /s:*)", "Bash(rmdir /s:*)",
      "Bash(Remove-Item -Recurse:*)", "Bash(git push --force:*)", "Bash(git push -f:*)",
      "Bash(git reset --hard:*)", "Bash(git clean:*)", "Bash(npm publish:*)"
    ]
  },
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/load-workflow-state.mjs\"" }] }],
    "PreToolUse": [
      { "matcher": "Read|Edit|Write|Bash|Grep|Glob", "hooks": [{ "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/deny-env-access.mjs\"" }] },
      { "matcher": "Write|Edit", "hooks": [
        { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/gate-guard.mjs\"" },
        { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/pre-phase.mjs\"" } ] },
      { "matcher": "Bash", "hooks": [{ "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/pre-commit-pr.mjs\"" }] }
    ],
    "PostToolUse": [
      { "matcher": "Edit|Write", "hooks": [
        { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/format-edited-ts.mjs\"" },
        { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/post-edit-check.mjs\"" } ] }
    ]
  }
}
```

Notes: if the `agent` key is not supported in the installed version, remove it and rely on `/sdlc`. Hooks may need to be approved once through `/hooks`.

Acceptance: `/hooks` lists all hooks; `/permissions` shows the three lists.

### M8. User story and kit dry-run

Tasks:
- Write `docs/LEAF-001/user-story.md` from §11.
- Create `CHANGELOG.md` with the `## [Unreleased]` heading.
- Dry-run: `/status` shows `intake` / `NOT_STARTED`. Ask the orchestrator to attempt the `architecture` stage and confirm the hook **blocks** it.

Acceptance: the dry-run shows the block message. The human reviews the whole kit, then commits it to the branch with message `chore: add agentic SDLC kit`.

### M9. Lock the guard-rails (optional but recommended)

After the human has approved the kit, add to `deny`: `Edit(./.claude/hooks/**)`, `Edit(./workflow/*.mjs)`, `Edit(./.claude/settings.json)`. The agents then cannot weaken their own rules. The human can still edit these by hand.

**End of Part A.** Take a screenshot of the file tree, `/agents`, `/hooks` and the blocked-hook demo for the submission.

---

## 6. Kept, changed, new (versus the starter `.claude/`)

| | Items |
|---|---|
| **Kept** | `deny-env-access.mjs`, `format-edited-ts.mjs`, `rules/testing.md`, the 7-area review checklist, the 5-section PR structure, the deny list, the human-approval gates |
| **Changed** | 7 agents become 12 and are retargeted from doc-sync to the shop; commands (fix `$ARGUMENTS`; artifact folder `docs/instruction/` becomes `docs/LEAF-001/`); `rules/doc-sync.md` becomes `plant-shop.md`; `verify-doc-sync` becomes `verify-plant-shop`; `settings.json` (new hooks, `ask` list, `agent`) |
| **New** | `AGENTS.md`, `CLAUDE.md`, `CHANGELOG.md`, `workflow/`, 5 hooks, 5 new rules, 6 memory files, 7 new skills, `/sdlc`, `/status`, scaffold and CI |
| **Dropped** | Sample's deployment and closure agents (not in the capstone); Jira/Confluence/GitHub MCP servers (no Jira; `gh` CLI used instead) |

---

## 7. Part B, run the pipeline (Steps 1 to 8)

Start: `/sdlc` (or the numbered commands in order). For every step: the specialist writes the artifact, the orchestrator stops at the gate, the human reviews and types `approve`. **Take a screenshot at each gate.**

### Step 1. Requirements: `/1-requirements`

- `intake` writes `intake-summary.md`. Gate 1: approve.
- `requirements` returns numbered clarifying questions grouped by topic (scope, inputs, outputs, errors, security, non-functional), each with a recommended default. The orchestrator asks the human. Use the seed answers in §12 as defaults, but **the human decides**.
- `requirements.md` is written and approved. **Commit it** (the doc requires this): `docs: add requirements for LEAF-001`.

### Step 2. Architecture: `/2-architecture`

- `architecture.md` (diagrams, components, data flow, technology choices). Gate. Then `api-design.md`. Gate.
- Check: every FR/NFR maps to a component; I/O is at the edges; core logic is pure.

### Step 3. Design review: `/3-design-review`

- `design-review.md` with all seven lenses and `DR-n` decisions; `architecture.md` and `api-design.md` updated with a change log.
- Lenses to stress for this app: XSS and injection in item names, numeric overflow, oversell when two orders arrive at once, atomic JSON writes, corrupt or missing data file, duplicate names, empty store, receipt path safety.
- Human decides any open design choice. Commit: `docs: design review and architecture updates`.

### Step 4. Implementation planning: `/4-impl-plan`

- `impl-plan.md`: tasks in dependency order, waves, **blocked tasks listed with their blockers**, Definition of Done.
- `testing-design` writes `test-cases.md` and skeleton `__tests__` files (`it.todo`). Gate.

### Step 5. Implementation: `/5-implement <wave>`

- One wave per call. Each task: restate acceptance criteria, write tests with the code, run the `verify-plant-shop` skill, append to `development-report.md`, stop.
- Expected wave order (the planner may refine it): (1) types, errors, validation; (2) storage with injected file system; (3) item service and search; (4) order service, stock rules, rating; (5) receipt renderer; (6) HTTP server, routes and the two HTML pages; (7) entry point and build wiring.
- Human reviews each wave's diff (VS Code diff view), then `approve` and commit: `feat: <wave>`.

### Step 6. Review: `/6-code-review`

- `code-review.md` with the 7-area checklist and findings. The human chooses which findings to fix. The `development` agent fixes them (with regression tests); `code-review` re-checks. Record the status per finding (fixed, deferred and why).

### Step 7. Verify: `/7-verify`

- Run the verify skill in **full** mode, including `npm run test:coverage:all` (threshold 90 %).
- CI-equivalent run: clean clone with `core.autocrlf=false`, then every command from `.github/workflows/nodejs.yml`.
- **Content-quality check of the output document** (receipt), implemented as an integration test: place a real order against the running server, read the generated receipt and assert the following.
  - All required fields are present (order ID, item name, quantity, unit price, total, timestamp).
  - Total equals unit price × quantity.
  - The text contains no `undefined`, `NaN`, `null` or `[object Object]`.
  - Missing optional fields read `Not Found`.
  - HTML or Markdown special characters in the item name are escaped.
  - No file-system paths or secrets appear.
- End-to-end smoke run: add item, search, order, rating, receipt. `verification.md` includes the requirement-by-requirement matrix. Gate.

### Step 8. Pull request: `/8-pull-request`

- `pr-generation` writes `CHANGELOG.md` entry and `pr-description.md` with **exactly** these sections: Summary, Changes Made (accounts for every file in `git diff --name-status`), Test Evidence (real output plus CI link), Known Limitations (anything "Not Found", out of scope, deferred findings), Reviewer Checklist (`- [ ]` items).
- Human approves; then `git push` and `gh pr create --base main --head capstone2-claude --title "<conventional title>" --body-file docs/LEAF-001/pr-description.md`. Both prompt for confirmation by the `ask` rule.
- Screenshot the PR page.

---

## 8. Definition of Done (whole project)

- All 11 stages in `approvedStages`; all artifacts present in `docs/LEAF-001/`.
- `npm run lint`, `prettier:check`, `check-types`, `test`, `test:integration`, `build` all exit 0; coverage on `src/**` at least 90 % lines and branches.
- `npm audit --audit-level=high` shows no high or critical issues (or each is documented in Known Limitations).
- Every FR and NFR traces to at least one test (`requirements.md` traceability filled in).
- No `.only` or `.skip` in tests; no secrets in the repo or in any output.
- PR open against `main` with all 5 sections.

---

## 9. App scope (reference seed for the requirements phase, not binding)

The `requirements` agent must still ask clarifying questions. This section only records the intended scope so the questions are relevant.

- **Add Item page** (`GET /`): form for name, category, price, stock, optional description; list of items below.
- **Search page** (`GET /search`): text box matching name or category (partial, case-insensitive); results show all details; empty result shows "No plants found"; missing optional fields show `Not Found`.
- **Purchase order:** choose a quantity on a result; rejected if above stock or invalid; on success stock is reduced, an order is stored, and a Markdown receipt is generated.
- **Rating (optional, 1 to 5):** average shown on search results; "No ratings yet" when empty.
- **Persistence:** local JSON file; missing or corrupt file means start empty without crashing.

Indicative API (the `api-design` agent decides the final shape): `POST /api/items`, `GET /api/items?q=`, `POST /api/orders`, `POST /api/items/:id/ratings`, `GET /api/orders/:id/receipt`.

---

## 10. Receipt format (target for the content-quality check)

```markdown
# Receipt: ORD-0001
- Date: 2026-12-16T10:30:00.000Z
- Item: Snake Plant (indoor)
- Quantity: 2
- Unit price: 12.50
- Total: 25.00
- Description: Not Found
```

---

## 11. `docs/LEAF-001/user-story.md` (content to create in M8)

```markdown
# LEAF-001: Plant shop inventory, search and ordering

**As a** shop owner, **I want** a simple web app where I can add plants with their
details, search for them, and take purchase orders, **so that** I can manage stock and
sales without a spreadsheet.

## Acceptance criteria (high level)
1. Add Item page: add a plant with name, category, price, quantity in stock and an
   optional short description; added items are listed on the same page.
2. Search page: search by name or category (partial, case-insensitive). Results show all
   details. No match shows a clear "No plants found" message. Any missing optional field
   is shown as "Not Found".
3. Purchase order: from a result I can order a quantity. The order is saved with item,
   quantity, total price and timestamp, and stock is reduced. Ordering more than the
   available stock is rejected with a clear message.
4. Each order produces a receipt document (Markdown) with order ID, item, quantity,
   unit price, total and timestamp.
5. (Stretch) Rate an item 1 to 5; the average shows on search results.

## Constraints
- All input is validated (price >= 0, quantity is a whole number, name required, length limits).
- Data is stored in a local JSON file. If it is missing or corrupt, the app starts empty
  and does not crash.
- Error messages shown to users never reveal file paths or secrets.
```

---

## 12. Seed answers for the Step 1 clarifying questions (human may change)

| # | Question | Recommended default |
|---|---|---|
| 1 | Login or roles? | None; single owner |
| 2 | Edit or delete items? | Out of scope (add only) |
| 3 | Duplicate item names? | Reject (case-insensitive) |
| 4 | Search scope? | One box matching name or category |
| 5 | Order stored as a record? | Yes, with a sequential ID |
| 6 | Money representation? | Integer cents internally, shown with 2 decimals |
| 7 | Rating included? | Yes, optional, 1 to 5 whole numbers |
| 8 | Concurrent orders for the last item? | Serialise writes; second order rejected |
| 9 | Max lengths? | Name 80, category 40, description 500 characters |
| 10 | Receipt storage? | `data/receipts/<orderId>.md`, never committed |

---

## 13. Kickoff prompts to paste into Claude Code

**Prompt 1: build the kit (Plan mode first, then accept the plan):**

> Read `IMPLEMENTATION_PLAN.md` fully. Execute Part A (milestones M0 to M9) **one milestone at a time**. After each milestone, stop, show what you created, run its acceptance checks and show the real output, then wait for me to type `approve`. Do not write any `src/` application code. Do not touch `.env*`. Use Node `.mjs` for every hook and script. If anything in the plan conflicts with what you find in the repo, stop and ask me.

**Prompt 2: run the pipeline (after M9):**

> Start the SDLC workflow for LEAF-001. Act as the orchestrator and strictly follow the rules, agents, skills, memory and approval gates. Begin with `/status`, then run the next stage and stop at each gate.

---

## 14. Submission pack

| Item | Evidence |
|---|---|
| Kit | `.claude/` folder, `workflow/`, `AGENTS.md`, `CLAUDE.md` (screenshot of tree, `/agents`, `/hooks`) |
| Artifacts | 7 capstone artifacts plus the extra ones in `docs/LEAF-001/` |
| Working code | `src/**`, `__tests__/**` |
| Test evidence | `verification.md`, terminal screenshot, CI run link |
| PR | PR link with all 5 sections |
| Write-up | One screenshot per gate (as in the sample reference) and a short table mapping Copilot terms to Claude Code (agents to subagents, prompts to slash commands, instructions to CLAUDE.md and rules, skills to skills, hooks to hooks and permissions) |

---

## 15. Known risks and how the plan handles them

| Risk | Mitigation |
|---|---|
| Subagents cannot ask the human questions | Orchestrator in the main session relays questions (§4.1) |
| Hook scripts fail on Windows | Node `.mjs` only, run with `node` |
| The model could edit `workflow-state.json` to approve itself | Edit permission prompt shows the diff for the human; M9 locks hooks and settings |
| `agent` key or `--agent` flag unsupported | Fallback to `/sdlc` from the main session |
| Verify gate fails on an empty project | `--passWithNoTests` until the first wave lands |
| Scope creep | Out-of-scope list in `requirements.md`; development agent touches only task files |
