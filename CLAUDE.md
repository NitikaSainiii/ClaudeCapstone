# CLAUDE.md

@AGENTS.md

## Memory (supports the story and code; never overrides them)
@.claude/memory/repository-context.md
@.claude/memory/decisions.md
@.claude/memory/architecture-principles.md
@.claude/memory/known-risks.md
@.claude/memory/glossary.md
@.claude/memory/conventions.md

## Key rules
@.claude/rules/sdlc-workflow.md
@.claude/rules/security.md
@.claude/rules/coding.md
@.claude/rules/artifact-routing.md

(`testing.md` and `plant-shop.md` load automatically for matching paths.)

## Current workflow
State lives in `workflow/workflow-state.json` (current stage, status, approved stages). Read it at the start of any SDLC task; run `/status` for a summary.
