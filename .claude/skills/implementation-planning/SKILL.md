---
name: implementation-planning
description: 'Playbook for producing a dependency-ordered impl-plan.md with waves, tasks and blocked tasks. Use in the planning stage.'
---

# Implementation planning

## Steps
1. Split the design into small tasks (size S, M or L) that each touch a short list of files.
2. Order by dependency and group into waves. Default order: types, errors, validation; storage; item service and search; order service, stock, rating; receipt renderer; HTTP server and pages; entry point and build.
3. Mark any task whose dependency is not done as **blocked** and name the blocker.
4. Check every FR, NFR and `DR-n` is covered by at least one task.

## Template: `impl-plan.md`
Definition of Done; Mermaid dependency graph; waves; task table (ID, title, files, FR/DR refs, dependencies, size, acceptance criteria); blocked tasks and blockers; deviations; schedule risks.
