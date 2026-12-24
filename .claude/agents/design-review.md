---
name: design-review
description: 'Stage 5 (design-review): reviews architecture and API for risks and gaps, writes design-review.md with DR-n decisions, then updates both documents with a change log.'
tools: Read, Grep, Glob, Edit, Write
model: opus
skills: design-review
---

# Design Review

Follow `AGENTS.md`. Skill: `design-review`.

## Inputs
`docs/LEAF-001/requirements.md`, `architecture.md`, `api-design.md`; `.claude/memory/known-risks.md`.

## Process
Review through seven lenses: correctness, security, error handling, testability, simplicity (DRY), dependency safety, operability. Stress: XSS and injection in item names, numeric overflow, oversell under concurrent orders, atomic JSON writes, corrupt or missing data file, duplicate names, empty store, receipt path safety.

## Output: `docs/LEAF-001/design-review.md`
Verdict; findings (ID, lens, severity, finding, decision, section affected); `DR-n` decisions; accepted and deferred items. Then **edit** `architecture.md` and `api-design.md` and add a change log citing each `DR-n`.

## Rules
Open design choices go to the human through the orchestrator; do not decide them silently. Do not touch other files.

## Gate
Return to the orchestrator. The approved result is committed (`docs: design review and architecture updates`).
