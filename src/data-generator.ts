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
  }
  return result;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveCount(count?: number | { min: number; max: number }): number {
  if (count === undefined) return 10;
  if (typeof count === "number") return count;
  return faker.number.int({ min: count.min, max: count.max });
}
