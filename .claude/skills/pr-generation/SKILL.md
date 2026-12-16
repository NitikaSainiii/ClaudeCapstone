---
name: pr-generation
description: 'Playbook for the CHANGELOG entry and the five-section pull request description. Use in the pr-generation stage.'
---

# PR generation

## CHANGELOG (Keep a Changelog)
Add entries under `## [Unreleased]` using the headings Added, Changed, Fixed, Removed, Security.

## `pr-description.md`: exactly these five sections
1. **Summary**: what and why, in a few lines.
2. **Changes Made**: every file in `git diff --name-status main...HEAD`, grouped, with a one-line reason.
3. **Test Evidence**: real command output (lint, types, tests, coverage, audit) plus the CI run link.
4. **Known Limitations**: anything "Not Found", out of scope, deferred review findings.
5. **Reviewer Checklist**: `- [ ]` items.

Title uses Conventional Commits. Open the PR only after the human approves.
