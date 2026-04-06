/**
 * Emergency: Clear ALL stale execution locks on issues.
 * Connects to the embedded-postgres on port 54329 and nulls out
 * execution_run_id, execution_locked_at, and checkout_run_id
 * for every issue that currently holds a lock.
 *
 * Usage:  node scripts/clear-stale-locks.mjs
 */
import postgres from "postgres";

const sql = postgres({
  host: "127.0.0.1",
  port: 54329,
  database: "paperclip",
  user: "paperclip",
  password: "paperclip",
});

async function main() {
  // Show what we're about to clear
  const locked = await sql`
    SELECT identifier, id, status, execution_run_id, execution_locked_at, 
           checkout_run_id, assignee_agent_id
    FROM issues
    WHERE execution_run_id IS NOT NULL 
       OR execution_locked_at IS NOT NULL
    ORDER BY identifier
  `;

  console.log(`\nFound ${locked.length} issue(s) with execution locks:\n`);
  for (const row of locked) {
    console.log(
      `  ${row.identifier} | status=${row.status} | ` +
      `locked=${row.execution_locked_at ?? "null"} | ` +
      `runId=${row.execution_run_id ?? "null"}`
    );
  }

  if (locked.length === 0) {
    console.log("Nothing to clear.");
    await sql.end();
    return;
  }

  // Clear all execution locks
  const updated = await sql`
    UPDATE issues
    SET execution_run_id = NULL,
        execution_locked_at = NULL,
        checkout_run_id = NULL,
        updated_at = NOW()
    WHERE execution_run_id IS NOT NULL 
       OR execution_locked_at IS NOT NULL
    RETURNING identifier, id
  `;

  console.log(`\n✅ Cleared locks on ${updated.length} issue(s):`);
  for (const row of updated) {
    console.log(`  ${row.identifier} (${row.id})`);
  }

  // Also terminate any still-running heartbeat runs that are stale
  const staleRuns = await sql`
    UPDATE heartbeat_runs
    SET status = 'cancelled',
        finished_at = NOW(),
        updated_at = NOW()
    WHERE status IN ('queued', 'running')
      AND started_at < NOW() - INTERVAL '2 hours'
    RETURNING id, agent_id, status
  `;

  if (staleRuns.length > 0) {
    console.log(`\n✅ Cancelled ${staleRuns.length} stale heartbeat run(s).`);
  } else {
    console.log(`\nNo stale heartbeat runs to cancel.`);
  }

  // Also reset all agents to 'idle' status
  const resetAgents = await sql`
    UPDATE agents SET status = 'idle', last_heartbeat_at = NOW(), updated_at = NOW()
    WHERE status != 'idle'
    RETURNING id, name
  `;
  if (resetAgents.length > 0) {
    console.log(`\n✅ Reset ${resetAgents.length} agent(s) to 'idle' status.`);
  }

  await sql.end();
  console.log("\nDone! Agents should now be able to pick up work again.");
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
