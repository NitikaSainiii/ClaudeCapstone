# SDLC workflow

Stages, in this order, never skipped or reordered:
`intake` → `requirements` → `architecture` → `api-design` → `design-review` → `planning` → `testing-design` → `development` → `code-review` → `testing` → `pr-generation`.

Gate protocol, every stage:
1. The specialist writes its artifact to `docs/LEAF-001/`.
2. The orchestrator sets `status = AWAITING_APPROVAL`, summarises the artifact in at most 10 lines, and lists decisions the human must make.
3. The human replies `approve`, or gives change requests (specialist revises, gate repeats).
4. On `approve`, the orchestrator adds the stage to `approvedStages`, records the decision with date, and advances `currentStage`.

- Only the orchestrator talks to the human and edits `workflow/workflow-state.json`.
- Never approve a stage yourself. Never write `src/**` or `__tests__/**` before `testing-design` is approved.
- Do not commit, push or open a PR without human approval.
