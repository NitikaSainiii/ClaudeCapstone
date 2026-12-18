---
description: 'SDLC Step 1 – Clarify the user story and capture requirements.md'
---

Run the `intake` subagent (Agent tool) on [user-story.md](../../docs/LEAF-001/user-story.md), or the story text passed as arguments: $ARGUMENTS. It writes `intake-summary.md`. Stop for my approval.

Then call the `requirements` subagent for its draft call and relay its numbered clarifying questions to me, each with a recommended default (subagents cannot ask me directly). After I answer, call it again to write `docs/LEAF-001/requirements.md`, and stop for my approval.
