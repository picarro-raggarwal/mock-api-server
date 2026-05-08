<<<<<<< HEAD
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
=======
import fs from 'fs';
import path from 'path';
import { loadSchema } from './schema-loader';
import { createServer, printSummary } from './server';

// ─── Resolve schema path ──────────────────────────────────────────────────────
// Priority: --schema <path>  →  SCHEMA_PATH env  →  ./mock-schema.json

function resolveSchemaPath(): string {
  const args = process.argv.slice(2);
  const flagIdx = args.findIndex((a) => a === '--schema');
  if (flagIdx !== -1 && args[flagIdx + 1]) {
    return args[flagIdx + 1];
  }
  if (process.env.SCHEMA_PATH) {
    return process.env.SCHEMA_PATH;
  }
  return path.join(process.cwd(), 'mock-schema.json');
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const schemaPath = resolveSchemaPath();
  const port = parseInt(process.env.PORT ?? '3001', 10);

  console.log('\n┌─────────────────────────────────────────┐');
  console.log('│         mock-api-server  v1.0           │');
  console.log('└─────────────────────────────────────────┘\n');
  console.log(`Schema : ${schemaPath}`);
  console.log(`Port   : ${port}\n`);

  const schema = await loadSchema(schemaPath);

  console.log(`Loaded  : "${schema.title ?? 'Untitled Schema'}" (v${schema.version ?? '?'})`);
  console.log(`───────────────────────────────────────────`);
  printSummary(schema);

  const { httpServer, reloadSchema } = createServer(schema);

  // ── File watcher ────────────────────────────────────────────────────────────
  // Debounce: editors often flush a file in multiple writes; wait 200ms for
  // the dust to settle before reloading.
  let debounceTimer: NodeJS.Timeout | null = null;

  fs.watch(schemaPath, () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      console.log(`\n[mock-api-server] Schema file changed — reloading…`);
      try {
        const updated = await loadSchema(schemaPath);
        reloadSchema(updated);
      } catch (err) {
        console.error(`[mock-api-server] Reload failed (server keeps running with old schema):`);
        console.error((err as Error).message);
      }
    }, 200);
  });

  // ── Start server ────────────────────────────────────────────────────────────
  httpServer.listen(port, () => {
    console.log(`\n✓ Server ready → http://localhost:${port}`);
    console.log(`  Watching schema file for changes…`);
    console.log('\nPress Ctrl+C to stop.\n');
  });

  const shutdown = (): void => {
    console.log('\nShutting down…');
    httpServer.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[mock-api-server] Fatal error:', err);
  process.exit(1);
});
>>>>>>> 820daac (Initialize mock API server with essential files, including package.json, README, and schema example. Add .gitignore, TypeScript configuration, and data generation logic. Implement server setup and schema loading functionality.)
