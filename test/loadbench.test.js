import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { computeLatencyStats, formatReport, renderHistogram, runLoadTest } from "../src/index.js";

test("computeLatencyStats computes accurate percentiles", () => {
  const samples = Array.from({ length: 100 }, (_, i) => i + 1);
  const stats = computeLatencyStats(samples);
  assert.equal(stats.min, 1);
  assert.equal(stats.max, 100);
  assert.equal(stats.p50, 50);
  assert.equal(stats.p95, 95);
  assert.equal(stats.p99, 99);
  assert.equal(stats.avg, 50.5);
});

test("runLoadTest benchmarks a live local HTTP server with mixed status codes", async () => {
  let count = 0;
  const server = http.createServer((req, res) => {
    count++;
    if (count % 10 === 0) {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, id: count }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const result = await runLoadTest({
      url: `http://127.0.0.1:${port}/health`,
      requests: 30,
      concurrency: 5,
    });

    assert.equal(result.totalRequests, 30);
    assert.equal(result.succeeded, 27);
    assert.equal(result.failed, 3);
    assert.equal(result.statusCodes["200"], 27);
    assert.equal(result.statusCodes["503"], 3);
    assert.ok(result.rps > 0);
    assert.ok(result.latencyMs.p95 >= result.latencyMs.p50);

    const report = formatReport(result);
    assert.match(report, /Latency Distribution:/);
    assert.match(renderHistogram(result.latencies), /#/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
