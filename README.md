# Leaf & Pot

A small plant-shop web app: add plants, search, place purchase orders, rate plants, and get a
Markdown receipt for each order. Node 20+ and TypeScript, no runtime dependencies, data kept in a
JSON file.

## Run

```
npm ci
npm run build
npm start
```

Then open `http://127.0.0.1:3000/`. The server listens on `127.0.0.1` only.

## Settings

| Environment variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port, a whole number from 1 to 65535. |
| `LEAF_DATA_DIR` | `data` in the current folder | Folder for `shop.json` and `receipts/`. Resolved to an absolute path at startup. |

## Limits

- One process per data directory. Running two servers on the same data directory is not
  supported and can lose writes.
- There is no restock path. A sold-out plant stays on the Add Item list and its name stays
  reserved; it is hidden from search while its stock is 0.
- Receipts show Markdown special characters with a backslash before the punctuation, for example
  `Pot \(blue\)`.
- Windows: the data file is replaced by a rename, which can fail briefly if another program (for
  example a virus scanner) holds the file. The server retries a few times. CI runs the tests on
  `windows-latest` to watch for this.
- The data file is written atomically but not fsynced, so a power loss can leave it unreadable;
  it then counts as corrupt and is backed up.

## Checks

`npm run lint`, `npm run prettier:check`, `npm run check-types`, `npm run build`, `npm test`,
`npm run test:integration`, `npm run test:coverage:all` (at least 90% lines and branches).
