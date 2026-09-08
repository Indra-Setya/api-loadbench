#!/usr/bin/env node
import { formatReport, runLoadTest } from "../src/index.js";

function usage() {
  console.log(`api-loadbench — Lightweight HTTP/HTTPS concurrent load benchmarker

Usage:
  api-loadbench <url> [options]

Options:
  -n, --requests <N>      Total requests to send [default: 100]
  -d, --duration <sec>    Duration mode in seconds (overrides -n)
  -c, --concurrency <N>   Concurrent workers [default: 10]
  -m, --method <METHOD>   HTTP method [default: GET]
  -H, --header <K: V>     Add custom HTTP header (repeatable)
  -b, --body <string>     Request body payload
  --timeout <ms>          Per-request timeout in ms [default: 10000]
  --max-p95 <ms>          Fail with exit code 2 if p95 latency exceeds threshold
  --max-error-rate <pct>  Fail with exit code 2 if error % exceeds threshold
  --json                  Output raw JSON report
  -h, --help              Show this help
`);
}

function parseArgs(argv) {
  const opts = {
    url: "",
    requests: 100,
    durationMs: 0,
    concurrency: 10,
    method: "GET",
    headers: {},
    body: undefined,
    timeoutMs: 10000,
    maxP95: null,
    maxErrorRate: null,
    json: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      usage();
      process.exit(0);
    } else if ((a === "-n" || a === "--requests") && argv[i + 1]) {
      opts.requests = Math.max(1, Number(argv[++i]));
    } else if ((a === "-d" || a === "--duration") && argv[i + 1]) {
      opts.durationMs = Math.max(100, Number(argv[++i]) * 1000);
    } else if ((a === "-c" || a === "--concurrency") && argv[i + 1]) {
      opts.concurrency = Math.max(1, Number(argv[++i]));
    } else if ((a === "-m" || a === "--method") && argv[i + 1]) {
      opts.method = argv[++i].toUpperCase();
    } else if ((a === "-H" || a === "--header") && argv[i + 1]) {
      const raw = argv[++i];
      const idx = raw.indexOf(":");
      if (idx > 0) {
        opts.headers[raw.slice(0, idx).trim()] = raw.slice(idx + 1).trim();
      }
    } else if ((a === "-b" || a === "--body") && argv[i + 1]) {
      opts.body = argv[++i];
    } else if (a === "--timeout" && argv[i + 1]) {
      opts.timeoutMs = Math.max(100, Number(argv[++i]));
    } else if (a === "--max-p95" && argv[i + 1]) {
      opts.maxP95 = Number(argv[++i]);
    } else if (a === "--max-error-rate" && argv[i + 1]) {
      opts.maxErrorRate = Number(argv[++i]);
    } else if (a === "--json") {
      opts.json = true;
    } else if (!a.startsWith("-") && !opts.url) {
      opts.url = a;
    }
  }
  return opts;
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) {
    usage();
    process.exit(1);
  }
  const opts = parseArgs(argv);

  try {
    const result = await runLoadTest(opts);
    if (opts.json) {
      const { latencies, ...summary } = result;
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(formatReport(result));
    }

    let failedGate = false;
    if (opts.maxP95 !== null && result.latencyMs.p95 > opts.maxP95) {
      console.error(`SLA Gate Failed: p95 latency ${result.latencyMs.p95}ms > ${opts.maxP95}ms`);
      failedGate = true;
    }
    const errPct = result.totalRequests > 0 ? (result.failed / result.totalRequests) * 100 : 0;
    if (opts.maxErrorRate !== null && errPct > opts.maxErrorRate) {
      console.error(`SLA Gate Failed: error rate ${errPct.toFixed(2)}% > ${opts.maxErrorRate}%`);
      failedGate = true;
    }
    process.exit(failedGate ? 2 : 0);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

main();
