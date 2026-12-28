export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  retryAfter?: number;
  field?: string;
  errors?: Record<string, string>;
  issue?: unknown;
  changedSince?: string[];
  from?: string;
  to?: string;
  allowed?: number[];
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
let refreshInFlight: Promise<boolean> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

declare global {
  interface Window {
    __stacklistToken?: () => string | null;
  }
}

if (typeof window !== 'undefined') {
  window.__stacklistToken = getAccessToken;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await send(path, init);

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


export function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await send('/auth/refresh', { method: 'POST', body: '{}' });
      if (!response.ok) return false;
      const body = (await response.json()) as { accessToken: string };
      setAccessToken(body.accessToken);
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => {
        refreshInFlight = null;
      }, 0);
    }
  })();

  return refreshInFlight;
}

function refreshOnce(): Promise<string | null> {
  const token = getAccessToken();
  if (token) return Promise.resolve(token);

  return refreshSession().then((ok) => (ok ? getAccessToken() : null));
}
