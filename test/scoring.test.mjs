import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyProbe, scoreProbe, summarizeRun } from '../src/scoring.mjs';

test('classifies successful probes', () => {
  assert.equal(classifyProbe({ ok: true, status: 200 }), 'success');
});

test('penalizes generic server errors', () => {
  const score = scoreProbe({
    ok: true,
    status: 500,
    latencyMs: 120,
    agentSignal: { docRuntimeMismatch: true },
  });
  assert.equal(score, 0);
});

test('rewards structured recoverable errors', () => {
  const score = scoreProbe({
    ok: true,
    status: 400,
    latencyMs: 120,
    agentSignal: { hasStructuredError: true },
  });
  assert.equal(score, 4);
});

test('summarizes a run with a bounded grade', () => {
  const summary = summarizeRun({
    probes: [
      { ok: true, status: 200, latencyMs: 100, agentSignal: { hasFreshness: true } },
      { ok: true, status: 500, latencyMs: 100, agentSignal: { docRuntimeMismatch: true } },
    ],
  });

  assert.equal(summary.max, 16);
  assert.ok(summary.percentage >= 0);
  assert.ok(summary.percentage <= 100);
  assert.equal(summary.issues.length, 1);
});
