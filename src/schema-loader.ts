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
    process.stderr.write(report + '\n');
  }

  if (!result.valid) {
    throw new Error(report);
  }

  return parsed as MockSchema;
}
