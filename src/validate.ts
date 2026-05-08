#!/usr/bin/env node
/**
 * Standalone schema validator CLI.
 *
 * Usage:
 *   npm run validate -- --schema ./mock-schema.jsonc
 *   npx tsx src/validate.ts --schema ./mock-schema.jsonc
 *
 * Exit codes:
 *   0  — schema is valid (warnings may still be printed)
 *   1  — schema has errors or could not be parsed
 */

import fs from 'fs';
import path from 'path';
import JSON5 from 'json5';
import {
  validateSchema,
  VALID_FIELD_TYPES,
  VALID_HTTP_METHODS,
  VALID_SOCKET_TRIGGERS,
  VALID_GENERATORS,
  type ValidationIssue,
} from './schema-validator';

// ─── ANSI colours (no external dep) ──────────────────────────────────────────

const C = {
  reset:  '\x1b[0m',
  bold:   '\x1b[1m',
  dim:    '\x1b[2m',
  red:    '\x1b[31m',
  green:  '\x1b[32m',
  yellow: '\x1b[33m',
  cyan:   '\x1b[36m',
  white:  '\x1b[37m',
};

const bold   = (s: string) => `${C.bold}${s}${C.reset}`;
const dim    = (s: string) => `${C.dim}${s}${C.reset}`;
const red    = (s: string) => `${C.red}${s}${C.reset}`;
const green  = (s: string) => `${C.green}${s}${C.reset}`;
const yellow = (s: string) => `${C.yellow}${s}${C.reset}`;
const cyan   = (s: string) => `${C.cyan}${s}${C.reset}`;

// ─── Argument parsing ─────────────────────────────────────────────────────────

function parseArgs(): { schemaPath: string; help: boolean } {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    return { schemaPath: '', help: true };
  }

  const flagIdx = args.findIndex((a) => a === '--schema' || a === '-s');
  if (flagIdx !== -1 && args[flagIdx + 1]) {
    return { schemaPath: args[flagIdx + 1], help: false };
  }

  // Positional arg fallback
  const positional = args.find((a) => !a.startsWith('-'));
  if (positional) return { schemaPath: positional, help: false };

  // Default
  return { schemaPath: path.join(process.cwd(), 'mock-schema.json'), help: false };
}

// ─── Output helpers ───────────────────────────────────────────────────────────

function printHelp(): void {
  console.log(`
${bold('mock-api-server schema validator')}

  Validates a mock schema file and reports all errors and warnings
  ${dim('before you run the server — no server startup required.')}

${bold('Usage')}
  npm run validate ${dim('--')} --schema <path>
  npx tsx src/validate.ts --schema <path>
  npx tsx src/validate.ts <path>            ${dim('# positional arg')}

${bold('Options')}
  --schema, -s <path>   Path to schema file (.json or .jsonc)   ${dim('[default: ./mock-schema.json]')}
  --help,   -h          Show this help

${bold('Exit codes')}
  0   Schema is valid (warnings may still be printed)
  1   Schema has errors or could not be parsed

${bold('Allowed field types')}       ${cyan(VALID_FIELD_TYPES.join('  '))}
${bold('Allowed HTTP methods')}      ${cyan(VALID_HTTP_METHODS.join('  '))}
${bold('Allowed socket triggers')}   ${cyan(VALID_SOCKET_TRIGGERS.join('  '))}
${bold('Allowed generators')}
${VALID_GENERATORS.map((g) => `  ${cyan(g)}`).join('\n')}
`);
}

function printIssueGroup(issues: ValidationIssue[], level: 'error' | 'warning'): void {
  const subset = issues.filter((i) => i.level === level);
  if (subset.length === 0) return;

  const icon  = level === 'error' ? red('✗') : yellow('⚠');
  const label = level === 'error'
    ? bold(red(`${subset.length} error${subset.length > 1 ? 's' : ''}`))
    : bold(yellow(`${subset.length} warning${subset.length > 1 ? 's' : ''}`));

  console.log(`\n  ${label}\n`);

  for (const issue of subset) {
    console.log(`  ${icon}  ${bold(issue.path)}`);
    // Indent every line of the message
    for (const line of issue.message.split('\n')) {
      console.log(`       ${dim(line)}`);
    }
    console.log();
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

function main(): void {
  const { schemaPath, help } = parseArgs();

  if (help) {
    printHelp();
    process.exit(0);
  }

  const resolved = path.resolve(schemaPath);

  console.log(`\n${bold('Validating')}  ${cyan(resolved)}\n`);

  // ── File check ──────────────────────────────────────────────────────────────
  if (!fs.existsSync(resolved)) {
    console.error(`  ${red('✗')}  File not found: ${resolved}\n`);
    console.error(`  ${dim('Tip: pass the path with --schema /path/to/my-schema.jsonc')}\n`);
    process.exit(1);
  }

  const raw = fs.readFileSync(resolved, 'utf-8');
  const lines = raw.split('\n').length;
  const bytes = Buffer.byteLength(raw, 'utf-8');
  console.log(`  ${dim(`${lines} lines · ${(bytes / 1024).toFixed(1)} KB`)}\n`);

  // ── Parse ──────────────────────────────────────────────────────────────────
  let parsed: unknown;
  try {
    parsed = JSON5.parse(raw);
  } catch (parseErr) {
    console.error(`  ${red('✗')}  ${bold('JSON parse error')}`);
    console.error(`       ${dim((parseErr as Error).message)}`);
    console.error(`\n  ${dim('The schema supports JSON5 format: // comments and trailing commas are allowed.')}\n`);
    process.exit(1);
  }

  // ── Validate ───────────────────────────────────────────────────────────────
  const result = validateSchema(parsed);
  const errors   = result.issues.filter((i) => i.level === 'error');
  const warnings = result.issues.filter((i) => i.level === 'warning');

  // ── Summary line ───────────────────────────────────────────────────────────
  const schema = parsed as Record<string, unknown>;
  const endpointCount = Array.isArray(schema['endpoints']) ? schema['endpoints'].length : '?';
  const socketCount   = Array.isArray(schema['sockets'])   ? schema['sockets'].length   : 0;
  console.log(`  ${dim(`endpoints: ${endpointCount}   sockets: ${socketCount}`)}`);

  // ── Print issues ───────────────────────────────────────────────────────────
  printIssueGroup(result.issues, 'error');
  printIssueGroup(result.issues, 'warning');

  // ── Final verdict ──────────────────────────────────────────────────────────
  if (result.valid) {
    const warnNote = warnings.length > 0
      ? yellow(`  (${warnings.length} warning${warnings.length > 1 ? 's' : ''} — see above)`)
      : '';
    console.log(`  ${green('✓')}  ${bold(green('Schema is valid'))}${warnNote}\n`);
    process.exit(0);
  } else {
    console.log(
      `  ${red('✗')}  ${bold(red(`Schema is invalid`))}` +
      `  ${dim(`— fix ${errors.length} error${errors.length > 1 ? 's' : ''} above`)}\n`,
    );
    process.exit(1);
  }
}

main();
