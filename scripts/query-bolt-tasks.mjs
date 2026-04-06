import postgres from "postgres";

const sql = postgres({
  host: "127.0.0.1",
  port: 54329,
  database: "paperclip",
  username: "paperclip",
  password: "paperclip",
});

async function main() {
  const agents = await sql`SELECT id, name FROM agents;`;
  const bolt = agents.find(a => a.name.toLowerCase() === 'bolt');
  if (!bolt) {
    console.log("Could not find Bolt agent!");
  } else {
    console.log(`Bolt agent ID: ${bolt.id}`);
  }

  // Get all open issues
  const issues = await sql`
    SELECT id, identifier, title, status, assignee_agent_id 
    FROM issues 
    WHERE status NOT IN ('completed', 'cancelled')
  `;
  console.log("\n--- OPEN ISSUES ---");
  console.table(issues);

  // If there are specific tasks
  try {
     const tasks = await sql`SELECT id, status, issue_id FROM execution_tasks WHERE status NOT IN ('completed', 'cancelled')`;
     console.log("\n--- OPEN EXECUTION TASKS ---");
     console.table(tasks);
  } catch(e) {
     console.log("No execution_tasks table or query failed:", e.message);
  }

  await sql.end();
}

main().catch(console.error);
