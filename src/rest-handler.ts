import { Router, type Request, type Response } from "express";
import type { EndpointSchema, MockSchema } from "./types";
import { generateValue, generateObject, resetIncrementCounter } from "./data-generator";

// ---------------------------------------------------------------------------
// REST Handler — builds an Express Router from a MockSchema
// ---------------------------------------------------------------------------

/**
 * Creates a new Express Router and registers all active endpoints
 * defined in the provided schema.
 *
 * This is called fresh every time the schema is reloaded so the router can
 * be hot-swapped in the main server without restarting.
 */
export function buildRouter(schema: MockSchema): Router {
  const router = Router();

  const endpoints = (schema.endpoints ?? []).filter((ep) => !ep.disabled);

  for (const endpoint of endpoints) {
    const method = endpoint.method.toLowerCase() as "get" | "post" | "put" | "patch" | "delete";
    router[method](endpoint.path, makeHandler(endpoint));
  }

  console.log(`[rest-handler] Registered ${endpoints.length} route(s)`);

  return router;
}

// ---------------------------------------------------------------------------
// Per-endpoint handler factory
// ---------------------------------------------------------------------------

function makeHandler(endpoint: EndpointSchema) {
  return async (req: Request, res: Response): Promise<void> => {
    const delay = endpoint.delay ?? 0;
    if (delay > 0) {
      await sleep(delay);
    }

    resetIncrementCounter();

    let body: unknown;
    try {
      body = generateValue(endpoint.response);
    } catch (err) {
      console.error(`[rest-handler] Error generating response for ${endpoint.method} ${endpoint.path}:`, err);
      res.status(500).json({ error: "Mock server failed to generate response", detail: String(err) });
      return;
    }

    const statusCode = endpoint.statusCode ?? 200;

    // Apply custom headers
    if (endpoint.headers) {
      for (const [headerName, headerValue] of Object.entries(endpoint.headers)) {
        const resolved = resolveHeaderTemplate(headerValue, body as Record<string, unknown>);
        res.setHeader(headerName, resolved);
      }
    }

    // Log the request
    console.log(`[rest-handler] ${req.method} ${req.path} → ${statusCode}`);

    res.status(statusCode).json(body);
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resolves a header template string that may contain {{ dot.path }} references
 * into the generated response body.
 *
 * Example: "{{ total }}" → String value of body.total
 */
function resolveHeaderTemplate(template: string, body: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path: string) => {
    const value = resolvePath(body, path);
    return value !== undefined ? String(value) : "";
  });
}

function resolvePath(obj: Record<string, unknown>, dotPath: string): unknown {
  return dotPath.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object" && key in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

// ---------------------------------------------------------------------------
// Introspection endpoint — GET /__mock/routes
// ---------------------------------------------------------------------------

export function buildIntrospectionRouter(schema: MockSchema): Router {
  const router = Router();

  router.get("/__mock/routes", (_req: Request, res: Response) => {
    const routes = (schema.endpoints ?? []).map((ep) => ({
      method: ep.method,
      path: ep.path,
      description: ep.description ?? "",
      disabled: ep.disabled ?? false,
      delay: ep.delay ?? 0,
      statusCode: ep.statusCode ?? 200,
    }));

    res.json({
      title: schema.title ?? "WMS Mock Server",
      version: schema.version,
      totalEndpoints: routes.length,
      routes,
    });
  });

  router.get("/__mock/sockets", (_req: Request, res: Response) => {
    const events = (schema.sockets ?? []).map((ev) => ({
      event: ev.event,
      trigger: ev.trigger,
      interval: ev.interval,
      namespace: ev.namespace ?? "/",
      description: ev.description ?? "",
      disabled: ev.disabled ?? false,
    }));

    res.json({
      title: schema.title ?? "WMS Mock Server",
      version: schema.version,
      totalEvents: events.length,
      events,
    });
  });

  router.get("/__mock/generate/:index", (req: Request, res: Response) => {
    const index = parseInt(String(req.params.index), 10);
    const endpoints = schema.endpoints ?? [];
    if (isNaN(index) || index < 0 || index >= endpoints.length) {
      res.status(404).json({ error: `No endpoint at index ${index}` });
      return;
    }
    const ep = endpoints[index];
    resetIncrementCounter();
    const sample = generateValue(ep.response);
    res.json({ endpoint: `${ep.method} ${ep.path}`, sample });
  });

  // Preview generated data for an endpoint by path
  router.get("/__mock/preview", (req: Request, res: Response) => {
    const { method, path: epPath } = req.query as { method?: string; path?: string };
    const endpoints = schema.endpoints ?? [];
    const ep = endpoints.find(
      (e) =>
        (!method || e.method === method.toUpperCase()) &&
        (!epPath || e.path === epPath)
    );
    if (!ep) {
      res.status(404).json({ error: "Endpoint not found" });
      return;
    }
    resetIncrementCounter();
    const sample = generateValue(ep.response);
    res.json({ endpoint: `${ep.method} ${ep.path}`, sample });
  });

  return router;
}

// ---------------------------------------------------------------------------
// Schema-driven object builder — exported for use in socket handler
// ---------------------------------------------------------------------------

export { generateObject };
