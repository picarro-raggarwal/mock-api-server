import path from "path";
import { MockServer } from "./server";

// ---------------------------------------------------------------------------
// CLI Entry Point
//
// Usage:
//   tsx src/index.ts [schema-path] [port]
//
// Defaults:
//   schema-path → ./mock-schema.json (relative to cwd)
//   port        → 4001
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);

const schemaArg = args[0];
const portArg = args[1];

const schemaPath = schemaArg
  ? path.resolve(schemaArg)
  : path.resolve(process.cwd(), "mock-schema.json");

const port = portArg ? parseInt(portArg, 10) : (parseInt(process.env.PORT ?? "4001", 10));

if (isNaN(port)) {
  console.error(`[index] Invalid port: "${portArg}"`);
  process.exit(1);
}

const server = new MockServer(schemaPath);
server.start(port);

// Graceful shutdown
const shutdown = async () => {
  console.log("\n[index] Shutting down...");
  await server.stop();
  process.exit(0);
};

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
