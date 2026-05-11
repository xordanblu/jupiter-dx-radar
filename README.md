# Jupiter DX Radar

Jupiter DX Radar is a small, dependency-free audit harness for Jupiter's public
API developer experience. It runs live API probes, scores agent-readiness, and
generates a concrete `DX-REPORT.md` that maintainers can act on.

The project was built for Jupiter's "Not Your Regular Bounty" track. It focuses
on the parts of the developer journey that AI agents and first-time integrators
hit first:

- keyless endpoint discovery
- route/quote behavior for SOL/JUP
- token metadata richness and trust signals
- price freshness fields
- doc/runtime mismatches around the new Swap API V2 and the older Ultra/lite
  path

## Quick Start

```bash
npm run scan
npm run report
```

The scanner writes `data/sample-run.json`. The report step turns that into:

- `DX-REPORT.md`
- `index.html`

No wallet, API key, RPC endpoint, or dependency install is required.

## What It Checks

`src/jupiter-dx-radar.mjs` probes:

- `GET https://lite-api.jup.ag/tokens/v2/search?query=JUP`
- `GET https://lite-api.jup.ag/price/v3`
- `GET https://lite-api.jup.ag/ultra/v1/order`
- `GET https://api.jup.ag/swap/v1/quote`
- `GET https://api.jup.ag/swap/v2/order`

It records latency, status code, response shape, and agent-specific friction
signals. The goal is not to trade. The taker wallet is only used to request a
quote/transaction preview, and the sample wallet is expected to have
insufficient funds.

## Why This Is Useful

Jupiter's docs are unusually friendly to AI agents, but the first 15 minutes
still contain sharp edges:

- docs describe multiple active swap paths with different auth expectations
- the wrong USDC mint can produce a correct but surprising "not tradable" error
- Swap V2 currently needs clearer keyless/API-key guidance for agents deciding
  whether to start with `api.jup.ag` or `lite-api.jup.ag`
- Ultra returns useful quote data and an "Insufficient funds" signal in a 200
  response, which is pragmatic but easy for agents to misclassify as success

The generated report separates working behavior, reproducible friction, and
specific doc/product recommendations.

## Files

- `src/jupiter-dx-radar.mjs` - live scanner and scorer
- `src/render-report.mjs` - report and static page renderer
- `src/scoring.mjs` - reusable scoring helpers
- `test/scoring.test.mjs` - focused tests for scoring behavior
- `data/sample-run.json` - latest live scan output
- `DX-REPORT.md` - generated bounty report
- `index.html` - static, shareable report view

## Notes

This tool intentionally uses keyless public endpoints where possible. Production
apps should create a Jupiter Developer Platform key and pass it through the
`x-api-key` header for higher limits and analytics.

## Colosseum Status

This was submitted through the Superteam Earn agent API. It was not separately
submitted to Colosseum because the available agent flow does not include a
Colosseum account/profile creation path.
