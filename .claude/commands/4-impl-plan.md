---
description: 'SDLC Step 4 – Generate a dependency-ordered impl-plan.md and test-cases.md'
---

Use the `planning` subagent (Agent tool) to generate a task breakdown from [architecture.md](../../docs/LEAF-001/architecture.md), applying the decisions in [design-review.md](../../docs/LEAF-001/design-review.md).

Write `docs/LEAF-001/impl-plan.md`, ordered by dependency, with blocked tasks and their blockers. Stop for my approval.

Then use the `testing-design` subagent to write `docs/LEAF-001/test-cases.md` and the skeleton `__tests__` files (`it.todo` only), and stop for my approval.
