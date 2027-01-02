import { runAutonomousEngine } from './run-pipeline';

async function main() {
  const trigger =
    process.env.GITHUB_ACTIONS === 'true' ? 'github-actions' : 'manual';
  console.log(`[StockPitches Engine] Starting autonomous run (trigger=${trigger})...`);
  const result = await runAutonomousEngine(trigger);
  console.log(`[StockPitches Engine] Status: ${result.status} (${result.durationMs}ms)`);
  console.log(`[StockPitches Engine] Summary: ${result.logSummary}`);
  if (result.details?.length) {
    for (const line of result.details) {
      console.log(`  • ${line}`);
    }
  }
  if (result.status === 'failed') {
    console.error(`[StockPitches Engine] FAILED: ${result.errorMessage}`);
    process.exit(1);
  }
}

main();
