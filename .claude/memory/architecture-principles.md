# Architecture principles

- I/O at the edges; core logic pure and unit-testable.
- Only `server.ts` touches `process`; everything else uses injected interfaces (file system, clock, id generator).
- No runtime dependencies; Node built-ins only.
- Money in integer cents.
- Storage is a single JSON file written atomically (temp file then rename); writes are serialised.
- Every FR/NFR maps to a component; every component has tests.
- Uniform error body from the API; no leaked internals.
