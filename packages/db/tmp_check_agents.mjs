import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "./dist/schema/index.js";
import path from "node:path";

const dataDir = "C:\\Users\\Jen_a\\.paperclip\\instances\\default\\db";

async function run() {
  const pg = new PGlite(dataDir);
  const db = drizzle(pg, { schema });
  
  const agents = await db.query.agents.findMany();
  console.log("Agents:");
  for (const agent of agents) {
    console.log(`Agent: ${agent.id} (${agent.name})`);
    console.log(`  Adapter: ${agent.adapterId}`);
    console.log(`  Config: ${JSON.stringify(agent.adapterConfig)}`);
  }
}

run().catch(console.error);
