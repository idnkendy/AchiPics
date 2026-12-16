/**
 * Local Node/Express adapter for the Cloudflare Worker in /api/index.js.
 * Provides an in-memory TTL-aware KVNamespace shim (`FLOW_KV`) and translates
 * Express req/res into Web Standard Request/Response so the exact same
 * Cloudflare Worker runs seamlessly inside AI Studio & local dev on port 3000.
 */

import type { Express, Request as ExpressRequest, Response as ExpressResponse } from 'express';

interface KvEntry {
  value: string;
  expiresAt: number | null;
}

class MemoryKvNamespace {
  private store = new Map<string, KvEntry>();

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async put(
    key: string,
    value: string,
    options?: { expirationTtl?: number; expiration?: number }
  ): Promise<void> {
    let expiresAt: number | null = null;
    if (options?.expirationTtl) {
      expiresAt = Date.now() + options.expirationTtl * 1000;
    } else if (options?.expiration) {
      expiresAt = options.expiration * 1000;
    }
    this.store.set(key, { value: String(value), expiresAt });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

const sharedMemoryKv = new MemoryKvNamespace();

const WORKER_ACTIONS = new Set([
  'flow_media_create',
  'flow_check',
  'flow_upscale',
  'deduct_credits',
  'refund_credits',
  'persist_asset',
]);

function buildWorkerEnv() {
  return {
    FLOW_KV: sharedMemoryKv,
    SUPABASE_URL: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    PLENXAPI_API_KEY: process.env.PLENXAPI_API_KEY || '',
    NANOPICS_V3_AUTH: process.env.NANOPICS_V3_AUTH || '',
    HHTECH_API_KEY: process.env.HHTECH_API_KEY || '',
    OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
    TRAMSANGTAO_API_KEY: process.env.TRAMSANGTAO_API_KEY || '',
    PLENXAI_API_KEY: process.env.PLENXAI_API_KEY || '',
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || '',
    PROXY_ALLOWED_HOSTS: process.env.PROXY_ALLOWED_HOSTS || '',
    SEPAY_API_KEY: process.env.SEPAY_API_KEY || '',
  };
}

async function forwardToWorker(
  workerModule: { fetch: (req: globalThis.Request, env: any, ctx: any) => Promise<globalThis.Response> },
  req: ExpressRequest,
  res: ExpressResponse
) {
  const protocol = req.protocol || 'http';
  const host = req.get('host') || 'localhost:3000';
  const fullUrl = `${protocol}://${host}${req.originalUrl}`;

  const headers = new Headers();
  Object.entries(req.headers).forEach(([k, v]) => {
    if (v === undefined) return;
    if (Array.isArray(v)) {
      headers.set(k, v.join(', '));
    } else {
      headers.set(k, String(v));
    }
  });

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  const body =
    hasBody && req.body !== undefined
      ? typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body)
      : undefined;

  const webReq = new globalThis.Request(fullUrl, {
    method,
    headers,
    body,
  });

  const pendingTasks: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (promise: Promise<unknown>) => {
      pendingTasks.push(Promise.resolve(promise).catch(() => {}));
    },
    passThroughOnException: () => {},
  };

  try {
    const workerRes = await workerModule.fetch(webReq, buildWorkerEnv(), ctx);
    res.status(workerRes.status);
    workerRes.headers.forEach((value, key) => {
      // Avoid double-setting transfer-encoding in Express
      if (key.toLowerCase() === 'transfer-encoding') return;
      res.setHeader(key, value);
    });
    const arrayBuf = await workerRes.arrayBuffer();
    res.send(Buffer.from(arrayBuf));
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Worker bridge internal error',
    });
  }
}

export function mountCloudflareWorkerBridge(
  app: Express,
  workerModule: {
    fetch: (req: globalThis.Request, env: any, ctx: any) => Promise<globalThis.Response>;
    scheduled?: (event: any, env: any, ctx: any) => Promise<void>;
  }
) {
  const workerPaths = ['/flow-create', '/flow-check', '/flow-upscale', '/proxy-download', '/sepay-webhook'];

  for (const routePath of workerPaths) {
    app.all(routePath, (req, res) => {
      void forwardToWorker(workerModule, req, res);
    });
  }

  // POST /api & OPTIONS /api for Worker actions (deduct_credits, refund_credits, persist_asset, flow_*)
  app.options('/api', (req, res) => {
    void forwardToWorker(workerModule, req, res);
  });

  app.post('/api', (req, res, next) => {
    const action = req.body?.action;
    if (typeof action === 'string' && WORKER_ACTIONS.has(action)) {
      void forwardToWorker(workerModule, req, res);
      return;
    }
    next();
  });
}
