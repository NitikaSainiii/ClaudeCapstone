---
name: code-review
description: 'Playbook with the 7-area review checklist and findings format. Use in the code-review stage when reviewing the branch diff.'
---

# Code review

Review the diff against `main` and the artifacts. Do not edit production code.

## Checklist (evaluate every area)

| Area | Question |
|---|---|
| Correctness | Does each component behave as specified in requirements.md? Trace FR and NFR to code and tests |
| Security | Are secrets excluded from output? Is user input (form fields, params, paths) validated and escaped? |
| Error Handling | Are all failures, missing files and empty data handled gracefully? |
| Test Coverage | Do tests cover the happy path and the "Not Found" / missing-field edge cases? |
| Code Clarity | Are function names self-explanatory? Is the logic easy to follow without comments? |
| DRY Principle | Is there duplicated logic that should be refactored into a shared function? |
| Dependency Safety | Run `npm audit` and `npm ls --depth=0`. Are any versions vulnerable? Were any dependencies added? |

## Findings
Record: ID, area, severity (High, Medium, Low, Nit), `file:line`, issue, concrete failure scenario, suggested fix. Skip style issues that lint already covers.

## Output: `code-review.md`
Verdict (Approve, Approve with fixes, Request changes); checklist table with result and evidence; findings table; status per finding (fixed, deferred and why); fill the "Test(s)" column of `requirements.md`.
