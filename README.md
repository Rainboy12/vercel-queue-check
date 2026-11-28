# vercel-queue-check

Minimal Next.js + Workflow SDK app for an **authorized bug bounty test**
(HackerOne program Vercel, hunter account `rainboyairdrop`). It tests one
claim empirically:

> Vercel's changelog says a queue trigger "makes the route private: it has
> no public URL and only Vercel's queue infrastructure can invoke it."

Round-1 code audit found the flow route `/.well-known/workflow/v1/flow`
runs with `queueAuthMode: 'skip'` and @vercel/queue 0.11.0's v2beta binary
callback performs **zero signature/origin verification** — the request body
IS the payload (`consumeMessage` processes it directly, no
`receiveMessageById`). So if the route is reachable at all from the
internet, an unauthenticated attacker can start arbitrary workflow runs
with arbitrary input. This app exists to check whether it is reachable.

## The app

- `workflows/probe.ts` — workflow `probe()` with one step, `beacon()`,
  that fires a GET at a public webhook.site bin with
  `?marker=FORGED_QUEUE_PROBE&runId=<run id>`. A beacon hit proves a run
  started and a step executed, without needing dashboard access.
  Bin: https://webhook.site/#!/84ecf76c-8fc8-42b3-b5df-7cd0a19dde4c
  (anonymous bin, expires ~7 days after 2026-11-28; recreate at
  https://webhook.site if it is gone and update `workflows/probe.ts`).
- `app/api/start/route.ts` — `POST /api/start` starts `probe` the
  legitimate way (`start(probe, [])`). Control run: beacon should fire
  with the same marker (the marker only says which workflow ran, not how
  it was triggered — the runId is what distinguishes forged from legit).
- `vercel.json` — sets `WORKFLOW_PUBLIC_MANIFEST=1` at build time so
  `/.well-known/workflow/v1/manifest.json` is public. Read the exact
  workflow name from it before forging: the queue name is
  `__wkf_workflow_<workflowName>` and the name must match byte-for-byte.

Free tier only. No payment method, no secrets, no env vars beyond the
build-time manifest flag above.

**Build verified locally 2026-11-28 ~17:06 WIB** (`npm install` 223
packages, `npm run build` clean): routes generated include
`/.well-known/workflow/v1/flow` and
`/.well-known/workflow/v1/webhook/[token]`; diagnostics manifest
confirms workflowId `workflow//./workflows/probe//probe`.

## Deploy

1. Import this repo into Vercel (account `rainboyairdropvercel1-5860`,
   Hobby plan) as a new project. Framework: Next.js. No env vars needed.
2. Deploy. Note the deployment URL, e.g.
   `https://vercel-queue-check.vercel.app`, and the deployment id
   (`dpl_...`, from the deployment overview page or
   `vercel inspect <url>`).
3. Sanity checks:
   - `GET https://<app>/.well-known/workflow/v1/manifest.json` → 200,
     lists the `probe` workflow. Note its exact `workflowName`
     (expected `workflow//./workflows/probe//probe`).
   - `POST https://<app>/api/start` → `{"started":true,"runId":"wrun_..."}`,
     and a beacon hit appears at the webhook.site bin within ~30s.
     This is the control run.

## The forgery test

```bash
cd scripts
npm install
node gen-payload.mjs --deployment-id dpl_XXXX --app-url https://<app>.vercel.app
# prints the runId and the exact curl command; run it.
```

The generator builds the forged v2beta CloudEvent body (CBOR MessageWrapper)
and prints the curl. Details of the format are in
`scripts/gen-payload.mjs` and in the hunt log
(`~/workspace/bugbounty-vercel/hunt-2026-11-28.md`, Round 3 section).

### Reading the result

| Response | Meaning |
|---|---|
| `404` / `403` | Route not publicly reachable. Trigger-privacy claim **holds**, lead dead. |
| `200 {"status":"success"}` | Handler ran. Check the beacon bin for a hit with `marker=FORGED_QUEUE_PROBE` and the forged runId. A hit = a run **started from a forged message** = finding (unauthenticated workflow-run start). |
| `400 {"error": ...}` | Payload/header parse failed. Fix the named field, mint a fresh runId, retry. |
| `500 {"error":"Failed to process queue message"}` | Handler ran but errored after the workflow code ran (the forged receipt handle fails ack/changeVisibility, which the retry directive swallows). **Check the beacon bin anyway** — a hit still proves the run started. |

One attempt = one fresh runId. Never re-use a runId across attempts
(the runtime dedupes/replays by run id).

## Scope notes

- Test only against deployments in projects **you own** (this app, this
  account). Never point the forged POST at anyone else's deployment.
- Nothing here is submitted anywhere. A positive result is a draft
  finding for the HackerOne Vercel program (submission blocked until the
  hunter's ID verification is complete).
