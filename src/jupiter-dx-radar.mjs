#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarizeRun } from './scoring.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

const SOL = 'So11111111111111111111111111111111111111112';
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const USDC_NEW = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SAMPLE_TAKER = process.env.JUPITER_DX_TAKER ?? 'DjvXdNKP4vm74JiUcnXtgdRR3BvsZDZtHX55UqpPKSsY';

const probes = [
  {
    id: 'tokens-search-jup',
    label: 'Tokens V2 search for JUP',
    url: 'https://lite-api.jup.ag/tokens/v2/search?query=JUP',
    expect: 'Array with verified JUP token metadata, organic score, liquidity, and audit fields.',
    analyze: (body) => {
      const first = Array.isArray(body) ? body[0] : null;
      return {
        hasFreshness: Boolean(first?.updatedAt || first?.priceBlockId),
        hasStructuredError: false,
        notes: first
          ? [`Top result: ${first.symbol} (${first.id})`, `Organic score: ${first.organicScoreLabel ?? 'n/a'}`]
          : ['Expected a token array but did not receive one.'],
      };
    },
  },
  {
    id: 'price-sol-jup',
    label: 'Price V3 for SOL and JUP',
    url: `https://lite-api.jup.ag/price/v3?ids=${SOL},${JUP}`,
    expect: 'Object keyed by mint, with USD price, liquidity, block id, and 24h change.',
    analyze: (body) => ({
      hasFreshness: Boolean(body?.[SOL]?.blockId && body?.[JUP]?.blockId),
      hasStructuredError: false,
      notes: [
        `SOL price: ${formatUsd(body?.[SOL]?.usdPrice)}`,
        `JUP price: ${formatUsd(body?.[JUP]?.usdPrice)}`,
      ],
    }),
  },
  {
    id: 'ultra-order-sol-jup',
    label: 'Ultra order quote preview',
    url: `https://lite-api.jup.ag/ultra/v1/order?inputMint=${SOL}&outputMint=${JUP}&amount=100000000&taker=${SAMPLE_TAKER}`,
    expect: 'Quote data and a transaction preview or a structured insufficient-funds response.',
    analyze: (body) => ({
      hasRoutePlan: Array.isArray(body?.routePlan) && body.routePlan.length > 0,
      hasStructuredError: Boolean(body?.errorCode && body?.errorMessage),
      ambiguousSuccess: Boolean(body?.error && body?.transaction === ''),
      notes: [
        `HTTP 200 with mode=${body?.mode ?? 'n/a'}, router=${body?.router ?? 'n/a'}`,
        body?.error ? `Embedded error: ${body.error}` : 'No embedded error.',
        `Route legs: ${Array.isArray(body?.routePlan) ? body.routePlan.length : 0}`,
      ],
    }),
  },
  {
    id: 'metis-v1-quote-sol-jup',
    label: 'Metis v1 quote baseline',
    url: `https://api.jup.ag/swap/v1/quote?inputMint=${SOL}&outputMint=${JUP}&amount=100000000`,
    expect: 'A legacy quote route for comparison with newer docs.',
    analyze: (body) => ({
      hasRoutePlan: Array.isArray(body?.routePlan) && body.routePlan.length > 0,
      hasStructuredError: Boolean(body?.errorCode || body?.error),
      notes: [
        `outAmount: ${body?.outAmount ?? 'n/a'}`,
        `timeTaken: ${body?.timeTaken ?? 'n/a'}`,
      ],
    }),
  },
  {
    id: 'swap-v2-order-keyless',
    label: 'Swap V2 order without API key',
    url: `https://api.jup.ag/swap/v2/order?inputMint=${SOL}&outputMint=${JUP}&amount=100000000&taker=${SAMPLE_TAKER}`,
    expect: 'A quote preview, auth guidance, or a structured insufficient-funds response that agents can classify.',
    analyze: (body, probe) => ({
      hasRoutePlan: Array.isArray(body?.routePlan) && body.routePlan.length > 0,
      hasStructuredError: Boolean(body?.errorCode || body?.errorMessage || body?.error),
      docRuntimeMismatch: probe.status === 200 && Boolean(body?.routePlan),
      ambiguousSuccess: Boolean(body?.error && body?.transaction === ''),
      notes: [
        `Status: ${probe.status}`,
        `Message: ${body?.errorMessage ?? body?.error ?? 'n/a'}`,
        `Route legs: ${Array.isArray(body?.routePlan) ? body.routePlan.length : 0}`,
      ],
    }),
  },
  {
    id: 'wrong-usdc-mint-footgun',
    label: 'USDC mint mismatch footgun',
    url: `https://api.jup.ag/swap/v1/quote?inputMint=${SOL}&outputMint=EPjFWdd5AufqSSqeM2qQGPfwT8GJeGd7E7H72B47J2Ug&amount=100000000`,
    expect: 'Structured error showing the mint is not tradable.',
    analyze: (body) => ({
      hasStructuredError: Boolean(body?.errorCode && body?.error),
      notes: [
        `errorCode: ${body?.errorCode ?? 'n/a'}`,
        'This catches a real copy/paste hazard: the old-looking USDC mint differs from the currently tradable one in docs.',
      ],
    }),
  },
];

async function main() {
  const startedAt = new Date().toISOString();
  const results = [];

  for (const probe of probes) {
    results.push(await runProbe(probe));
    await sleep(1250);
  }

  const run = {
    tool: 'jupiter-dx-radar',
    version: '0.1.0',
    startedAt,
    finishedAt: new Date().toISOString(),
    taker: SAMPLE_TAKER,
    docsChecked: [
      'https://dev.jup.ag/docs/llms.txt',
      'https://dev.jup.ag/docs/get-started',
      'https://dev.jup.ag/docs/api-reference/swap/order',
    ],
    probes: results,
  };
  run.summary = summarizeRun(run);

  await mkdir(resolve(root, 'data'), { recursive: true });
  await writeFile(resolve(root, 'data/sample-run.json'), `${JSON.stringify(run, null, 2)}\n`);
  console.log(JSON.stringify({ summary: run.summary, output: 'data/sample-run.json' }, null, 2));
}

async function runProbe(probeDef) {
  const started = performance.now();
  let status = 0;
  let headers = {};
  let body = null;
  let ok = false;
  let error = null;

  try {
    const response = await fetch(probeDef.url, {
      headers: {
        accept: 'application/json',
        'user-agent': 'jupiter-dx-radar/0.1.0',
      },
    });
    status = response.status;
    headers = Object.fromEntries(response.headers.entries());
    const text = await response.text();
    body = parseJson(text);
    ok = true;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }

  const latencyMs = Math.round(performance.now() - started);
  const probe = {
    id: probeDef.id,
    label: probeDef.label,
    url: probeDef.url,
    expect: probeDef.expect,
    ok,
    status,
    latencyMs,
    bodyPreview: previewBody(body),
    error,
    rateLimit: pickRateLimit(headers),
  };

  probe.agentSignal = probeDef.analyze?.(body, probe) ?? {};
  return probe;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 500) };
  }
}

function previewBody(body) {
  if (Array.isArray(body)) return body.slice(0, 2);
  if (body && typeof body === 'object') {
    const entries = Object.entries(body).slice(0, 12);
    return Object.fromEntries(entries);
  }
  return body;
}

function pickRateLimit(headers) {
  const keys = ['x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset', 'retry-after'];
  return Object.fromEntries(keys.filter((key) => headers[key] !== undefined).map((key) => [key, headers[key]]));
}

function formatUsd(value) {
  return typeof value === 'number' ? `$${value.toFixed(value < 1 ? 4 : 2)}` : 'n/a';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
