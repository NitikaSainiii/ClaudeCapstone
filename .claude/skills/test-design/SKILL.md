---
name: test-design
description: 'Playbook for writing test-cases.md and skeleton it.todo test files. Use in the testing-design stage.'
---

# Test design

## Steps
1. Write one or more `TC-n` per FR/NFR: happy path, `Not Found` and missing-field cases, validation limits, oversell, corrupt or missing data file, receipt content checks.
2. Build a matrix of TC to FR/NFR; no requirement may be left without a test case.
3. Create skeleton files in `__tests__/unit` and `__tests__/integration` with `it.todo` only, named after the TC.
4. Run `npm test` and `npm run lint`; skeletons must pass.

## Template: `test-cases.md`
Strategy; test case table (ID, requirement, type unit or integration, setup, steps, expected result); TC-to-requirement matrix.
