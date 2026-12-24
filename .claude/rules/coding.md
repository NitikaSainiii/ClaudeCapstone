# Coding

- Strict TypeScript; no `any`; no unchecked indexed access.
- Small pure functions; I/O only at the edges through injected interfaces.
- Exhaustive `switch` with a `never` default for unions.
- Typed errors with a `reason`; wrap causes with `{ cause }`.
- Shared shapes live in `types.ts` (types only).
- No `console.log` in `src/`, no dead code, no commented-out code.
- Follow `npm run prettier` formatting (single quotes, semicolons, 100 columns, LF).
