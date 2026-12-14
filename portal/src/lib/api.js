export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, options = {}) {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'same-origin',
  });
  if (response.status === 204) return null;
  const text = await response.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }
  if (!response.ok) {
    const fallback = response.status === 404 ? '门禁还没有这个接口' : '请求没有完成';
    throw new ApiError(data.error || fallback, response.status);
  }
  return data;
}

export function safeNext(value) {
  if (typeof value !== 'string') return '/';
  const next = value.trim();
  if (
    !next.startsWith('/') ||
    next.startsWith('//') ||
    next.includes('\\') ||
    next.includes('\n') ||
    next.includes('\r')
  ) {
    return '/';
  }
  if (next === '/login') return '/';
  return next;
}
