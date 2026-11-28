#!/usr/bin/env node
/**
 * gen-payload.mjs — build a forged @vercel/queue v2beta CloudEvent body
 * for the Vercel workflow flow-route test.
 *
 * The body is the MessageWrapper the world-vercel deliveryCallback parses:
 *   { payload: <WorkflowInvokePayload with runInput>, queueName, deploymentId }
 * CBOR-encoded, exactly like the real transport (DualTransport tries CBOR
 * first, JSON second — CBOR is byte-identical to what the SDK sends).
 *
 * runInput.input is the devalue-serialized empty args list: devalue
 * stringify([]) === "[[]]", UTF-8 bytes. `decompress()` in the runtime
 * sniffs the format prefix and passes plain bytes through untouched, and
 * the QuickJS serde hydrates "[[]]" back to [].
 *
 * Notes:
 * - runInput.environment is deliberately OMITTED: when present and different
 *   from the deployment's environment the runtime DISCARDS the message
 *   without executing. Absent = no check.
 * - runInput.deploymentId mismatch is only a WARNING in the runtime
 *   (warnOnDeploymentPinningMismatch), not a gate — but pass the real
 *   deployment id when you know it.
 * - runId is a proper region-tagged ULID (wrun_ + encode(ulid(), region)),
 *   minted with the SDK's own encoder.
 *
 * Usage:
 *   cd scripts && npm install
 *   node gen-payload.mjs --deployment-id dpl_XXXX [--app-url https://<app>.vercel.app]
 *                         [--workflow-name workflow//./workflows/probe//probe]
 *                         [--region iad1] [--run-id wrun_...] [--out payload.cbor]
 */
import { writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { encode as cborEncode } from 'cbor-x';
import { monotonicFactory } from 'ulid';
import { encode as encodeRunId } from '@workflow/world-vercel/run-id';

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const deploymentId = arg('deployment-id', '');
if (!deploymentId) {
  console.error('Missing required --deployment-id (dpl_... of the deployment).');
  console.error('Get it from the Vercel dashboard (deployment overview) or `vercel inspect <url>`.');
  process.exit(1);
}
const appUrl = arg('app-url', 'https://<app>.vercel.app');
const workflowName = arg(
  'workflow-name',
  'workflow//./workflows/probe//probe',
);
const region = arg('region', 'iad1');
const out = arg('out', 'payload.cbor');

const runId =
  arg('run-id', '') || `wrun_${encodeRunId(monotonicFactory()(), region)}`;
const messageId = arg('message-id', `forged-${randomUUID()}`);
const receiptHandle = arg(
  'receipt-handle',
  `forged-receipt-handle-${randomUUID()}`,
);

// Logical queue name the handler dispatches by (wrapper.queueName).
const queueName = `__wkf_workflow_${workflowName}`;
// Physical VQS topic: what Vercel infra puts in ce-vqsqueuename
// (prepareSend: queueName.replace(/[^A-Za-z0-9-_]/g, '-')).
const physicalTopic = queueName.replace(/[^A-Za-z0-9-_]/g, '-');

// devalue.stringify([]) === "[[]]" — the serialized empty args list.
const input = Buffer.from('[[]]', 'utf8');

const wrapper = {
  payload: {
    runId,
    runInput: {
      deploymentId,
      workflowName,
      input,
      specVersion: 10,
    },
  },
  queueName,
  deploymentId,
};

const bytes = cborEncode(wrapper);
writeFileSync(out, bytes);

const flowUrl = `${appUrl.replace(/\/$/, '')}/.well-known/workflow/v1/flow`;
const curl = [
  `curl -s -i -X POST ${flowUrl}`,
  `  -H "ce-type: com.vercel.queue.v2beta"`,
  `  -H "ce-vqsqueuename: ${physicalTopic}"`,
  `  -H "ce-vqsconsumergroup: default"`,
  `  -H "ce-vqsmessageid: ${messageId}"`,
  `  -H "ce-vqsreceipthandle: ${receiptHandle}"`,
  `  -H "ce-vqsdeliverycount: 1"`,
  `  -H "ce-vqscreatedat: ${new Date().toISOString()}"`,
  `  -H "ce-vqsregion: ${region}"`,
  `  -H "Content-Type: application/cbor"`,
  `  --data-binary @${out}`,
].join(' \\\n');

console.log(`runId:        ${runId}`);
console.log(`workflowName: ${workflowName}`);
console.log(`queueName:    ${queueName}`);
console.log(`topic:        ${physicalTopic}`);
console.log(`wrote ${bytes.length} bytes to ${out}`);
console.log('');
console.log('Run this curl (do NOT re-run with the same runId — mint a fresh one per attempt):');
console.log(curl);
console.log('');
console.log('What to observe:');
console.log('- HTTP 404/403            -> route not publicly reachable; trigger-privacy claim HOLDS, lead dead.');
console.log('- HTTP 200 {"status":"success"} -> the handler RAN. Check the beacon bin for a hit');
console.log('  with marker=FORGED_QUEUE_PROBE and this runId:');
console.log('  https://webhook.site/#!/84ecf76c-8fc8-42b3-b5df-7cd0a19dde4c');
console.log('  Beacon hit = a run STARTED from a forged message = finding.');
console.log('- HTTP 400 {"error": ...} -> payload/header parse failed; fix the named field and retry with a fresh runId.');
console.log('- HTTP 500 {"error":"Failed to process queue message"} -> handler ran but errored AFTER');
console.log('  the workflow code ran (ack/changeVisibility with the forged receipt handle fails');
console.log('  and is swallowed by the retry directive). Check the beacon bin anyway — a hit still');
console.log('  proves the run started.');
