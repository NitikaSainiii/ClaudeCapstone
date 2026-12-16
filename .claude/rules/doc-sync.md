---
paths:
  - "src/doc-sync/**"
---

- Process boundary: only `bin.ts` touches `process`. `cli.ts` writes only to injected `stdout`/`stderr`. Other modules are pure or use injected `FetchLike`/`FileSystemLike`.
- Errors: throw `UsageError`, `GitHubApiError`, `TargetFileError` (`errors.ts`) with a typed `reason`; pass `{ cause }` when wrapping. Fixed message templates; never include response bodies, headers or the token.
- Rendering: all API strings go through `escapeMarkdownText` (DR-1); links only via `renderLink`, code spans only via `renderCode` (DR-7).
- Unions: exhaustive `switch` with `never` default for `SyncResult['kind']` and error `reason`.
- Shared shapes live in `types.ts` (types only); path containment in `paths.ts`.
- Validate the target file and markers before any network call; write only when content (ignoring timestamp) changed.
