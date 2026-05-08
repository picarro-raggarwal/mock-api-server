# mock-api-server

A schema-driven mock HTTP + Socket.IO server for frontend development.  
Point it at **any** schema file → get a fully working API server with realistic generated data. No real backend required.

Works with any frontend: Vite, Next.js, Create React App, Angular, plain HTML — anything that makes HTTP requests.

---

## Table of contents

1. [Setup](#1-setup)
2. [Write your schema](#2-write-your-schema)
3. [Generate schema with AI](#3-generate-schema-with-ai)
4. [Validate the schema](#4-validate-the-schema)
5. [Start the server](#5-start-the-server)
6. [Connect your app](#6-connect-your-app)
7. [Hot reload](#7-hot-reload)
8. [Schema reference](#8-schema-reference)
9. [Project structure](#9-project-structure)

---

## 1. Setup

```bash
git clone <repo-url>
cd mock-api-server
npm install
```

---

## 2. Write your schema

The schema file is **JSON with `//` comments** (JSON5 format). It describes every REST endpoint and Socket.IO event the server should serve.

Copy `schema.example.jsonc` as your starting point — it contains every rule annotated inline:

```bash
cp schema.example.jsonc ../my-project/mock-schema.jsonc
# Edit it to match your API
```

**Minimal example:**

```jsonc
{
  "version": "1.0",
  "title": "My App Mock API",

  "endpoints": [
    {
      "method": "GET",
      "path": "/api/users",
      "description": "List users",
      "delay": 80,
      "statusCode": 200,
      "response": {
        "type": "array",
        "count": { "min": 3, "max": 10 },
        "items": {
          "type": "object",
          "schema": {
            "id":    { "type": "string", "generate": "uuid" },
            "name":  { "type": "string", "generate": "person.fullName" },
            "email": { "type": "string", "generate": "internet.email" },
            "role":  { "type": "enum",   "options": ["admin", "viewer", "editor"] }
          }
        }
      }
    },
    {
      "method": "POST",
      "path": "/api/users",
      "statusCode": 201,
      "response": {
        "type": "object",
        "schema": {
          "id":     { "type": "string", "generate": "uuid" },
          "status": { "type": "string", "staticValue": "created", "randomize": false }
        }
      }
    }
  ],

  "sockets": [
    {
      "event": "live_update",
      "trigger": "interval",
      "interval": 3000,
      "namespace": "/",
      "payload": {
        "type": "object",
        "schema": {
          "timestamp": { "type": "number", "generate": "timestamp" },
          "value":     { "type": "number", "generate": "number.float", "min": 0, "max": 100, "args": { "fractionDigits": 2 } }
        }
      }
    }
  ]
}
```

See [§ Schema reference](#8-schema-reference) for all types, generators, and rules.

---

## 3. Generate schema with AI

Instead of writing the schema by hand, let the Cursor AI agent read your existing API code and generate it for you.

### One-time setup — copy the Cursor rule into your client project

```bash
# From the mock-api-server repo
cp .cursor/rules/generate-mock-schema.mdc /path/to/your-project/.cursor/rules/
```

This rule teaches the agent the exact schema format and all generator mappings.

### Generate from your existing API code

Open Cursor in **your client project**, open a new chat, and send:

```
@generate-mock-schema

Read the following files and generate a complete mock-schema.jsonc
at the root of this project:

@src/api/users.api.ts
@src/api/products.api.ts
@src/services/socket.config.ts
@src/types/

For each API endpoint create one entry in "endpoints".
For each Socket.IO namespace + event create one entry in "sockets".
Use TypeScript types to pick accurate generators and enums.
Add a // comment on each entry describing what it does.
```

Adjust the `@`-mentioned files to match your project structure. The more source files you include, the more complete the output.

### Add new endpoints later

You don't need to regenerate from scratch. Just ask:

```
@generate-mock-schema

Add a GET /api/products/:id endpoint to mock-schema.jsonc.
It returns a single product with id, name, price (float), and
an optional "discount" field (presence 0.3).
```

---

## 4. Validate the schema

Run this before starting the server to catch all mistakes up-front:

```bash
npm run validate -- --schema /path/to/mock-schema.jsonc
```

**Output on a bad schema:**

```
✗ Schema validation failed: mock-schema.jsonc
  3 error(s):

  ✗  endpoints[0].method
       "CONNECT" is not valid — must be one of: GET, POST, PUT, PATCH, DELETE

  ✗  endpoints[1].response.options
       required for enum type — must be a non-empty array of strings, e.g. "options": ["A", "B"]

  ✗  sockets[0].interval
       required when trigger is "interval" — milliseconds between emits (e.g. 3000)
```

**Output on a valid schema:**

```
✓ Schema is valid   (18 endpoints · 5 sockets)
```

See all rules and generators:

```bash
npm run validate -- --help
```

---

## 5. Start the server

```bash
# Development — watches schema file, hot-reloads on every save
npm run dev -- --schema /path/to/mock-schema.jsonc

# Production
npm start -- --schema /path/to/mock-schema.jsonc
```

**Configuration:**

| Option | Default | Description |
|---|---|---|
| `--schema <path>` | `./mock-schema.json` | Path to schema file |
| `PORT` env var | `3001` | Port to listen on |
| `SCHEMA_PATH` env var | `./mock-schema.json` | Alternative to `--schema` |

```bash
# All via env vars
PORT=4001 SCHEMA_PATH=./mock-schema.jsonc npm start
```

**Startup output:**

```
┌─────────────────────────────────────────┐
│         mock-api-server  v1.0           │
└─────────────────────────────────────────┘

Schema : /path/to/mock-schema.jsonc
Port   : 4001

  [REST] GET    /api/users
  [REST] POST   /api/users
  [sock] interval → "live_update" every 3000ms  (/)

✓ Server ready → http://localhost:4001
  Watching schema file for changes…
```

---

## 6. Connect your app

No client code changes are needed. The mock server uses the **same URL paths** as your real backend — just redirect your app's dev proxy to point at the mock server instead.

### Vite

```ts
// vite.config.ts
const useMock = process.env.VITE_USE_MOCK === 'true';
const mockUrl  = process.env.VITE_MOCK_URL  || 'http://localhost:4001';

export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target:       useMock ? mockUrl : 'http://real-backend:8000',
        changeOrigin: true,
      },
      '/socket.io': {
        target:       useMock ? mockUrl : 'http://real-backend:8090',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
```

```bash
# Terminal 1 — start mock server
PORT=4001 npm run dev -- --schema /path/to/mock-schema.jsonc

# Terminal 2 — start Vite app in mock mode
VITE_USE_MOCK=true npm run dev
```

Add `dev:mock` to your app's `package.json` for convenience:

```json
"scripts": {
  "dev":      "vite",
  "dev:mock": "VITE_USE_MOCK=true vite"
}
```

### Next.js

```js
// next.config.js
const useMock = process.env.USE_MOCK === 'true';
const target  = useMock ? 'http://localhost:4001' : 'http://real-backend:8000';

module.exports = {
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${target}/api/:path*` },
    ];
  },
};
```

```bash
USE_MOCK=true npm run dev
```

### Create React App

```json
// package.json — simple single-target proxy
{ "proxy": "http://localhost:4001" }
```

Or multi-target in `src/setupProxy.js`:

```js
const { createProxyMiddleware } = require('http-proxy-middleware');
const target = process.env.REACT_APP_MOCK === 'true'
  ? 'http://localhost:4001'
  : 'http://real-backend:8000';

module.exports = (app) => {
  app.use('/api',       createProxyMiddleware({ target, changeOrigin: true }));
  app.use('/socket.io', createProxyMiddleware({ target, changeOrigin: true, ws: true }));
};
```

### Direct (no proxy)

```bash
# .env.development
VITE_API_BASE_URL=http://localhost:4001
```

```ts
fetch(`${import.meta.env.VITE_API_BASE_URL}/api/users`)

// Socket.IO
import { io } from 'socket.io-client';
const socket = io('http://localhost:4001');
```

---

## 7. Hot reload

The server watches the schema file for changes. **Edit and save → routes and socket events update instantly**, with no restart and no dropped WebSocket connections.

```
[mock-api-server] Schema file changed — reloading…
[mock-api-server] ✓ Schema reloaded
```

If the saved file has errors, the server logs them and **keeps serving the previous valid schema** — the app stays functional while you fix the file.

---

## 8. Schema reference

### Top level

```jsonc
{
  "version":   "1.0",           // optional
  "title":     "My Mock API",   // optional
  "endpoints": [...],           // required — REST routes
  "sockets":   [...]            // optional — Socket.IO events
}
```

### Endpoint fields

| Field | Required | Description |
|---|---|---|
| `method` | ✓ | `GET` `POST` `PUT` `PATCH` `DELETE` |
| `path` | ✓ | Must start with `/`. Supports Express params: `/api/items/:id` |
| `response` | ✓ | A FieldSchema node |
| `statusCode` | — | Integer `100–599`. Default `200` |
| `delay` | — | Milliseconds to wait before responding. Default `0` |
| `description` | — | Human-readable label (ignored at runtime) |

### Socket event fields

| Field | Required | Description |
|---|---|---|
| `event` | ✓ | Socket.IO event name |
| `trigger` | ✓ | `"interval"` — emit on a timer · `"connect"` — emit once on client connect |
| `payload` | ✓ | A FieldSchema node |
| `interval` | ✓ if interval | Milliseconds between emits |
| `namespace` | — | Socket.IO namespace. Must start with `/`. Default `"/"` |

### FieldSchema — all types

| `type` | Required extras | Optional extras |
|---|---|---|
| `"string"` | — | `generate`, `args`, `staticValue`+`randomize:false`, `presence` |
| `"number"` | — | `generate`, `min`, `max`, `args`, `staticValue`+`randomize:false`, `presence` |
| `"boolean"` | — | `randomize:true` or `staticValue`+`randomize:false`, `presence` |
| `"enum"` | `options` (non-empty string array) | `staticValue`+`randomize:false`, `presence` |
| `"object"` | — | `schema` (map of name → FieldSchema), `presence` |
| `"array"` | `items` | `count` (int or `{ min, max }`), `presence` |
| `"null"` | — | — |

**Pinning a value** — both fields required together:

```jsonc
{ "type": "string", "staticValue": "ok", "randomize": false }
```

**Optional fields** — probability the field is non-null:

```jsonc
{ "type": "string", "generate": "lorem.sentence", "presence": 0.6 }
```

### Generators

| `generate` | Output |
|---|---|
| `timestamp` | Current Unix epoch (seconds) |
| `increment` | 1, 2, 3 … per item inside an array (resets per array) |
| `uuid` / `string.uuid` | UUID v4 |
| `number.int` | Integer — `min`/`max` at top level or in `args` |
| `number.float` | Float — `min`/`max` + `args.fractionDigits` |
| `string.alphanumeric` | Alphanumeric string — `args.length` (default 8) |
| `internet.username` | Fake username |
| `internet.email` | Fake email address |
| `internet.domainWord` | Single domain word |
| `lorem.sentence` | Random sentence |
| `lorem.word` | Single word |
| `person.fullName` | Full name |
| `person.firstName` / `person.lastName` | First or last name |
| `commerce.department` | Department name |
| `commerce.productName` | Product name |
| `helpers.arrayElement` | Random pick from `args.array` (required) |

---

## 9. Project structure

```
mock-api-server/
├── schema.example.jsonc          Fully annotated schema reference
├── src/
│   ├── index.ts                  Entry point — resolves config, starts server, watches file
│   ├── server.ts                 Express + Socket.IO, supports live schema hot-swap
│   ├── schema-loader.ts          JSON5 parser + validation gate
│   ├── schema-validator.ts       All validation rules, path-precise error messages
│   ├── data-generator.ts         Faker.js-backed value generation
│   ├── types.ts                  TypeScript types for the schema format
│   └── validate.ts               Standalone CLI validator (npm run validate)
└── .cursor/rules/
    ├── mock-schema.mdc           AI rule — helps when editing a schema file
    └── generate-mock-schema.mdc  AI rule — copy to client project to generate schemas
```
