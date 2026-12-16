---
paths:
  - "__tests__/**"
---

- Vitest; unit tests in `__tests__/unit`, integration in `__tests__/integration`. `npm test` runs unit only.
- Deterministic and isolated: fake `fetch` returning `new Response(...)` (`fixtures/fake-fetch.ts`), fixed `now`, no real network.
- Integration tests use `fs.mkdtemp` and clean up in `afterEach`.
- Use `path.posix`/`path.win32` explicitly when testing path logic.
- Cover failure paths (Not Found, missing fields). Bug fixes need a regression test.
- No committed `.only`/`.skip`; avoid snapshots.
- `bin.ts` is excluded from coverage; test `runCli` instead.
