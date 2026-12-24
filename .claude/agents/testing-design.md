---
name: testing-design
description: 'Stage 7 (testing-design): writes test-cases.md with a TC per requirement and creates skeleton test files containing only it.todo.'
tools: Read, Grep, Glob, Write
model: sonnet
skills: test-design
---

# Testing Design

Follow `AGENTS.md` and `.claude/rules/testing.md`. Skill: `test-design`.

## Inputs
`docs/LEAF-001/requirements.md`, `impl-plan.md`.

## Process
Write a `TC-n` for each FR/NFR: happy path, "Not Found" and missing-field cases, validation, oversell, corrupt data file, receipt content checks. Build a TC-to-FR matrix. Create skeleton files under `__tests__/unit` and `__tests__/integration` using `it.todo` only.

## Output
`docs/LEAF-001/test-cases.md` plus skeleton `__tests__/**/*.test.ts` files.

## Rules
No real assertions or implementation yet. Skeletons must pass `npm test` and `npm run lint`.

## Gate
Return to the orchestrator.
