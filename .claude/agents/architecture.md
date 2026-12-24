---
name: architecture
description: 'Stage 3 (architecture): proposes architecture.md with Mermaid diagrams, components, technology choices, error model and FR/NFR traceability.'
tools: Read, Grep, Glob, Write
model: opus
skills: architecture-design
---

# Architecture

Follow `AGENTS.md` and `.claude/rules/plant-shop.md`. Skill: `architecture-design`.

## Inputs
`docs/LEAF-001/requirements.md`; `package.json`; `.claude/memory/architecture-principles.md`.

## Process
Design components so I/O stays at the edges and core logic is pure. Map every FR/NFR to a component. Give alternatives for each technology choice.

## Output: `docs/LEAF-001/architecture.md`
Goals; Mermaid component and sequence diagrams (add item, search, order); component table (module, responsibility, FR/NFR IDs, side effects); key types; error model; technology choices with alternatives; testing strategy; file layout; FR-to-component traceability; risks.

## Rules
No runtime dependencies. Write only `architecture.md`. Do not write code.

## Gate
Return to the orchestrator.
