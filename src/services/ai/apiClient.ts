/**
 * Resilient API Client (`fetchJson`):
 * - Automatically injects Bearer JWT from `authCache`
 * - Retries once on 401 after 1500ms delay with a freshly refreshed token
 * - Supports SSE (`text/event-stream`) streams by ignoring `: ping` comments
 *   and `{ type: 'ping' }` heartbeats (anti-Cloudflare 524 timeout).
 */

import { forceRefreshAccessToken, getAccessToken } from './authCache';

const DEFAULT_GATEWAY_URL = 'https://icy-paper-e9f5.idnkendy.workers.dev';
const GATEWAY_BASE = (import.meta.env.VITE_API_GATEWAY_URL || DEFAULT_GATEWAY_URL).replace(/\/+$/, '');

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  payload?: any;

  constructor(message: string, status: number, code?: string, payload?: any) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function parseSseStream<T>(response: Response): Promise<T> {
  const text = await response.text();
  const lines = text.split(/\r?\n/);
  let lastPayload: any = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(':')) {
      // Ignore SSE comments such as ": ping"
      continue;
    }

    if (line.startsWith('data:')) {
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (parsed?.type === 'ping') {
          continue;
        }
        lastPayload = parsed;
      } catch {
        // Ignore non-JSON heartbeat fragments
      }
    }
  }

  if (lastPayload === null) {
    throw new ApiRequestError('Luồng SSE không trả về dữ liệu hợp lệ.', response.status);
  }
  return lastPayload as T;
}

export interface FetchJsonOptions extends Omit<RequestInit, 'body'> {
  body?: any;
  timeoutMs?: number;
  skipAuth?: boolean;
}

export async function fetchJson<T = any>(
  endpoint: string,
  options: FetchJsonOptions = {}
): Promise<T> {
  const { body, timeoutMs = 120_000, skipAuth = false, headers: customHeaders, ...rest } = options;
  const url = /^https?:\/\//i.test(endpoint) ? endpoint : `${GATEWAY_BASE}${endpoint}`;

  const executeOnce = async (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = {
      Accept: 'application/json, text/event-stream',
      ...(body !== undefined && !(body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(customHeaders as Record<string, string>),
    };

    if (token && !skipAuth) {
      headers.Authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(url, {
        ...rest,
        headers,
        body:
          body === undefined
            ? undefined
            : body instanceof FormData || typeof body === 'string'
              ? body
              : JSON.stringify(body),
        signal: rest.signal || controller.signal,
      });
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  let token = skipAuth ? null : await getAccessToken();
  let response = await executeOnce(token);

  // Automatic 401 token refresh retry (wait 1500ms, refresh token, retry once)
  if (response.status === 401 && !skipAuth) {
    await delay(1500);
    token = await forceRefreshAccessToken();
    if (token) {
      response = await executeOnce(token);
    }
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  let data: any;
  if (contentType.includes('text/event-stream')) {
    data = await parseSseStream<T>(response);
  } else {
    const rawText = await response.text();
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { message: rawText || `HTTP ${response.status}` };
    }
  }

  if (!response.ok) {
    throw new ApiRequestError(
      data?.error || data?.message || `Lỗi máy chủ (${response.status})`,
      response.status,
      data?.code,
      data
    );
  }

  return data as T;
}
