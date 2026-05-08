<<<<<<< HEAD
import express, { type Express } from "express";
import { createServer } from "http";
import cors from "cors";
import type { Server as HttpServer } from "http";
import type { Router } from "express";
import { SchemaLoader } from "./schema-loader";
import { buildRouter, buildIntrospectionRouter } from "./rest-handler";
import { SocketHandler } from "./socket-handler";

// ---------------------------------------------------------------------------
// MockServer — orchestrates Express + Socket.IO with hot-swappable routes
// ---------------------------------------------------------------------------

export class MockServer {
  private app: Express;
  private httpServer: HttpServer;
  private schemaLoader: SchemaLoader;
  private socketHandler: SocketHandler | null = null;

  /** Mutable reference — swapped out on every schema reload */
  private activeRouter: Router;
  private introspectionRouter: Router;

  constructor(schemaPath: string) {
    this.app = express();
    this.httpServer = createServer(this.app);
    this.schemaLoader = new SchemaLoader(schemaPath);

    // Placeholder routers — replaced after schema loads
    this.activeRouter = express.Router();
    this.introspectionRouter = express.Router();

    this.setupMiddleware();
    this.mountRouters();
  }

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------

  private setupMiddleware(): void {
    this.app.use(cors({ origin: "*" }));
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));

    // Request logger
    this.app.use((req, _res, next) => {
      if (!req.path.startsWith("/__mock")) {
        console.log(`[server] ${req.method} ${req.path}`);
      }
      next();
    });
  }

  /**
   * Mount the router references.
   * The actual router instances are replaced later via reload;
   * Express forwards to whatever `this.activeRouter` currently holds.
   */
  private mountRouters(): void {
    // Introspection routes (always first so they can't be shadowed)
    this.app.use((req, res, next) => this.introspectionRouter(req, res, next));

    // Dynamic API routes (hot-swapped on reload)
    this.app.use((req, res, next) => this.activeRouter(req, res, next));

    // 404 fallback
    this.app.use((_req, res) => {
      res.status(404).json({ error: "Not found — check /__mock/routes for available endpoints" });
    });
  }

  // ---------------------------------------------------------------------------
  // Schema management
  // ---------------------------------------------------------------------------

  private applySchema(): void {
    const { schema } = this.schemaLoader.getCurrent();
    this.activeRouter = buildRouter(schema);
    this.introspectionRouter = buildIntrospectionRouter(schema);

    if (this.socketHandler) {
      this.socketHandler.reload(schema);
    }
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /** Start the server on the given port */
  start(port: number): void {
    // Load schema
    this.schemaLoader.load();
    this.applySchema();

    // Attach Socket.IO
    const { schema } = this.schemaLoader.getCurrent();
    this.socketHandler = new SocketHandler(this.httpServer, schema);

    // Watch schema for hot-reload
    this.schemaLoader.onChange(() => {
      console.log("[server] Schema reloaded — rebuilding routes...");
      this.applySchema();
    });
    this.schemaLoader.watch();

    // Start listening
    this.httpServer.listen(port, () => {
      const { schema: s } = this.schemaLoader.getCurrent();
      console.log(`\n========================================`);
      console.log(`  WMS Mock Server running on port ${port}`);
      console.log(`  Title   : ${s.title ?? "(untitled)"}`);
      console.log(`  Version : ${s.version}`);
      console.log(`  Routes  : http://localhost:${port}/__mock/routes`);
      console.log(`  Sockets : http://localhost:${port}/__mock/sockets`);
      console.log(`========================================\n`);
    });
  }

  /** Gracefully stop the server */
  stop(): Promise<void> {
    this.schemaLoader.unwatch();
    this.socketHandler?.close();
    return new Promise((resolve, reject) => {
      this.httpServer.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}
=======
import express, { Request, Response } from 'express';
import http from 'http';
import cors from 'cors';
import { Server as SocketIOServer, Socket } from 'socket.io';
import type { MockSchema, EndpointSchema, SocketEventSchema } from './types';
import { generateValue } from './data-generator';

const SUPPORTED_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
type SupportedMethod = (typeof SUPPORTED_METHODS)[number];

// ─── Hot-reload state ────────────────────────────────────────────────────────

interface SocketState {
  intervals: NodeJS.Timeout[];
  /** Map of namespace → remove-listener thunk */
  connectionCleanups: Map<string, () => void>;
}

// ─── Server factory ───────────────────────────────────────────────────────────

export interface MockServer {
  httpServer: http.Server;
  /** Call this whenever the schema file changes to apply it without restart. */
  reloadSchema: (schema: MockSchema) => void;
}

export function createServer(initialSchema: MockSchema): MockServer {
  const app = express();
  app.use(cors({ origin: '*' }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  // ── Dynamic router ──────────────────────────────────────────────────────────
  // The app delegates to a swappable router. Replacing this reference is all
  // that's needed to hot-swap REST routes without restarting the HTTP server.
  let activeRouter = buildRouter(initialSchema.endpoints);
  app.use((req, res, next) => activeRouter(req, res, next));

  // ── Socket state (intervals + connection listeners) ─────────────────────────
  const socketState: SocketState = {
    intervals: [],
    connectionCleanups: new Map(),
  };
  applySocketSchema(io, initialSchema.sockets, socketState);

  // ── Reload handler ──────────────────────────────────────────────────────────
  const reloadSchema = (schema: MockSchema): void => {
    // Swap router
    activeRouter = buildRouter(schema.endpoints);

    // Tear down old socket state, apply new
    teardownSockets(socketState);
    applySocketSchema(io, schema.sockets, socketState);

    console.log(`\n[mock-api-server] ✓ Schema reloaded`);
    printSummary(schema);
  };

  return { httpServer, reloadSchema };
}

// ─── Router builder ───────────────────────────────────────────────────────────

function buildRouter(endpoints: EndpointSchema[]): express.Router {
  const router = express.Router();

  for (const endpoint of endpoints) {
    const method = endpoint.method.toLowerCase() as SupportedMethod;

    if (!SUPPORTED_METHODS.includes(method)) {
      console.warn(
        `[mock-api-server] Unsupported method "${endpoint.method}" on ${endpoint.path} — skipped`,
      );
      continue;
    }

    router[method](endpoint.path, async (_req: Request, res: Response) => {
      if ((endpoint.delay ?? 0) > 0) {
        await sleep(endpoint.delay!);
      }
      res.status(endpoint.statusCode ?? 200).json(generateValue(endpoint.response));
    });
  }

  return router;
}

// ─── Socket.IO helpers ────────────────────────────────────────────────────────

function applySocketSchema(
  io: SocketIOServer,
  events: SocketEventSchema[],
  state: SocketState,
): void {
  // Group connect-triggered events by namespace
  const connectEventsByNs = new Map<string, SocketEventSchema[]>();
  for (const event of events) {
    if (event.trigger !== 'connect') continue;
    const ns = event.namespace ?? '/';
    if (!connectEventsByNs.has(ns)) connectEventsByNs.set(ns, []);
    connectEventsByNs.get(ns)!.push(event);
  }

  // Register one connection listener per namespace (stored so we can remove it)
  for (const [ns, nsEvents] of connectEventsByNs) {
    const handler = (socket: Socket) => {
      for (const event of nsEvents) {
        socket.emit(event.event, generateValue(event.payload));
      }
    };
    io.of(ns).on('connection', handler);
    state.connectionCleanups.set(ns, () => io.of(ns).off('connection', handler));
  }

  // Interval-triggered events
  for (const event of events) {
    if (event.trigger !== 'interval') continue;
    const ns = event.namespace ?? '/';
    const ms = event.interval ?? 3000;
    const id = setInterval(() => {
      io.of(ns).emit(event.event, generateValue(event.payload));
    }, ms);
    state.intervals.push(id);
  }
}

function teardownSockets(state: SocketState): void {
  for (const id of state.intervals) clearInterval(id);
  state.intervals.length = 0;
  for (const cleanup of state.connectionCleanups.values()) cleanup();
  state.connectionCleanups.clear();
}

// ─── Startup / reload summary ─────────────────────────────────────────────────

export function printSummary(schema: MockSchema): void {
  for (const ep of schema.endpoints) {
    console.log(`  [REST] ${ep.method.padEnd(6)} ${ep.path}`);
  }
  for (const ev of schema.sockets) {
    const ns = ev.namespace ?? '/';
    if (ev.trigger === 'interval') {
      console.log(`  [sock] interval  → "${ev.event}" every ${ev.interval ?? 3000}ms  (${ns})`);
    } else {
      console.log(`  [sock] connect   → "${ev.event}"  (${ns})`);
    }
  }
}

// ─── Util ─────────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
>>>>>>> 820daac (Initialize mock API server with essential files, including package.json, README, and schema example. Add .gitignore, TypeScript configuration, and data generation logic. Implement server setup and schema loading functionality.)
