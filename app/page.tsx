export default function Home() {
  return (
    <main>
      <h1>vercel-queue-check</h1>
      <p>
        Minimal Next.js + Workflow SDK app for an authorized bug bounty test:
        does Vercel&rsquo;s queue-trigger privacy claim hold for the workflow
        flow route?
      </p>
      <ul>
        <li>
          Flow route:{' '}
          <code>/.well-known/workflow/v1/flow</code>
        </li>
        <li>
          Workflow manifest:{' '}
          <code>/.well-known/workflow/v1/manifest.json</code> (public in
          this build)
        </li>
        <li>
          Legitimate start: <code>POST /api/start</code> (starts the{' '}
          <code>probe</code> workflow the normal way)
        </li>
        <li>
          Probe workflow: <code>workflows/probe.ts</code> — one step that
          fires a beacon at a public webhook.site bin
        </li>
      </ul>
      <p>See README.md for the deploy + forgery-test procedure.</p>
    </main>
  );
}
