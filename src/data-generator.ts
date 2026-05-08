<<<<<<< HEAD
import { faker } from "@faker-js/faker";
import type { FieldSchema } from "./types";

// ---------------------------------------------------------------------------
// Auto-incrementing counter reset each top-level generate call
// ---------------------------------------------------------------------------
let incrementCounter = 0;

export function resetIncrementCounter(): void {
  incrementCounter = 0;
}

// ---------------------------------------------------------------------------
// Faker resolver — maps a dot-notation path to a faker call
// ---------------------------------------------------------------------------

/**
 * Resolves a `generate` string to a value using faker.
 * Supports:
 *   - Special shorthands: "uuid", "timestamp", "isoDate", "increment"
 *   - Dot-notation faker paths: "internet.email", "number.int", "lorem.sentence"
 *   - Falls back to faker.lorem.word() if the path cannot be resolved.
 */
function resolveFaker(generate: string, args?: Record<string, unknown>, min?: number, max?: number): unknown {
  const mergedArgs: Record<string, unknown> = { ...args };
  if (min !== undefined) mergedArgs.min = min;
  if (max !== undefined) mergedArgs.max = max;

  const hasArgs = Object.keys(mergedArgs).length > 0;

  switch (generate) {
    case "uuid":
      return faker.string.uuid();
    case "timestamp":
      return Date.now();
    case "isoDate":
      return new Date().toISOString();
    case "increment":
      return ++incrementCounter;
    default:
      break;
  }

  // Traverse the faker object using dot-notation
  const parts = generate.split(".");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let ref: any = faker;
  for (const part of parts) {
    if (ref && typeof ref === "object" && part in ref) {
      ref = ref[part];
    } else {
      console.warn(`[data-generator] Unknown faker path: "${generate}", falling back to lorem.word`);
      return faker.lorem.word();
    }
  }

  if (typeof ref === "function") {
    try {
      if (!hasArgs) return ref();

      // faker.helpers.arrayElement / arrayElements / shuffle take a positional
      // array argument, not an options object. Unwrap { array: [...] } → [...].
      const lastPart = parts[parts.length - 1];
      if (
        (lastPart === "arrayElement" || lastPart === "arrayElements" || lastPart === "shuffle") &&
        Array.isArray(mergedArgs["array"])
      ) {
        return ref(mergedArgs["array"] as unknown[]);
      }

      // faker.string.alphanumeric and similar string functions accept { length }
      // directly — pass the merged args object as-is.
      return ref(mergedArgs);
    } catch {
      // Some faker functions don't accept an options object — try with no args
      try {
        return ref();
      } catch {
        return faker.lorem.word();
      }
    }
  }

  return ref ?? faker.lorem.word();
}

// ---------------------------------------------------------------------------
// Core generator
// ---------------------------------------------------------------------------

/**
 * Generates a single value conforming to the given FieldSchema.
 * This function is recursive for nested objects and arrays.
 */
export function generateValue(field: FieldSchema): unknown {
  // Presence check — field might be optionally absent
  const presence = field.presence ?? 1;
  if (presence < 1 && Math.random() > presence) {
    return undefined;
  }

  const shouldRandomize = field.randomize !== false;

  switch (field.type) {
    case "null":
      return null;

    case "boolean":
      if (!shouldRandomize) return Boolean(field.staticValue ?? false);
      return faker.datatype.boolean();

    case "number": {
      if (!shouldRandomize) return field.staticValue ?? 0;
      if (field.generate) return resolveFaker(field.generate, field.args, field.min, field.max);
      return faker.number.float({ min: field.min ?? 0, max: field.max ?? 1000, fractionDigits: 2 });
    }

    case "string": {
      if (!shouldRandomize) return String(field.staticValue ?? "");
      if (field.generate) return String(resolveFaker(field.generate, field.args, field.min, field.max));
      return faker.lorem.word();
    }

    case "enum": {
      if (!field.options || field.options.length === 0) return null;
      if (!shouldRandomize) return field.options[0];
      return faker.helpers.arrayElement(field.options);
    }

    case "object": {
      if (!field.schema) return {};
      return generateObject(field.schema);
    }

    case "array": {
      const count = resolveCount(field.count);
      const itemSchema = field.items;
      if (!itemSchema) return [];

      // If item type is "object" with nested schema, generate each item as an object
      if (itemSchema.type === "object" && itemSchema.schema) {
        return Array.from({ length: count }, () => generateObject(itemSchema.schema!));
      }
      return Array.from({ length: count }, () => generateValue(itemSchema));
    }

    default:
      return field.staticValue ?? null;
  }
}

/**
 * Generates a plain object by iterating over a schema map.
 * Undefined values (from absent optional fields) are stripped.
 */
export function generateObject(schema: Record<string, FieldSchema>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, fieldSchema] of Object.entries(schema)) {
    const value = generateValue(fieldSchema);
    if (value !== undefined) {
      result[key] = value;
    }
=======
import { faker } from '@faker-js/faker';
import type { FieldSchema, CountRange } from './types';

interface GenContext {
  /** Shared counter for 'increment' generators within a single array iteration */
  arrayCounter: { value: number };
}

function resolveCount(count: number | CountRange | undefined): number {
  if (count === undefined) return 1;
  if (typeof count === 'number') return count;
  return faker.number.int({ min: count.min, max: count.max });
}

function callFaker(generate: string, schema: FieldSchema, ctx: GenContext): unknown {
  const { args, min, max } = schema;

  // Merge min/max that may live at the top level OR inside args
  const resolvedMin = (args?.min as number | undefined) ?? min;
  const resolvedMax = (args?.max as number | undefined) ?? max;

  switch (generate) {
    // ── Timestamps ──────────────────────────────────────────────────────────
    case 'timestamp':
      return Math.floor(Date.now() / 1000);

    // ── Sequence ─────────────────────────────────────────────────────────────
    case 'increment':
      return ctx.arrayCounter.value;

    // ── UUID ─────────────────────────────────────────────────────────────────
    case 'uuid':
    case 'string.uuid':
      return faker.string.uuid();

    // ── Numbers ──────────────────────────────────────────────────────────────
    case 'number.int':
      return faker.number.int({ min: resolvedMin, max: resolvedMax });

    case 'number.float':
      return faker.number.float({
        min: resolvedMin,
        max: resolvedMax,
        fractionDigits: args?.fractionDigits as number | undefined,
      });

    // ── Strings ──────────────────────────────────────────────────────────────
    case 'string.alphanumeric':
      return faker.string.alphanumeric({ length: args?.length as number | undefined ?? 8 });

    // ── Internet ─────────────────────────────────────────────────────────────
    case 'internet.username':
      return faker.internet.username();

    case 'internet.email':
      return faker.internet.email();

    case 'internet.domainWord':
      return faker.internet.domainWord();

    // ── Lorem ─────────────────────────────────────────────────────────────────
    case 'lorem.sentence':
      return faker.lorem.sentence();

    case 'lorem.word':
      return faker.lorem.word();

    // ── Person ───────────────────────────────────────────────────────────────
    case 'person.fullName':
      return faker.person.fullName();

    case 'person.firstName':
      return faker.person.firstName();

    case 'person.lastName':
      return faker.person.lastName();

    // ── Commerce ─────────────────────────────────────────────────────────────
    case 'commerce.department':
      return faker.commerce.department();

    case 'commerce.productName':
      return faker.commerce.productName();

    // ── Helpers ──────────────────────────────────────────────────────────────
    case 'helpers.arrayElement': {
      const arr = args?.array as unknown[];
      if (!Array.isArray(arr) || arr.length === 0) return null;
      return faker.helpers.arrayElement(arr);
    }

    default:
      console.warn(`[mock-api-server] Unknown generator: "${generate}" — returning null`);
      return null;
  }
}

// ─── Core value generator ─────────────────────────────────────────────────────

export function generateValue(schema: FieldSchema, ctx?: GenContext): unknown {
  const context: GenContext = ctx ?? { arrayCounter: { value: 0 } };

  // Presence check: if defined, the field has a `presence` probability of
  // being non-null. When the roll fails, return null regardless of type.
  if (schema.presence !== undefined && Math.random() > schema.presence) {
    return null;
  }

  switch (schema.type) {
    case 'null':
      return null;

    case 'boolean': {
      if (schema.staticValue !== undefined && schema.randomize === false) {
        return schema.staticValue;
      }
      return Math.random() > 0.5;
    }

    case 'string': {
      if (schema.staticValue !== undefined && schema.randomize === false) {
        return schema.staticValue;
      }
      if (schema.generate) return callFaker(schema.generate, schema, context);
      return faker.lorem.word();
    }

    case 'number': {
      if (schema.staticValue !== undefined && schema.randomize === false) {
        return schema.staticValue;
      }
      if (schema.generate) return callFaker(schema.generate, schema, context);
      return faker.number.int({ min: schema.min ?? 0, max: schema.max ?? 100 });
    }

    case 'enum': {
      if (schema.staticValue !== undefined && schema.randomize === false) {
        return schema.staticValue;
      }
      if (!schema.options || schema.options.length === 0) return null;
      return faker.helpers.arrayElement(schema.options);
    }

    case 'object': {
      if (!schema.schema) return {};
      return generateObject(schema.schema, context);
    }

    case 'array': {
      return generateArray(schema);
    }

    default:
      return null;
  }
}

// ─── Object generator ────────────────────────────────────────────────────────

function generateObject(
  objectSchema: Record<string, FieldSchema>,
  ctx: GenContext,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, fieldSchema] of Object.entries(objectSchema)) {
    result[key] = generateValue(fieldSchema, ctx);
>>>>>>> 820daac (Initialize mock API server with essential files, including package.json, README, and schema example. Add .gitignore, TypeScript configuration, and data generation logic. Implement server setup and schema loading functionality.)
  }
  return result;
}

<<<<<<< HEAD
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveCount(count?: number | { min: number; max: number }): number {
  if (count === undefined) return 10;
  if (typeof count === "number") return count;
  return faker.number.int({ min: count.min, max: count.max });
=======
// ─── Array generator ─────────────────────────────────────────────────────────

function generateArray(schema: FieldSchema): unknown[] {
  if (!schema.items) return [];
  const length = resolveCount(schema.count);
  // Each array gets its own counter starting at 1
  const ctx: GenContext = { arrayCounter: { value: 0 } };
  return Array.from({ length }, () => {
    ctx.arrayCounter.value++;
    return generateValue(schema.items!, ctx);
  });
>>>>>>> 820daac (Initialize mock API server with essential files, including package.json, README, and schema example. Add .gitignore, TypeScript configuration, and data generation logic. Implement server setup and schema loading functionality.)
}
