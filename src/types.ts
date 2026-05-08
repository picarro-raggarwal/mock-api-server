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

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface EndpointSchema {
  method: string;
  path: string;
  description?: string;
  delay?: number;
  statusCode?: number;
  response: FieldSchema;
  disabled?: boolean;
  headers?: Record<string, string>;
}

export type SocketTrigger = "interval" | "connect" | "request";

export interface SocketEventSchema {
  event: string;
  description?: string;
  trigger: SocketTrigger;
  interval?: number;
  namespace?: string;
  payload: FieldSchema;
  disabled?: boolean;
  listenEvent?: string;
  broadcast?: boolean;
}

export interface MockSchema {
  version?: string;
  title?: string;
  endpoints: EndpointSchema[];
  sockets: SocketEventSchema[];
}
