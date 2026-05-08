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
