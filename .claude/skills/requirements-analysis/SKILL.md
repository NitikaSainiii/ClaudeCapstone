---
name: requirements-analysis
description: 'Playbook for turning the LEAF-001 user story into an intake summary and testable requirements. Use in the intake and requirements stages.'
---

# Requirements analysis

## Steps
1. Restate the story in one paragraph; list actors, goals, assumptions, risk flags.
2. Ask clarifying questions before writing: group by scope, inputs, outputs, errors, security, non-functional. Number them and give a recommended default (seed answers: `IMPLEMENTATION_PLAN.md` §12). The human decides.
3. Write each requirement as testable; quantify vague words; use MUST, SHOULD, MAY consistently.
4. No design or implementation detail.

## Template: `intake-summary.md`
Restated story; actors; goals; assumptions; open questions; risk flags; readiness verdict.

## Template: `requirements.md`
- Overview
- Clarifications log (question, answer, decider)
- `FR-n` with Given/When/Then
- `NFR-n` (security, reliability, performance, maintainability, compatibility)
- Out of scope
- Assumptions and open questions
- Traceability: `| ID | Requirement | Test(s) |` with Test(s) empty
