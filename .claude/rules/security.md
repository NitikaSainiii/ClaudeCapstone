# Security

- Never read, print or edit `.env*` files.
- Validate all input before use or any write: types, ranges, lengths, whole numbers.
- HTML-escape every user-supplied string in output; escape Markdown special characters in receipts.
- Error messages shown to users never contain file paths, stack traces, secrets or raw input.
- Resolve file paths only inside their intended directory; reject `..` and absolute paths.
- No runtime dependencies. Run `npm audit --audit-level=high` before commit.
- No secrets in code, tests, logs or artifacts.
