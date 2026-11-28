import { getWorkflowMetadata } from 'workflow';

// Public, anonymous webhook.site bin created for this probe. Anyone with
// the URL can see its hits; the `marker` + `runId` query params make our
// hits identifiable. Bin expires ~7 days after creation (2026-11-28);
// if it is gone, create a new one at https://webhook.site and update this URL.
const BEACON_URL =
  'https://webhook.site/84ecf76c-8fc8-42b3-b5df-7cd0a19dde4c';

/**
 * Probe workflow: one step that fires an externally observable beacon.
 *
 * If a forged queue message can start this workflow, the beacon fires with
 * marker=FORGED_QUEUE_PROBE and the forged runId — visible at the webhook.site
 * bin URL above without any Vercel dashboard access.
 */
export async function probe() {
  'use workflow';
  const meta = getWorkflowMetadata();
  const runId = meta.workflowRunId;
  const status = await beacon(runId);
  console.log(`[queue-probe] beacon status=${status} runId=${runId}`);
  return { runId, beaconStatus: status };
}

async function beacon(runId: string) {
  'use step';
  const url = `${BEACON_URL}?marker=FORGED_QUEUE_PROBE&runId=${encodeURIComponent(runId)}&t=${Date.now()}`;
  const res = await fetch(url, { method: 'GET' });
  return res.status;
}
