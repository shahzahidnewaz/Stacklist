/** Shape of the RFC 9457 error body every API error returns. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  retryAfter?: number;
}

export class ApiError extends Error {
  constructor(
    readonly problem: ProblemDetails,
    readonly status: number,
  ) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

/**
 * Single place where requests are made, so the bearer token and the single-flight
 * refresh are handled identically everywhere.
 */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await send(path, init);

  // NFR-SEC-02: on a 401, try exactly one refresh, then replay the request.
  if (response.status === 401 && !path.startsWith('/auth/')) {
    const refreshed = await refreshOnce();
    if (refreshed) {
      const retried = await send(path, init);
      return parse<T>(retried);
    }
  }

  return parse<T>(response);
}

function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  return fetch(`/api/v1${path}`, {
    ...init,
    headers,
    // The refresh token lives in an HttpOnly cookie.
    credentials: 'include',
  });
}

async function parse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;

  const isJson = response.headers.get('content-type')?.includes('json');
  const payload = isJson ? await response.json() : undefined;

  if (!response.ok) {
    const problem: ProblemDetails =
      payload && typeof payload === 'object' && 'code' in payload
        ? (payload as ProblemDetails)
        : {
            type: 'about:blank',
            title: 'Request failed',
            status: response.status,
            code: 'UNKNOWN',
            detail: response.statusText,
          };
    throw new ApiError(problem, response.status);
  }

  return payload as T;
}

/** Refreshes at most once at a time, even if several requests fail together. */
function refreshOnce(): Promise<string | null> {
  refreshInFlight ??= (async () => {
    try {
      const response = await send('/auth/refresh', { method: 'POST', body: '{}' });
      if (!response.ok) return null;
      const body = (await response.json()) as { accessToken: string };
      setAccessToken(body.accessToken);
      return body.accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}
