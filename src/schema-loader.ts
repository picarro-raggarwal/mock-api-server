<<<<<<< HEAD
import fs from "fs";
import path from "path";
import chokidar from "chokidar";
import type { MockSchema, LoadedSchema } from "./types";

// ---------------------------------------------------------------------------
// JSONC support — strip single-line and multi-line comments before parsing
// ---------------------------------------------------------------------------

function stripJsonComments(src: string): string {
  let result = "";
  let i = 0;
  const len = src.length;

  while (i < len) {
    // Inside a string — copy verbatim until closing quote
    if (src[i] === '"') {
      result += src[i++];
      while (i < len) {
        if (src[i] === "\\" && i + 1 < len) {
          result += src[i] + src[i + 1];
          i += 2;
        } else if (src[i] === '"') {
          result += src[i++];
          break;
        } else {
          result += src[i++];
        }
      }
      continue;
    }

    // Single-line comment //
    if (src[i] === "/" && src[i + 1] === "/") {
      while (i < len && src[i] !== "\n") i++;
      continue;
    }

    // Multi-line comment /* ... */
    if (src[i] === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < len && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
      continue;
    }

    result += src[i++];
  }

  return result;
}

type ChangeCallback = (loaded: LoadedSchema) => void;

// ---------------------------------------------------------------------------
// Schema Loader — reads a mock-schema.json file and watches for changes
// ---------------------------------------------------------------------------

export class SchemaLoader {
  private filePath: string;
  private current: LoadedSchema | null = null;
  private callbacks: ChangeCallback[] = [];
  private watcher: ReturnType<typeof chokidar.watch> | null = null;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
  }

  /** Load the schema from disk and notify listeners */
  load(): LoadedSchema {
    const raw = fs.readFileSync(this.filePath, "utf-8");
    let parsed: MockSchema;
    try {
      parsed = JSON.parse(stripJsonComments(raw)) as MockSchema;
    } catch (err) {
      throw new Error(`[schema-loader] Failed to parse JSON at "${this.filePath}": ${String(err)}`);
    }

    this.validate(parsed);

    this.current = {
      schema: parsed,
      filePath: this.filePath,
      loadedAt: new Date(),
    };

    console.log(`[schema-loader] Loaded schema from "${this.filePath}" at ${this.current.loadedAt.toISOString()}`);
    console.log(`  → ${parsed.endpoints?.length ?? 0} REST endpoint(s), ${parsed.sockets?.length ?? 0} socket event(s)`);

    return this.current;
  }

  /** Start watching the schema file and reload on changes */
  watch(): void {
    if (this.watcher) return;

    this.watcher = chokidar.watch(this.filePath, {
      persistent: true,
      ignoreInitial: true,
    });

    this.watcher.on("change", () => {
      console.log(`\n[schema-loader] Detected change in "${this.filePath}" — reloading...`);
      try {
        const loaded = this.load();
        this.callbacks.forEach((cb) => cb(loaded));
      } catch (err) {
        console.error(`[schema-loader] Reload failed:`, err);
      }
    });

    console.log(`[schema-loader] Watching "${this.filePath}" for changes...`);
  }

  /** Stop watching */
  unwatch(): void {
    this.watcher?.close();
    this.watcher = null;
  }

  /** Register a callback that fires whenever the schema is reloaded */
  onChange(callback: ChangeCallback): void {
    this.callbacks.push(callback);
  }

  /** Returns the currently loaded schema, or throws if not yet loaded */
  getCurrent(): LoadedSchema {
    if (!this.current) {
      throw new Error("[schema-loader] Schema not loaded yet. Call load() first.");
    }
    return this.current;
  }

  // ---------------------------------------------------------------------------
  // Validation — basic structural checks
  // ---------------------------------------------------------------------------

  private validate(schema: MockSchema): void {
    if (!schema.version) {
      throw new Error('[schema-loader] Schema must have a "version" field.');
    }

    (schema.endpoints ?? []).forEach((ep, i) => {
      if (!ep.method) throw new Error(`[schema-loader] Endpoint[${i}] is missing "method".`);
      if (!ep.path) throw new Error(`[schema-loader] Endpoint[${i}] is missing "path".`);
      if (!ep.response) throw new Error(`[schema-loader] Endpoint[${i}] (${ep.method} ${ep.path}) is missing "response".`);
    });

    (schema.sockets ?? []).forEach((ev, i) => {
      if (!ev.event) throw new Error(`[schema-loader] Socket[${i}] is missing "event".`);
      if (!ev.trigger) throw new Error(`[schema-loader] Socket[${i}] ("${ev.event}") is missing "trigger".`);
      if (ev.trigger === "interval" && !ev.interval) {
        throw new Error(`[schema-loader] Socket[${i}] ("${ev.event}") trigger "interval" requires an "interval" value.`);
      }
      if (!ev.payload) throw new Error(`[schema-loader] Socket[${i}] ("${ev.event}") is missing "payload".`);
    });
  }
}

// ---------------------------------------------------------------------------
// Convenience factory — loads multiple schema files and merges them
// ---------------------------------------------------------------------------

export function loadSchemas(filePaths: string[]): MockSchema {
  const merged: MockSchema = { version: "1.0", endpoints: [], sockets: [] };

  for (const fp of filePaths) {
    const loader = new SchemaLoader(fp);
    const { schema } = loader.load();
    merged.endpoints!.push(...(schema.endpoints ?? []));
    merged.sockets!.push(...(schema.sockets ?? []));
  }

  return merged;
=======
import fs from 'fs';
import path from 'path';
import JSON5 from 'json5';
import type { MockSchema } from './types';
import { validateSchema, formatValidationResult } from './schema-validator';

/**
 * Load and validate a mock schema from a JSON or JSONC (JSON-with-comments) file.
 *
 * Throws on:
 *   - File not found
 *   - Unparseable JSON / JSON5
 *   - Validation errors (wrong types, missing required fields, etc.)
 *
 * Logs warnings to stderr for non-fatal issues (e.g. staticValue with no randomize: false).
 */
export async function loadSchema(schemaPath: string): Promise<MockSchema> {
  const resolved = path.resolve(schemaPath);

  if (!fs.existsSync(resolved)) {
    throw new Error(
      `Schema file not found: ${resolved}\n` +
      `  Tip: pass the path with --schema /path/to/mock-schema.json\n` +
      `       or set the SCHEMA_PATH environment variable.`,
    );
  }

  const raw = fs.readFileSync(resolved, 'utf-8');

  let parsed: unknown;
  try {
    parsed = JSON5.parse(raw);
  } catch (err) {
    throw new Error(
      `Failed to parse schema file: ${resolved}\n` +
      `  JSON parse error: ${(err as Error).message}\n` +
      `  Tip: the schema supports JSON with // comments and trailing commas (JSON5 format).`,
    );
  }

  const result = validateSchema(parsed);
  const report = formatValidationResult(result, resolved);

  if (result.issues.some((i) => i.level === 'warning') && !result.issues.some((i) => i.level === 'error')) {
    // Print warnings but continue
    process.stderr.write(report + '\n');
  }

  if (!result.valid) {
    throw new Error(report);
  }

  return parsed as MockSchema;
>>>>>>> 820daac (Initialize mock API server with essential files, including package.json, README, and schema example. Add .gitignore, TypeScript configuration, and data generation logic. Implement server setup and schema loading functionality.)
}
