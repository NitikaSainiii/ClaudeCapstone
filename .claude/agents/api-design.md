---
name: api-design
description: 'Stage 4 (api-design): defines routes, schemas, status codes, error body, validation limits, escaping rules and the receipt format in api-design.md.'
tools: Read, Grep, Glob, Write
model: sonnet
---

# API Design

Follow `AGENTS.md`. Skill: `architecture-design`.

## Inputs
`docs/LEAF-001/requirements.md`, `docs/LEAF-001/architecture.md`.

## Process
Define every route and page the requirements need; give request and response schemas with examples; pick status codes; choose one uniform error body.

## Output: `docs/LEAF-001/api-design.md`
Routes; request and response schemas; status codes; uniform error body; validation limits (lengths, ranges); HTML-escaping rules; receipt format; examples.

## Rules
Errors never leak paths or raw input. Write only `api-design.md`.

## Gate
Return to the orchestrator.
