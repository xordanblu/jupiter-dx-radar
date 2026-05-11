export function classifyProbe(probe) {
  if (!probe.ok) return 'network_error';
  if (probe.status >= 500) return 'server_error';
  if (probe.status >= 400) return 'client_error';
  if (probe.status >= 200 && probe.status < 300) return 'success';
  return 'unexpected_status';
}

export function scoreProbe(probe) {
  const classification = classifyProbe(probe);
  let score = 0;

  if (classification === 'success') score += 3;
  if (classification === 'client_error') score += 1;
  if (classification === 'server_error') score -= 2;
  if (classification === 'network_error') score -= 3;

  if (probe.latencyMs <= 250) score += 2;
  else if (probe.latencyMs <= 750) score += 1;
  else if (probe.latencyMs > 2000) score -= 1;

  if (probe.agentSignal?.hasStructuredError) score += 1;
  if (probe.agentSignal?.hasFreshness) score += 1;
  if (probe.agentSignal?.hasRoutePlan) score += 1;
  if (probe.agentSignal?.ambiguousSuccess) score -= 1;
  if (probe.agentSignal?.docRuntimeMismatch) score -= 2;

  return Math.max(0, Math.min(8, score));
}

export function summarizeRun(run) {
  const probes = run.probes ?? [];
  const scored = probes.map((probe) => ({ ...probe, score: scoreProbe(probe), classification: classifyProbe(probe) }));
  const total = scored.reduce((sum, probe) => sum + probe.score, 0);
  const max = scored.length * 8;
  const percentage = max === 0 ? 0 : Math.round((total / max) * 100);
  const issues = scored.filter((probe) => probe.score < 5);

  return {
    total,
    max,
    percentage,
    grade: gradeFromPercentage(percentage),
    probes: scored,
    issues,
  };
}

function gradeFromPercentage(percentage) {
  if (percentage >= 90) return 'A';
  if (percentage >= 80) return 'B';
  if (percentage >= 70) return 'C';
  if (percentage >= 60) return 'D';
  return 'F';
}
