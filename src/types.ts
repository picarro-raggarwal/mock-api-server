<<<<<<< HEAD
// ---------------------------------------------------------------------------
// Schema Types — describes the shape of a mock-schema.json file
// ---------------------------------------------------------------------------

/**
 * Controls how a single field value is generated.
 *
 * `generate` maps to a dot-notation Faker.js path, e.g. "internet.email",
 * "datatype.uuid", "number.int", "lorem.sentence" etc.
 * Use the special values:
 *   - "uuid"        → crypto.randomUUID()
 *   - "timestamp"   → Date.now()
 *   - "isoDate"     → new Date().toISOString()
 *   - "increment"   → auto-incrementing integer (resets per request)
 *
 * When `randomize` is false the `staticValue` is always returned as-is.
 */
export interface FieldSchema {
  /** Human-readable description of what this field represents */
  description?: string;

  /** Hint / prompt used for documentation or future AI-based generation */
  prompt?: string;

  /**
   * Primitive type of this field.
   * "array" and "object" require a nested `schema`.
   * "enum" requires `options`.
   */
  type: "string" | "number" | "boolean" | "enum" | "array" | "object" | "null";

  /**
   * Faker.js dot-notation path (e.g. "internet.email", "lorem.sentence").
   * Also accepts shorthand specials: "uuid", "timestamp", "isoDate", "increment".
   * Ignored when `randomize` is false.
   */
  generate?: string;

  /**
   * Faker.js args passed to the generator function, e.g. { min: 1, max: 100 }.
   * Merged with `min` / `max` for convenience.
   */
  args?: Record<string, unknown>;

  /** Minimum value for numbers, or minimum length for strings/arrays */
  min?: number;

  /** Maximum value for numbers, or maximum length for strings/arrays */
  max?: number;

  /**
   * Possible values when type is "enum".
   * One value is chosen at random (unless randomize is false, in which case
   * the first value is used).
   */
  options?: unknown[];

  /**
   * Returned as-is when randomize is false.
   * Also used as the fallback when no `generate` is specified.
   */
  staticValue?: unknown;

  /**
   * Whether to randomize this field.
   * Defaults to true.
   */
  randomize?: boolean;

  /**
   * Probability (0–1) that this field is included in the output at all.
   * 1 = always present, 0 = never present. Defaults to 1.
   */
  presence?: number;

  /** Nested field definitions for type "object" */
  schema?: Record<string, FieldSchema>;

  /**
   * Number of items to generate for type "array".
   * Can be a fixed number or a { min, max } range.
   */
  count?: number | { min: number; max: number };

  /** Item schema for type "array" */
  items?: FieldSchema;
}

// ---------------------------------------------------------------------------
// REST Endpoint Schema
// ---------------------------------------------------------------------------

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface EndpointSchema {
  /** HTTP method */
  method: HttpMethod;

  /**
   * URL path to register, supports Express-style params e.g. /items/:id.
   * Query params are matched automatically.
   */
  path: string;

  /** Human-readable description of this endpoint */
  description?: string;

  /** Simulated network delay in milliseconds (default 0) */
  delay?: number;

  /** HTTP status code to respond with (default 200) */
  statusCode?: number;

  /**
   * Response body schema.
   * Use type "object" or "array" at the top level.
   */
  response: FieldSchema;

  /**
   * When true this endpoint is disabled and returns 404.
   * Defaults to false.
   */
  disabled?: boolean;

  /**
   * Override headers to include in the response,
   * e.g. { "X-Total-Count": "100" }.
   * Header values may reference a dot-path into the generated response body
   * by wrapping in double curly braces: "{{ total }}".
   */
  headers?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// WebSocket / Socket.IO Event Schema
// ---------------------------------------------------------------------------

export type SocketTrigger =
  | "interval"   // emit repeatedly every `interval` ms
  | "connect"    // emit once when a client connects
  | "request";   // emit only when client sends a matching event

export interface SocketEventSchema {
  /** Socket.IO event name to emit */
  event: string;

  /** Human-readable description */
  description?: string;

  /**
   * When to emit this event.
   * - "interval": automatically emitted every `interval` ms
   * - "connect": emitted once when a new client connects
   * - "request": emitted in response to an inbound client event named `listenEvent`
   */
  trigger: SocketTrigger;

  /**
   * Interval in milliseconds between emissions.
   * Required when trigger is "interval".
   */
  interval?: number;

  /**
   * The client event name that triggers this emission.
   * Required when trigger is "request".
   */
  listenEvent?: string;

  /** Namespace to emit on (default "/") */
  namespace?: string;

  /**
   * Whether to emit to all connected clients (broadcast) or
   * only the requesting socket. Defaults to true.
   */
  broadcast?: boolean;

  /** Payload schema — same FieldSchema rules apply */
  payload: FieldSchema;

  /**
   * When true this event is disabled.
   * Defaults to false.
   */
  disabled?: boolean;
}

// ---------------------------------------------------------------------------
// Root Schema
// ---------------------------------------------------------------------------

export interface MockSchema {
  /** Schema format version — currently "1.0" */
  version: string;

  /** Optional human-readable title for this schema */
  title?: string;

  /** REST endpoint definitions */
  endpoints?: EndpointSchema[];

  /** Socket.IO event definitions */
  sockets?: SocketEventSchema[];
}

// ---------------------------------------------------------------------------
// Internal runtime types
// ---------------------------------------------------------------------------

export interface LoadedSchema {
  schema: MockSchema;
  filePath: string;
  loadedAt: Date;
=======
export type FieldType = 'string' | 'number' | 'boolean' | 'enum' | 'object' | 'array' | 'null';

export interface CountRange {
  min: number;
  max: number;
}

export interface FieldSchema {
  type: FieldType;
  description?: string;

  // Static / controlled value
  staticValue?: unknown;
  randomize?: boolean;

  // Probability the field has a real value (0–1). If check fails, field is null.
  presence?: number;

  // Faker.js generator key, e.g. "number.int", "internet.email", "timestamp"
  generate?: string;

  // Extra args forwarded to the faker method (e.g. { length: 8 }, { fractionDigits: 2 })
  args?: Record<string, unknown>;

  // Number range for numeric generators (can also be inside args)
  min?: number;
  max?: number;

  // Enum options
  options?: string[];

  // Object fields
  schema?: Record<string, FieldSchema>;

  // Array settings
  count?: number | CountRange;
  items?: FieldSchema;
}

export interface EndpointSchema {
  method: string;
  path: string;
  description?: string;
  delay?: number;
  statusCode?: number;
  response: FieldSchema;
}

export interface SocketEventSchema {
  event: string;
  description?: string;
  trigger: 'interval' | 'connect';
  interval?: number;
  namespace?: string;
  payload: FieldSchema;
}

export interface MockSchema {
  version?: string;
  title?: string;
  endpoints: EndpointSchema[];
  sockets: SocketEventSchema[];
>>>>>>> 820daac (Initialize mock API server with essential files, including package.json, README, and schema example. Add .gitignore, TypeScript configuration, and data generation logic. Implement server setup and schema loading functionality.)
}
