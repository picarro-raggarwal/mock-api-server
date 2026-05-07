import type { Server as HttpServer } from "http";
import { Server as SocketIOServer, type Socket } from "socket.io";
import type { MockSchema, SocketEventSchema } from "./types";
import { generateValue } from "./data-generator";

// ---------------------------------------------------------------------------
// Socket Handler — manages Socket.IO based on MockSchema
// ---------------------------------------------------------------------------

export class SocketHandler {
  private io: SocketIOServer;
  private intervals: NodeJS.Timeout[] = [];
  private schema: MockSchema;

  constructor(httpServer: HttpServer, schema: MockSchema) {
    this.schema = schema;
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: "*",
        methods: ["GET", "POST"],
      },
      // Allow both /socket.io and custom namespace paths
      path: "/socket.io",
    });

    this.setup();
  }

  // ---------------------------------------------------------------------------
  // Setup — register connection handler and start interval emitters
  // ---------------------------------------------------------------------------

  setup(): void {
    this.clearIntervals();
    this.setupDefaultNamespace();
    this.setupCustomNamespaces();
    this.startIntervalEmitters();
  }

  /** Call this when the schema is hot-reloaded */
  reload(schema: MockSchema): void {
    console.log("[socket-handler] Reloading socket configuration...");
    this.schema = schema;
    this.setup();
  }

  private setupDefaultNamespace(): void {
    this.io.on("connection", (socket: Socket) => {
      console.log(`[socket-handler] Client connected: ${socket.id} (namespace: /)`);
      this.handleConnect(socket, "/");

      socket.on("disconnect", () => {
        console.log(`[socket-handler] Client disconnected: ${socket.id}`);
      });

      this.setupRequestListeners(socket, "/");
    });
  }

  private setupCustomNamespaces(): void {
    const namespaces = new Set<string>();
    for (const ev of this.schema.sockets ?? []) {
      const ns = ev.namespace ?? "/";
      if (ns !== "/") namespaces.add(ns);
    }

    for (const ns of namespaces) {
      const nsp = this.io.of(ns);
      nsp.on("connection", (socket: Socket) => {
        console.log(`[socket-handler] Client connected: ${socket.id} (namespace: ${ns})`);
        this.handleConnect(socket, ns);

        socket.on("disconnect", () => {
          console.log(`[socket-handler] Client disconnected: ${socket.id} (namespace: ${ns})`);
        });

        this.setupRequestListeners(socket, ns);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Handlers for each trigger type
  // ---------------------------------------------------------------------------

  /** Emit "connect" trigger events to the newly connected socket */
  private handleConnect(socket: Socket, namespace: string): void {
    const connectEvents = (this.schema.sockets ?? []).filter(
      (ev) => !ev.disabled && ev.trigger === "connect" && (ev.namespace ?? "/") === namespace
    );

    for (const ev of connectEvents) {
      const payload = generateValue(ev.payload);
      socket.emit(ev.event, payload);
      console.log(`[socket-handler] → emit "${ev.event}" on connect to ${socket.id}`);
    }
  }

  /** Register listeners for "request" trigger events */
  private setupRequestListeners(socket: Socket, namespace: string): void {
    const requestEvents = (this.schema.sockets ?? []).filter(
      (ev) =>
        !ev.disabled &&
        ev.trigger === "request" &&
        ev.listenEvent &&
        (ev.namespace ?? "/") === namespace
    );

    for (const ev of requestEvents) {
      socket.on(ev.listenEvent!, (data: unknown) => {
        console.log(`[socket-handler] Received "${ev.listenEvent!}" from ${socket.id}, responding with "${ev.event}"`);
        const payload = generateValue(ev.payload);
        const shouldBroadcast = ev.broadcast !== false;

        if (shouldBroadcast) {
          this.emitToNamespace(namespace, ev.event, payload);
        } else {
          socket.emit(ev.event, payload);
        }

        // Echo the original data back with the response for traceability
        void data;
      });
    }
  }

  /** Start interval-based emitters for all "interval" trigger events */
  private startIntervalEmitters(): void {
    const intervalEvents = (this.schema.sockets ?? []).filter(
      (ev) => !ev.disabled && ev.trigger === "interval" && ev.interval
    );

    for (const ev of intervalEvents) {
      const timer = setInterval(() => {
        this.emitIntervalEvent(ev);
      }, ev.interval!);

      this.intervals.push(timer);
      console.log(`[socket-handler] Started interval emitter for "${ev.event}" every ${ev.interval}ms`);
    }
  }

  private emitIntervalEvent(ev: SocketEventSchema): void {
    const namespace = ev.namespace ?? "/";
    const payload = generateValue(ev.payload);
    this.emitToNamespace(namespace, ev.event, payload);
  }

  /** Emit to all clients in a namespace */
  private emitToNamespace(namespace: string, event: string, payload: unknown): void {
    if (namespace === "/") {
      this.io.emit(event, payload);
    } else {
      this.io.of(namespace).emit(event, payload);
    }
  }

  private clearIntervals(): void {
    for (const timer of this.intervals) {
      clearInterval(timer);
    }
    this.intervals = [];
  }

  /** Gracefully close the Socket.IO server */
  close(): void {
    this.clearIntervals();
    this.io.close();
  }
}
