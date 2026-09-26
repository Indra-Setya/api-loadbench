# api-loadbench

Zero-dependency **HTTP/HTTPS concurrent load benchmarker & latency profiler** for Node.js 18+. Measure RPS, throughput, status code breakdown, `p50`/`p90`/`p95`/`p99` percentiles, ASCII latency histograms, and enforce CI performance SLA gates.

## Features

- **Zero External Dependencies** — Built on native Node.js `fetch` & `performance.now()`.
- **Request-Count or Duration Mode** — Benchmark fixed request counts (`-n 500`) or sustained time windows (`-d 15`).
- **Full Percentile Breakdown** — Computes `min`, `avg`, `p50`, `p90`, `p95`, `p99`, `max`, RPS, and KB/s throughput.
- **ASCII Latency Histogram** — Instant visual distribution in your terminal.
- **CI Performance SLA Gates** — Fail pipelines with exit code `2` via `--max-p95 <ms>` or `--max-error-rate <pct>`.

## Quick Start

```bash
# Send 200 GET requests with 20 concurrent workers
node bin/api-loadbench.js https://api.example.com/health -n 200 -c 20

# Sustained 10-second POST benchmark with custom headers & SLA gate
node bin/api-loadbench.js https://api.example.com/v1/login \
  -d 10 -c 15 -m POST \
  -H "Content-Type: application/json" \
  -b '{"ping":true}' \
  --max-p95 250 --max-error-rate 1

# Emit JSON for automated tracking
node bin/api-loadbench.js http://localhost:3000/api/status -n 100 -c 10 --json
```

## Programmatic Usage

```js
import { runLoadTest, formatReport } from "api-loadbench";

const result = await runLoadTest({
  url: "http://127.0.0.1:8080/health",
  requests: 500,
  concurrency: 25,
});

console.log(formatReport(result));
```

## Running Tests

```bash
npm test
```

## License

MIT © 2026 Indra Setya Ari Irawan
