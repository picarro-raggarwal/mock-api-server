import { faker } from '@faker-js/faker';
import type { FieldSchema, CountRange } from './types';

let incrementCounter = 0;

export function resetIncrementCounter(): void {
  incrementCounter = 0;
}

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
      return incrementCounter > 0 ? incrementCounter : ctx.arrayCounter.value;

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

export function generateObject(
  objectSchema: Record<string, FieldSchema>,
  ctx: GenContext,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, fieldSchema] of Object.entries(objectSchema)) {
    result[key] = generateValue(fieldSchema, ctx);
  }
  return result;
}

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
}
