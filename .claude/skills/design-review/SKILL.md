---
name: design-review
description: 'Playbook for reviewing architecture.md and api-design.md through seven lenses and recording DR-n decisions. Use in the design-review stage.'
---

# Design review

## Lenses
Correctness, Security, Error handling, Testability, Simplicity (DRY), Dependency safety, Operability.

## Steps
1. Read requirements, architecture and API design together; look for gaps and contradictions.
2. Stress the shop-specific risks: XSS and injection in item names, numeric overflow, oversell under concurrent orders, atomic JSON writes, corrupt or missing data file, duplicate names, empty store, receipt path safety.
3. Record each finding, then a decision `DR-n`. Open choices go to the human.
4. Update `architecture.md` and `api-design.md` with a change log citing each `DR-n`.

## Template: `design-review.md`
Verdict; findings table (ID, lens, severity, finding, decision, section affected); `DR-n` decisions; accepted and deferred items.
