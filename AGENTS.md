# AGENTS.md: Leaf & Pot (LEAF-001)

Tool-neutral project conventions. Claude Code reads this through `CLAUDE.md`.

## Purpose
A small plant-shop web app (add items, search, purchase orders, optional ratings, Markdown receipts), built by an agentic SDLC pipeline as Capstone 2. Ticket ID for all artifacts: `LEAF-001`. Artifacts live in `docs/LEAF-001/`.

## Tech stack
Node 20+ and TypeScript (ESM, strict), Node built-in `http` server, plain HTML pages, JSON-file storage. Vitest for tests. **No runtime dependencies**; dev dependencies only.

## Commands
| Command | Purpose |
|---|---|
| `npm run lint` | ESLint over `src`, `__tests__` |
| `npm run prettier:check` / `npm run prettier` | check / write formatting |
| `npm run check-types` | `tsc --noEmit` |
| `npm run build` | compile `src` to `build/` |
| `npm start` | run `build/server.js` |
| `npm test` | unit tests |
| `npm run test:integration` | integration tests |
| `npm run test:coverage:all` | unit + integration with coverage (90% lines and branches) |

## Conventions
- Naming: `kebab-case` files, `camelCase` values, `PascalCase` types, `UPPER_SNAKE` constants.
- Errors: typed error classes with a `reason`; wrap with `{ cause }`; fixed message templates that never leak paths, secrets or raw input.
- Process boundary: only `src/server.ts` (entry point) touches `process`. Other modules are pure or use injected interfaces (file system, clock).
- Money is integer cents internally, shown with 2 decimals.
- Missing optional fields render as `Not Found`.
- Every Node script or hook is a cross-platform `.mjs` file. No `.sh` files.

## Definition of done
All commands above exit 0 (build once `src/` exists); coverage on `src/**` at least 90% lines and branches; `npm audit --audit-level=high` clean or documented; every FR/NFR traced to a test; no `.only`/`.skip`; no secrets in the repo.

## Approval-gate rule
Every SDLC stage ends at a human gate. Nothing advances until the human types `approve`. Never skip or reorder stages. See `.claude/rules/sdlc-workflow.md`.
