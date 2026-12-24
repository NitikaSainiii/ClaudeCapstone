---
paths:
  - "__tests__/**"
---

- Vitest; unit tests in `__tests__/unit`, integration in `__tests__/integration`. `npm test` runs unit only.
- Deterministic and isolated: injected fake file system and fixed clock, no real network. Shared helpers go in `__tests__/fixtures/`.
- Integration tests use `fs.mkdtemp` and clean up in `afterEach`.
- Use `path.posix`/`path.win32` explicitly when testing path logic.
- Cover failure paths (Not Found, missing fields, corrupt data file, oversell). Bug fixes need a regression test.
- No committed `.only`/`.skip`; avoid snapshots.
- `src/server.ts` is excluded from coverage; keep it thin and test the handlers it wires.
- Receipt content check (integration): place a real order, read the receipt and assert all required fields (order ID, item, quantity, unit price, total, timestamp); total equals unit price × quantity; no `undefined`, `NaN`, `null` or `[object Object]`; missing optional fields read `Not Found`; special characters in the item name are escaped; no file-system paths or secrets appear.
