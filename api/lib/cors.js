/**
 * CORS & Response utilities for Cloudflare Worker API Gateway.
 * Enforces Access-Control-Max-Age: 86400 and explicit Origin reflection
 * (no wildcard '*' on authenticated endpoints).
 */

export function resolveAllowedOrigin(request, env) {
  const reqOrigin = request.headers.get('Origin') || '';
  const configuredRaw = String(env?.ALLOWED_ORIGINS || '').trim();

  if (configuredRaw) {
    const allowedList = configuredRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (reqOrigin && allowedList.includes(reqOrigin)) {
      return reqOrigin;
    }
    return allowedList[0] || '';
  }

  // Fallback: reflect request Origin if valid http(s) origin, else same-origin request URL
  if (reqOrigin && /^https?:\/\/[^/\s]+$/i.test(reqOrigin)) {
    return reqOrigin;
  }
  try {
    return new URL(request.url).origin;
  } catch {
    return '';
  }
}

export function buildCorsHeaders(request, env, extraHeaders = {}) {
  const allowedOrigin = resolveAllowedOrigin(request, env);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Idempotency-Key, X-Requested-With',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    ...extraHeaders,
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return headers;
}

export function handleCorsPreflight(request, env) {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request, env),
  });
}

export function jsonResponse(request, env, payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildCorsHeaders(request, env, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    }),
  });
}

export function errorResponse(request, env, message, status = 400, extra = {}) {
  return jsonResponse(
    request,
    env,
    {
      success: false,
      error: message,
      message,
      ...extra,
    },
    status
  );
}
