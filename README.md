# Leaf & Pot

## Pipeline

This app was built by an agentic SDLC (ticket `LEAF-001`): eleven stages, each run by a specialist
agent, and each ending at a human gate. Nothing advances until the human types `approve`.

```mermaid
flowchart LR
  A[intake] --> B[requirements] --> C[architecture] --> D[api-design] --> E[design-review]
  E --> F[planning] --> G[testing-design] --> H[development] --> I[code-review]
  I --> J[testing] --> K[pr-generation]
```

### Agents

Defined in `.claude/agents/`. The orchestrator runs in the main session and calls the others.

| Stage | Agent | Model | Tools | Artifact (`docs/LEAF-001/`) |
|---|---|---|---|---|
| all | orchestrator | sonnet | Read, Write, Edit, Grep, Glob, Bash, Agent, AskUserQuestion | `workflow/workflow-state.json` |
| 1 intake | intake | haiku | Read, Grep, Glob, Write | `intake-summary.md` |
| 2 requirements | requirements | sonnet | Read, Grep, Glob, Write | `requirements.md` |
| 3 architecture | architecture | opus | Read, Grep, Glob, Write | `architecture.md` |
| 4 api-design | api-design | sonnet | Read, Grep, Glob, Write | `api-design.md` |
| 5 design-review | design-review | opus | Read, Grep, Glob, Edit, Write | `design-review.md` |
| 6 planning | planning | sonnet | Read, Grep, Glob, Write | `impl-plan.md` |
| 7 testing-design | testing-design | sonnet | Read, Grep, Glob, Write | `test-cases.md` + skeleton tests |
| 8 development | development | sonnet | Read, Grep, Glob, Edit, Write, Bash | `development-report.md` + `src/`, `__tests__/` |
| 9 code-review | code-review | opus | Read, Grep, Glob, Edit, Write, Bash | `code-review.md` |
| 10 testing | testing | sonnet | Read, Grep, Glob, Write, Bash | `verification.md` |
| 11 pr-generation | pr-generation | haiku | Read, Grep, Glob, Edit, Write, Bash | `pr-description.md`, `CHANGELOG.md` |

### Model selection

- **Opus** is for judgement-heavy review and design, where a missed risk is costly.
- **Sonnet** is for structured writing and code, where most tokens go.
- **Haiku** is for mechanical summarising from approved artifacts.
- **Escalation rule:** move `development` to Opus after two failed `verify-plant-shop` cycles on
  one task.

The `model:` lines were added after the first full run. The cost figures below come from that run,
in which every agent used Sonnet 5.5.

### Hooks

Configured in `.claude/settings.json`; each is a cross-platform `.mjs` file in `.claude/hooks/`.

| Event | Hook | What it enforces |
|---|---|---|
| SessionStart | `load-workflow-state` | Prints the current stage and status so the session starts oriented |
| PreToolUse (Read, Edit, Write, Bash, Grep, Glob) | `deny-env-access` | Blocks any call that touches an environment-variable secrets file |
| PreToolUse (Write, Edit) | `gate-guard` | Allows only the artifact names in `docs/LEAF-001/`; blocks stray Markdown |
| PreToolUse (Write, Edit) | `pre-phase` | A stage's artifact can be written only after the previous stage is approved |
| PreToolUse (Bash) | `pre-commit-pr` | Gates `git commit`, `git push` and `gh pr create` behind the checks |
| PostToolUse (Edit, Write) | `format-edited-ts` | Runs Prettier on edited TypeScript in `src/` and `__tests__/` |
| PostToolUse (Edit, Write) | `post-edit-check` | Type-checks edited `src` files; confirms edited JSON still parses |

`settings.json` also denies edits to the secrets files, `.claude/hooks/**`, `workflow/*.mjs` and
`.claude/settings.json`, and denies destructive commands such as `git push --force`.

### Skills and memory

- **Skills** are in `.claude/skills/<name>/SKILL.md`, kept under 100 lines, with detail in a
  reference file beside them (for example `requirements-analysis/questions.md`).
- **State** is in `workflow/workflow-state.json` (current stage, status, approved stages and
  decisions). `.claude/memory/` holds the shared context and the append-only `decisions.md`.
- **Artifacts** in `docs/LEAF-001/` are the long-term memory between stages: each agent reads the
  approved artifacts of earlier stages, not the earlier conversation.
- **Handoffs:** the orchestrator summarises each artifact at the gate; the human approves; the
  orchestrator records the decision and moves to the next stage. Subagents cannot ask the human
  questions or start other agents.

### Cost and observability

`npm run usage:report` reads the saved Claude Code transcripts for this project, counts each
message once, and prints tokens and an estimated cost by model and by agent. Rates are in
`workflow/pricing.json` (copied from Anthropic's pricing page; see its `asOf` date). The figures
are estimates from saved transcripts, not a bill.

Run on 2026-12-20, covering the whole pipeline run and the work since (584 messages):

| Model | Messages | Input | Output | Cache read | Cache write | Est. cost |
|---|---:|---:|---:|---:|---:|---:|
| claude-sonnet-5-5 | 581 | 1,400 | 798,707 | 48,507,574 | 3,249,321 | $23.13 |
| claude-haiku-5-5 | 3 | 6 | 1,829 | 14,716 | 24,968 | under $0.01 |
| Total | 584 | 1,406 | 800,536 | 48,522,290 | 3,274,289 | $23.13 |

The busiest agents were the main session ($11.13) and `development` ($5.14). The run is still
growing, so a later run of the report gives larger totals.

## The app

A small plant-shop web app: add plants, search, place purchase orders, rate plants, and get a
Markdown receipt for each order. Node 20+ and TypeScript, no runtime dependencies, data kept in a
JSON file.

## Run

```
npm ci
npm run build
npm start
```

Then open `http://127.0.0.1:3000/`. The server listens on `127.0.0.1` only.

## Settings

| Environment variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port, a whole number from 1 to 65535. |
| `LEAF_DATA_DIR` | `data` in the current folder | Folder for `shop.json` and `receipts/`. Resolved to an absolute path at startup. |

## Limits

- One process per data directory. Running two servers on the same data directory is not
  supported and can lose writes.
- There is no restock path. A sold-out plant stays on the Add Item list and its name stays
  reserved; it is hidden from search while its stock is 0.
- Receipts show Markdown special characters with a backslash before the punctuation, for example
  `Pot \(blue\)`.
- Windows: the data file is replaced by a rename, which can fail briefly if another program (for
  example a virus scanner) holds the file. The server retries a few times. CI runs the tests on
  `windows-latest` to watch for this.
- The data file is written atomically but not fsynced, so a power loss can leave it unreadable;
  it then counts as corrupt and is backed up.

## Checks

`npm run lint`, `npm run prettier:check`, `npm run check-types`, `npm run build`, `npm test`,
`npm run test:integration`, `npm run test:coverage:all` (at least 90% lines and branches).
