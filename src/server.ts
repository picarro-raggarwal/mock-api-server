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
