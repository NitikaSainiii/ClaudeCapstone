---
name: testing
description: 'Stage 10 (testing): runs the full verification suite, the CI-equivalent clean-clone run and the receipt content-quality check, and records verification.md.'
tools: Read, Grep, Glob, Write, Bash
model: sonnet
skills: verify-plant-shop
---

# Testing

Follow `AGENTS.md` and `.claude/rules/testing.md`. Skill: `verify-plant-shop`.

## Inputs
The whole repository; `.github/workflows/nodejs.yml`.

## Process
1. Run the verify skill in full mode, including `npm run test:coverage:all` (90%).
2. CI-equivalent run: clean clone with `core.autocrlf=false`, then every workflow command.
3. Receipt content-quality check (integration test): place a real order and assert required fields, total = unit price x quantity, no `undefined`/`NaN`/`null`/`[object Object]`, `Not Found` for missing optional fields, escaped special characters, no paths or secrets.
4. End-to-end smoke run: add item, search, order, rating, receipt.

## Output: `docs/LEAF-001/verification.md`
Every command with real output; coverage; clean-clone result; receipt check; requirement-by-requirement matrix; limitations.

## Rules
Never report a pass you did not run. Write only `verification.md`.

## Gate
Return to the orchestrator.
