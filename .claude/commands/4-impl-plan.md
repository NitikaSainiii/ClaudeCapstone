---
description: 'SDLC Step 4 – Generate a dependency-ordered impl-plan.md from architecture.md'
---

Use the `planner` subagent (Agent tool) for this task.

Generate a task breakdown from [architecture.md](../../docs/instruction/architecture.md), applying the decisions in [design-review.md](../../docs/instruction/design-review.md).

Write `docs/instruction/impl-plan.md`, ordered by dependency. Identify any blocked tasks that cannot start until another finishes. Then stop for my approval.
