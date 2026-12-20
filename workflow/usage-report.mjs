// Estimated token usage and cost, from saved Claude Code transcripts (JSONL).
// Usage: node workflow/usage-report.mjs [projectDir]
// Reads every transcript of this project, counts each API message once (streamed messages repeat
// across lines), sums tokens by model and by subagent, and prices them with workflow/pricing.json.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pricingPath = process.env.PRICING_FILE ?? join(here, 'pricing.json');
const pricing = JSON.parse(readFileSync(pricingPath, 'utf8'));

function projectDirFor(cwd) {
  return join(homedir(), '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
}

const projectDir = process.argv[2]
  ? resolve(process.argv[2])
  : projectDirFor(process.env.PROJECT_ROOT ?? process.cwd());

if (!existsSync(projectDir)) {
  process.stderr.write('usage-report: no transcript folder found for this project.\n');
  process.exit(1);
}

function transcriptFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'tool-results' && entry.name !== 'memory') files.push(...transcriptFiles(full));
    } else if (entry.name.endsWith('.jsonl')) {
      files.push(full);
    }
  }
  return files;
}

function agentLabel(file) {
  const meta = file.replace(/\.jsonl$/, '.meta.json');
  if (!file.includes(`${'subagents'}`) || !existsSync(meta)) return 'main session';
  try {
    return JSON.parse(readFileSync(meta, 'utf8')).agentType ?? 'subagent';
  } catch {
    return 'subagent';
  }
}

function priceFor(model) {
  const lower = String(model).toLowerCase();
  return Object.values(pricing.models).find((m) => lower.includes(m.match));
}

const seen = new Set();
const byModel = new Map();
const byAgent = new Map();
const unpriced = new Set();

function empty() {
  return { messages: 0, input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, cost: 0 };
}

for (const file of transcriptFiles(projectDir)) {
  const label = agentLabel(file);
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    const message = row.message;
    if (row.type !== 'assistant' || !message?.usage || !message.id) continue;
    if (seen.has(message.id)) continue;
    seen.add(message.id);

    const u = message.usage;
    const write1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
    const write5m = u.cache_creation?.ephemeral_5m_input_tokens ?? (u.cache_creation_input_tokens ?? 0) - write1h;
    const tokens = {
      input: u.input_tokens ?? 0,
      output: u.output_tokens ?? 0,
      cacheRead: u.cache_read_input_tokens ?? 0,
      cacheWrite5m: write5m,
      cacheWrite1h: write1h,
    };
    const rate = priceFor(message.model);
    if (!rate) unpriced.add(message.model);
    const cost = rate
      ? (tokens.input * rate.input +
          tokens.output * rate.output +
          tokens.cacheRead * rate.cacheRead +
          tokens.cacheWrite5m * rate.cacheWrite5m +
          tokens.cacheWrite1h * rate.cacheWrite1h) /
        1e6
      : 0;

    for (const [map, key] of [
      [byModel, String(message.model)],
      [byAgent, `${label} / ${message.model}`],
    ]) {
      const row2 = map.get(key) ?? empty();
      row2.messages += 1;
      for (const k of Object.keys(tokens)) row2[k] += tokens[k];
      row2.cost += cost;
      map.set(key, row2);
    }
  }
}

const n = (value) => value.toLocaleString('en-US');
const usd = (value) => `$${value.toFixed(2)}`;

function print(title, map) {
  const rows = [...map.entries()].sort((a, b) => b[1].cost - a[1].cost);
  const total = rows.reduce((sum, [, r]) => {
    for (const k of Object.keys(sum)) sum[k] += r[k];
    return sum;
  }, empty());
  process.stdout.write(`\n${title}\n`);
  process.stdout.write('| Name | Messages | Input | Output | Cache read | Cache write | Est. cost |\n');
  process.stdout.write('|---|---:|---:|---:|---:|---:|---:|\n');
  for (const [name, r] of [...rows, ['Total', total]]) {
    process.stdout.write(
      `| ${name} | ${n(r.messages)} | ${n(r.input)} | ${n(r.output)} | ${n(r.cacheRead)} | ${n(
        r.cacheWrite5m + r.cacheWrite1h,
      )} | ${usd(r.cost)} |\n`,
    );
  }
}

process.stdout.write('Usage and cost: estimated, from saved transcripts.\n');
process.stdout.write(`Rates: ${pricing.source}, as of ${pricing.asOf} (${pricing.unit}).\n`);
print('By model', byModel);
print('By agent and model', byAgent);
if (unpriced.size > 0) {
  process.stdout.write(`\nNo rate for: ${[...unpriced].join(', ')} (counted as $0.00).\n`);
}
process.stdout.write(`\nMessages counted once each by message id: ${n(seen.size)}.\n`);
