/**
 * Schema validator — checks every field in a mock schema file for correctness
 * and emits actionable error / warning messages with exact JSON paths.
 *
 * Errors   → schema cannot be used; server refuses to load it.
 * Warnings → schema is loadable but a field may behave unexpectedly.
 */

// ─── Constants ────────────────────────────────────────────────────────────────

export const VALID_FIELD_TYPES = [
  'string', 'number', 'boolean', 'enum', 'object', 'array', 'null',
] as const;

export const VALID_HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

export const VALID_SOCKET_TRIGGERS = ['interval', 'connect'] as const;

/**
 * All generator keys the data-generator understands.
 * If a schema uses a key not in this list the server will return null and warn
 * at runtime — but validation catches it earlier.
 */
export const VALID_GENERATORS = [
  'timestamp',
  'increment',
  'uuid',
  'string.uuid',
  'string.alphanumeric',
  'number.int',
  'number.float',
  'internet.username',
  'internet.email',
  'internet.domainWord',
  'lorem.sentence',
  'lorem.word',
  'person.fullName',
  'person.firstName',
  'person.lastName',
  'commerce.department',
  'commerce.productName',
  'helpers.arrayElement',
] as const;

// ─── Issue types ──────────────────────────────────────────────────────────────

export interface ValidationIssue {
  level: 'error' | 'warning';
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function err(issues: ValidationIssue[], path: string, message: string): void {
  issues.push({ level: 'error', path, message });
}

function warn(issues: ValidationIssue[], path: string, message: string): void {
  issues.push({ level: 'warning', path, message });
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// ─── FieldSchema validator ────────────────────────────────────────────────────

function validateFieldSchema(
  value: unknown,
  path: string,
  issues: ValidationIssue[],
  insideArray = false,
): void {
  if (!isPlainObject(value)) {
    err(issues, path, 'must be an object');
    return;
  }

  const s = value;

  // ── type ──────────────────────────────────────────────────────────────────
  if (!('type' in s)) {
    err(issues, `${path}.type`, 'required — must be one of: ' + VALID_FIELD_TYPES.join(', '));
    return; // can't validate further without type
  }

  const type = s['type'];

  if (!VALID_FIELD_TYPES.includes(type as (typeof VALID_FIELD_TYPES)[number])) {
    err(
      issues,
      `${path}.type`,
      `"${type}" is not valid — must be one of: ${VALID_FIELD_TYPES.join(', ')}`,
    );
    return;
  }

  // ── presence ──────────────────────────────────────────────────────────────
  if ('presence' in s && s['presence'] !== undefined) {
    const p = s['presence'];
    if (typeof p !== 'number' || p < 0 || p > 1) {
      err(issues, `${path}.presence`, 'must be a number between 0 and 1 (e.g. 0.3 = 30% chance)');
    }
  }

  // ── randomize + staticValue consistency ───────────────────────────────────
  const hasStatic = 'staticValue' in s;
  const randomize = s['randomize'];

  if ('randomize' in s && typeof randomize !== 'boolean') {
    err(issues, `${path}.randomize`, 'must be a boolean (true or false)');
  }

  if (hasStatic && randomize !== false) {
    warn(
      issues,
      `${path}.staticValue`,
      'staticValue is defined but randomize is not false — value will be randomly generated, staticValue ignored. Set "randomize": false to pin the value.',
    );
  }

  // ── type-specific rules ───────────────────────────────────────────────────

  switch (type as (typeof VALID_FIELD_TYPES)[number]) {
    case 'string':
      validateGeneratorField(s, path, issues, 'string');
      break;

    case 'number':
      validateGeneratorField(s, path, issues, 'number');
      validateNumberRange(s, path, issues);
      if (s['generate'] === 'increment' && !insideArray) {
        warn(
          issues,
          `${path}.generate`,
          '"increment" is designed for use inside array items — it will always return 0 outside an array context',
        );
      }
      break;

    case 'boolean':
      // No required extra fields — staticValue + randomize already checked above
      break;

    case 'null':
      // No required extra fields
      break;

    case 'enum':
      validateEnumSchema(s, path, issues);
      break;

    case 'object':
      validateObjectSchema(s, path, issues, insideArray);
      break;

    case 'array':
      validateArraySchema(s, path, issues);
      break;
  }
}

// ─── Type-specific validators ─────────────────────────────────────────────────

function validateGeneratorField(
  s: Record<string, unknown>,
  path: string,
  issues: ValidationIssue[],
  fieldType: 'string' | 'number',
): void {
  if (!('generate' in s)) return;

  const gen = s['generate'];
  if (typeof gen !== 'string') {
    err(issues, `${path}.generate`, 'must be a string (generator key)');
    return;
  }

  if (!VALID_GENERATORS.includes(gen as (typeof VALID_GENERATORS)[number])) {
    err(
      issues,
      `${path}.generate`,
      `"${gen}" is not a known generator.\n  Valid generators: ${VALID_GENERATORS.join(', ')}`,
    );
    return;
  }

  // Generator ↔ type compatibility
  const numberOnlyGenerators = ['number.int', 'number.float', 'increment', 'timestamp'];
  const stringOnlyGenerators = [
    'uuid', 'string.uuid', 'string.alphanumeric',
    'internet.username', 'internet.email', 'internet.domainWord',
    'lorem.sentence', 'lorem.word',
    'person.fullName', 'person.firstName', 'person.lastName',
    'commerce.department', 'commerce.productName',
  ];

  if (fieldType === 'string' && numberOnlyGenerators.includes(gen)) {
    warn(
      issues,
      `${path}.generate`,
      `"${gen}" produces a number but this field is type "string" — the value will be returned as-is (no coercion)`,
    );
  }
  if (fieldType === 'number' && stringOnlyGenerators.includes(gen)) {
    warn(
      issues,
      `${path}.generate`,
      `"${gen}" produces a string but this field is type "number" — the value will be returned as-is (no coercion)`,
    );
  }

  // Generator-specific args validation
  const args = s['args'];

  if (gen === 'helpers.arrayElement') {
    if (!isPlainObject(args) || !Array.isArray(args['array']) || (args['array'] as unknown[]).length === 0) {
      err(
        issues,
        `${path}.args`,
        '"helpers.arrayElement" requires args.array to be a non-empty array, e.g. "args": { "array": ["A", "B"] }',
      );
    }
  }

  if (gen === 'string.alphanumeric') {
    if (args !== undefined && isPlainObject(args) && 'length' in args) {
      const len = args['length'];
      if (typeof len !== 'number' || !Number.isInteger(len) || len < 1) {
        err(issues, `${path}.args.length`, 'must be a positive integer');
      }
    }
  }

  if (gen === 'number.float' && isPlainObject(args) && 'fractionDigits' in args) {
    const fd = args['fractionDigits'];
    if (typeof fd !== 'number' || !Number.isInteger(fd) || fd < 0 || fd > 20) {
      err(issues, `${path}.args.fractionDigits`, 'must be an integer 0–20');
    }
  }
}

function validateNumberRange(
  s: Record<string, unknown>,
  path: string,
  issues: ValidationIssue[],
): void {
  const topMin = s['min'];
  const topMax = s['max'];
  const args = isPlainObject(s['args']) ? s['args'] : null;
  const argsMin = args?.['min'];
  const argsMax = args?.['max'];

  const min = argsMin ?? topMin;
  const max = argsMax ?? topMax;

  if (topMin !== undefined && typeof topMin !== 'number') {
    err(issues, `${path}.min`, 'must be a number');
  }
  if (topMax !== undefined && typeof topMax !== 'number') {
    err(issues, `${path}.max`, 'must be a number');
  }
  if (typeof min === 'number' && typeof max === 'number' && min > max) {
    err(issues, `${path}`, `min (${min}) must be ≤ max (${max})`);
  }
}

function validateEnumSchema(
  s: Record<string, unknown>,
  path: string,
  issues: ValidationIssue[],
): void {
  if (!('options' in s) || !Array.isArray(s['options']) || s['options'].length === 0) {
    err(
      issues,
      `${path}.options`,
      'required for enum type — must be a non-empty array of strings, e.g. "options": ["A", "B", "C"]',
    );
    return;
  }

  const options = s['options'] as unknown[];
  const nonStrings = options.filter((o) => typeof o !== 'string');
  if (nonStrings.length > 0) {
    err(issues, `${path}.options`, 'all values must be strings');
  }

  // If staticValue is pinned, check it exists in options
  const hasStatic = 'staticValue' in s;
  if (hasStatic && s['randomize'] === false) {
    if (!options.includes(s['staticValue'])) {
      err(
        issues,
        `${path}.staticValue`,
        `"${s['staticValue']}" is not in options [${options.join(', ')}]`,
      );
    }
  }
}

function validateObjectSchema(
  s: Record<string, unknown>,
  path: string,
  issues: ValidationIssue[],
  insideArray: boolean,
): void {
  if (!('schema' in s)) return; // empty object is allowed

  const schema = s['schema'];
  if (!isPlainObject(schema)) {
    err(issues, `${path}.schema`, 'must be an object mapping field names → FieldSchema');
    return;
  }

  for (const [key, fieldDef] of Object.entries(schema)) {
    validateFieldSchema(fieldDef, `${path}.schema.${key}`, issues, insideArray);
  }
}

function validateArraySchema(
  s: Record<string, unknown>,
  path: string,
  issues: ValidationIssue[],
): void {
  if (!('items' in s) || s['items'] === undefined) {
    err(issues, `${path}.items`, 'required for array type — define the schema for each element');
    return;
  }

  validateFieldSchema(s['items'], `${path}.items`, issues, true /* insideArray */);

  if ('count' in s && s['count'] !== undefined) {
    const count = s['count'];
    if (typeof count === 'number') {
      if (!Number.isInteger(count) || count < 0) {
        err(issues, `${path}.count`, 'must be a non-negative integer or a { min, max } object');
      }
    } else if (isPlainObject(count)) {
      const { min, max } = count as { min?: unknown; max?: unknown };
      if (typeof min !== 'number' || !Number.isInteger(min) || min < 0) {
        err(issues, `${path}.count.min`, 'must be a non-negative integer');
      }
      if (typeof max !== 'number' || !Number.isInteger(max) || max < 1) {
        err(issues, `${path}.count.max`, 'must be a positive integer');
      }
      if (typeof min === 'number' && typeof max === 'number' && min > max) {
        err(issues, `${path}.count`, `min (${min}) must be ≤ max (${max})`);
      }
    } else {
      err(issues, `${path}.count`, 'must be a positive integer or a { min, max } object');
    }
  }
}

// ─── Endpoint validator ───────────────────────────────────────────────────────

function validateEndpoint(value: unknown, idx: number, issues: ValidationIssue[]): void {
  const path = `endpoints[${idx}]`;

  if (!isPlainObject(value)) {
    err(issues, path, 'must be an object');
    return;
  }

  const e = value;

  // method
  if (!('method' in e) || typeof e['method'] !== 'string' || !e['method'].trim()) {
    err(issues, `${path}.method`, `required — must be one of: ${VALID_HTTP_METHODS.join(', ')}`);
  } else if (!VALID_HTTP_METHODS.includes(e['method'].toUpperCase() as (typeof VALID_HTTP_METHODS)[number])) {
    err(
      issues,
      `${path}.method`,
      `"${e['method']}" is not valid — must be one of: ${VALID_HTTP_METHODS.join(', ')}`,
    );
  }

  // path
  if (!('path' in e) || typeof e['path'] !== 'string' || !e['path'].trim()) {
    err(issues, `${path}.path`, 'required — must be a non-empty string (e.g. "/api/users")');
  } else if (!e['path'].startsWith('/')) {
    err(issues, `${path}.path`, 'must start with "/" (e.g. "/api/users" or "/api/items/:id")');
  }

  // statusCode
  if ('statusCode' in e && e['statusCode'] !== undefined) {
    const sc = e['statusCode'];
    if (typeof sc !== 'number' || !Number.isInteger(sc) || sc < 100 || sc > 599) {
      err(issues, `${path}.statusCode`, 'must be a valid HTTP status code integer (100–599)');
    }
  }

  // delay
  if ('delay' in e && e['delay'] !== undefined) {
    const d = e['delay'];
    if (typeof d !== 'number' || d < 0) {
      err(issues, `${path}.delay`, 'must be a non-negative number (milliseconds, e.g. 100)');
    }
  }

  // response
  if (!('response' in e) || e['response'] === undefined) {
    err(issues, `${path}.response`, 'required — define the FieldSchema for the response body');
  } else {
    validateFieldSchema(e['response'], `${path}.response`, issues);
  }
}

// ─── Socket event validator ───────────────────────────────────────────────────

function validateSocketEvent(value: unknown, idx: number, issues: ValidationIssue[]): void {
  const path = `sockets[${idx}]`;

  if (!isPlainObject(value)) {
    err(issues, path, 'must be an object');
    return;
  }

  const e = value;

  // event
  if (!('event' in e) || typeof e['event'] !== 'string' || !e['event'].trim()) {
    err(issues, `${path}.event`, 'required — the Socket.IO event name (e.g. "live_metrics")');
  }

  // trigger
  if (!('trigger' in e) || !VALID_SOCKET_TRIGGERS.includes(e['trigger'] as (typeof VALID_SOCKET_TRIGGERS)[number])) {
    err(
      issues,
      `${path}.trigger`,
      `required — must be "interval" (emit on a timer) or "connect" (emit once on client connect)`,
    );
  }

  // interval (required when trigger === "interval")
  if (e['trigger'] === 'interval') {
    if (!('interval' in e) || e['interval'] === undefined) {
      err(
        issues,
        `${path}.interval`,
        'required when trigger is "interval" — milliseconds between emits (e.g. 3000)',
      );
    } else {
      const iv = e['interval'];
      if (typeof iv !== 'number' || !Number.isInteger(iv) || iv <= 0) {
        err(issues, `${path}.interval`, 'must be a positive integer (milliseconds, e.g. 3000)');
      }
    }
  }

  // namespace
  if ('namespace' in e && e['namespace'] !== undefined) {
    const ns = e['namespace'];
    if (typeof ns !== 'string' || !ns.startsWith('/')) {
      err(
        issues,
        `${path}.namespace`,
        'must be a string starting with "/" (e.g. "/" or "/metrics")',
      );
    }
  }

  // payload
  if (!('payload' in e) || e['payload'] === undefined) {
    err(issues, `${path}.payload`, 'required — define the FieldSchema for the emitted payload');
  } else {
    validateFieldSchema(e['payload'], `${path}.payload`, issues);
  }
}

// ─── Top-level validator ──────────────────────────────────────────────────────

export function validateSchema(raw: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];

  if (!isPlainObject(raw)) {
    err(issues, '(root)', 'schema must be a JSON object at the top level');
    return { valid: false, issues };
  }

  const s = raw;

  // version — optional string
  if ('version' in s && s['version'] !== undefined && typeof s['version'] !== 'string') {
    err(issues, 'version', 'must be a string (e.g. "1.0")');
  }

  // title — optional string
  if ('title' in s && s['title'] !== undefined && typeof s['title'] !== 'string') {
    err(issues, 'title', 'must be a string');
  }

  // endpoints — required array
  if (!('endpoints' in s) || !Array.isArray(s['endpoints'])) {
    err(issues, 'endpoints', 'required — must be an array of endpoint definitions');
  } else {
    (s['endpoints'] as unknown[]).forEach((ep, i) => validateEndpoint(ep, i, issues));
  }

  // sockets — optional array
  if ('sockets' in s) {
    if (!Array.isArray(s['sockets'])) {
      err(issues, 'sockets', 'must be an array of socket event definitions (or omit it entirely)');
    } else {
      (s['sockets'] as unknown[]).forEach((ev, i) => validateSocketEvent(ev, i, issues));
    }
  }

  const hasErrors = issues.some((i) => i.level === 'error');
  return { valid: !hasErrors, issues };
}

// ─── Pretty-print helper (used by schema-loader) ──────────────────────────────

export function formatValidationResult(result: ValidationResult, schemaPath: string): string {
  const errors = result.issues.filter((i) => i.level === 'error');
  const warnings = result.issues.filter((i) => i.level === 'warning');

  const lines: string[] = [];

  if (errors.length > 0) {
    lines.push(`\n✗ Schema validation failed: ${schemaPath}`);
    lines.push(`  ${errors.length} error(s) found:\n`);
    for (const e of errors) {
      lines.push(`  ✗  ${e.path}`);
      lines.push(`       ${e.message}\n`);
    }
  }

  if (warnings.length > 0) {
    lines.push(`  ${warnings.length} warning(s):\n`);
    for (const w of warnings) {
      lines.push(`  ⚠  ${w.path}`);
      lines.push(`       ${w.message}\n`);
    }
  }

  return lines.join('\n');
}
