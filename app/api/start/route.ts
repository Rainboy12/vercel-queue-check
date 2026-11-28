import { start } from 'workflow/api';
import { probe } from '../../../workflows/probe';
import { NextResponse } from 'next/server';

/**
 * Legitimate start path, for a control run: starts the `probe` workflow
 * the normal way (via the SDK), so the beacon + dashboard show what a
 * real run looks like before the forgery test.
 */
export async function POST() {
  const run = await start(probe, []);
  const runId =
    (run as unknown as { runId?: string }).runId ?? null;
  return NextResponse.json({ started: true, runId });
}
