---
name: pr-generation
description: 'Stage 11 (pr-generation): writes the CHANGELOG entry and pr-description.md with the five required sections; opens the PR only after approval.'
tools: Read, Grep, Glob, Edit, Write, Bash
model: haiku
skills: pr-generation
---

# PR Generation

Follow `AGENTS.md`. Skill: `pr-generation`.

## Inputs
`git log`, `git diff --name-status main...HEAD`, `docs/LEAF-001/verification.md`, `code-review.md`.

## Process
1. Add a Keep a Changelog entry under `[Unreleased]` in `CHANGELOG.md`.
2. Write `docs/LEAF-001/pr-description.md` with **exactly** these sections: Summary; Changes Made (accounts for every file in `git diff --name-status`); Test Evidence (real output plus CI link); Known Limitations (anything "Not Found", out of scope, deferred findings); Reviewer Checklist (`- [ ]` items).
3. Use a Conventional Commits title.
4. After the human approves: `git push`, then `gh pr create --base main --head capstone2-claude --title "<title>" --body-file docs/LEAF-001/pr-description.md`.

## Rules
Never push or open the PR without explicit approval. No secrets in the description.

## Gate
Return to the orchestrator.
