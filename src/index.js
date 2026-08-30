/**
 * Zero-dependency HTTP/HTTPS concurrent load benchmarker & latency profiler.
 */

export function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sortedValues.length) - 1;
  const idx = Math.max(0, Math.min(sortedValues.length - 1, rank));
  return sortedValues[idx];
}

export function computeLatencyStats(latencies) {
  if (latencies.length === 0) {
    return { min: 0, avg: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0 };
  }
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const round = (v) => Number(v.toFixed(2));
  return {
    min: round(sorted[0]),
    avg: round(sum / sorted.length),
    p50: round(percentile(sorted, 50)),
    p90: round(percentile(sorted, 90)),
    p95: round(percentile(sorted, 95)),
    p99: round(percentile(sorted, 99)),
    max: round(sorted[sorted.length - 1]),
  };
}

export function renderHistogram(latencies, bins = 6, barWidth = 28) {
  if (latencies.length === 0) return "  (no samples)";
  const sorted = [...latencies].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const span = Math.max(max - min, 0.01);
  const step = span / bins;

  const counts = new Array(bins).fill(0);
  for (const val of sorted) {
    const idx = Math.min(bins - 1, Math.floor((val - min) / step));
    counts[idx]++;
  }
  const peak = Math.max(...counts, 1);

  return counts
    .map((count, i) => {
      const lo = (min + i * step).toFixed(1).padStart(7);
      const hi = (min + (i + 1) * step).toFixed(1).padStart(7);
      const len = Math.round((count / peak) * barWidth);
      const bar = "#".repeat(len).padEnd(barWidth, " ");
      return `  ${lo}ms - ${hi}ms | ${bar} (${count})`;
    })
    .join("\n");
}

export async function runLoadTest(options) {
  const {
    url,
    requests = 100,
    durationMs = 0,
    concurrency = 10,
    method = "GET",
    headers = {},
    body = undefined,
    timeoutMs = 10000,
  } = options;

  if (!url || !/^https?:\/\//i.test(url)) {
    throw new Error("A valid http:// or https:// URL is required");
  }

  const workerCount = Math.max(1, Math.min(concurrency, durationMs > 0 ? concurrency : requests));
  const latencies = [];
  const statusCodes = {};
  const errors = [];
  let bytesReceived = 0;
  let issued = 0;
  let succeeded = 0;

  const startAll = performance.now();
  const deadline = durationMs > 0 ? startAll + durationMs : Infinity;

  async function worker() {
    while (true) {
      if (durationMs > 0) {
        if (performance.now() >= deadline) break;
      } else {
        if (issued >= requests) break;
        issued++;
      }

      const t0 = performance.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method,
          headers,
          body,
          signal: controller.signal,
        });
        const buf = await res.arrayBuffer();
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        bytesReceived += buf.byteLength;
        const code = String(res.status);
        statusCodes[code] = (statusCodes[code] || 0) + 1;
        if (res.status >= 200 && res.status < 400) {
          succeeded++;
        }
      } catch (err) {
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        errors.push(err.name === "AbortError" ? "Timeout" : err.message);
      } finally {
        clearTimeout(timer);
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  const totalMs = Math.max(performance.now() - startAll, 0.1);
  const totalRequests = latencies.length;
  const stats = computeLatencyStats(latencies);

  return {
    url,
    method,
    concurrency: workerCount,
    totalRequests,
    succeeded,
    failed: totalRequests - succeeded,
    errorCount: errors.length,
    statusCodes,
    durationMs: Number(totalMs.toFixed(2)),
    rps: Number(((totalRequests / totalMs) * 1000).toFixed(2)),
    bytesReceived,
    throughputKBps: Number(((bytesReceived / 1024) / (totalMs / 1000)).toFixed(2)),
    latencyMs: stats,
    latencies,
    sampleErrors: errors.slice(0, 5),
  };
}

export function formatReport(result) {
  const l = result.latencyMs;
  const statusSummary = Object.entries(result.statusCodes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, count]) => `${code}:${count}`)
    .join("  ");

  const lines = [
    `api-loadbench — ${result.method} ${result.url}`,
    `────────────────────────────────────────────────────────`,
    `Requests    : ${result.totalRequests} total | ${result.succeeded} ok | ${result.failed} failed (concurrency: ${result.concurrency})`,
    `Duration    : ${(result.durationMs / 1000).toFixed(2)}s | Throughput: ${result.rps} req/s (${result.throughputKBps} KB/s)`,
    `Status Codes: ${statusSummary || "none"}`,
    ``,
    `Latency (ms):`,
    `  min=${l.min}  avg=${l.avg}  p50=${l.p50}  p90=${l.p90}  p95=${l.p95}  p99=${l.p99}  max=${l.max}`,
    ``,
    `Latency Distribution:`,
    renderHistogram(result.latencies),
  ];
  if (result.sampleErrors.length > 0) {
    lines.push("", `Sample Errors: ${result.sampleErrors.join("; ")}`);
  }
  return lines.join("\n");
}
