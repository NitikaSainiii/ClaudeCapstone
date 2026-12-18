# Known risks

- XSS and injection through item names, descriptions and receipt text.
- Numeric overflow or float error in price and total (use integer cents, cap values).
- Oversell when two orders arrive at once.
- Non-atomic JSON writes corrupting the data file.
- Corrupt or missing data file.
- Duplicate item names (case-insensitive).
- Receipt path traversal via order ID.
- Subagents cannot ask the human questions; the orchestrator relays them.
- The model could edit `workflow-state.json` to approve itself; the edit prompt and the M9 lock mitigate this.
