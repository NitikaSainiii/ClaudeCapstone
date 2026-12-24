# Changelog

All notable changes to this project are documented here, following
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Leaf & Pot plant shop (LEAF-001): add items, list and search them, place orders, rate items, and view Markdown receipts. It uses the Node built-in `http` server, plain HTML pages and JSON-file storage, with no runtime dependencies.
- JSON API with a uniform error body, plus an HTML page with a client script and a `<noscript>` notice.
- Atomic, serialised writes to the data file. A missing file starts an empty shop. A corrupt file is backed up with a timestamp.
- Unit and integration test suites: 223 tests, 98.85% line and 98.24% branch coverage on `src/**` (`src/server.ts` excluded by design).
- GitHub Actions workflow with a Node 20.x and 22.x build job and a Windows job.
- Claude Code SDLC pipeline: agents, skills, rules, hooks, memory and workflow state, and the `docs/LEAF-001/` artifacts.

### Changed

- `vitest` pinned to 4.1.12 and `engines.node` set to `>=20.19.0` so Node 20 is supported.
- The API returns `"description": null` for an item with no description. Pages and receipts show `Not Found`.
- Replaced the earlier `.claude` agents, commands, rules and skills with the stage-based pipeline.

### Security

- Input validation with caps (price 0 to 1000, stock 0 to 10000, order quantity 1 to 20).
- HTML escaping on pages and Markdown escaping in receipts.
- Receipt ID and path traversal protection.
- Loopback-only binding, with Host and Origin checks.
- Request size and content-type limits, a CSP and `X-Content-Type-Options: nosniff`.
- `npm audit --audit-level=high` reports 0 vulnerabilities.
