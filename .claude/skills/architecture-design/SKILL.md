---
name: architecture-design
description: 'Playbook for the architecture and api-design stages: components, diagrams, technology choices, routes and schemas. Use when writing architecture.md or api-design.md.'
---

# Architecture design

## Steps
1. Map each FR/NFR to a component. Keep I/O at the edges and core logic pure; only `server.ts` touches `process`.
2. Give at least one alternative per technology choice and say why it was not chosen. No runtime dependencies.
3. Draw Mermaid diagrams: components, and a sequence per main flow (add item, search, order).
4. Define the error model and one uniform error body that never leaks paths or raw input.

## Template: `architecture.md`
Goals; component diagram; sequence diagrams; component table (module, responsibility, FR/NFR IDs, side effects); key types; error model; technology choices and alternatives; testing strategy; file layout; FR-to-component traceability; risks.

## Template: `api-design.md`
Routes; request and response schemas; status codes; uniform error body; validation limits; HTML-escaping rules; receipt format; examples.
