export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, statusCode: number, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

// In-memory access token storage ONLY (Never persisted to localStorage or sessionStorage)
let inMemoryAccessToken: string | null = null;

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

let activeRefreshPromise: Promise<string | null> | null = null;

async function performTokenRefresh(): Promise<string | null> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });

      if (!response.ok) {
        setAccessToken(null);
        return null;
      }

      const data = await response.json();
      const newToken = (data.accessToken as string) ?? null;
      setAccessToken(newToken);
      return newToken;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

export interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined>;
}

export async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { params, headers: customHeaders, ...restOptions } = options;

  let url = endpoint.startsWith('http')
    ? endpoint
    : `/api${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  if (params) {
    const searchParams = new URLSearchParams();
    for (const [key, val] of Object.entries(params)) {
      if (val !== undefined) {
        searchParams.append(key, String(val));
      }
    }
    const queryString = searchParams.toString();
    if (queryString) {
      url += (url.includes('?') ? '&' : '?') + queryString;
    }
  }

  const token = getAccessToken();
  const headers = new Headers(customHeaders);

  if (!headers.has('Content-Type') && !(restOptions.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const config: RequestInit = {
    ...restOptions,
    headers,
    credentials: 'include', // Crucial for refresh cookies
  };

  let response: Response;
  try {
    response = await fetch(url, config);
  } catch (netErr) {
    throw new ApiError(
      netErr instanceof Error ? netErr.message : 'Network connection failure',
      0,
      'NETWORK_ERROR',
    );
  }

  // Handle 401 Unauthorized with automatic single-flight refresh
  if (response.status === 401 && !url.includes('/auth/login') && !url.includes('/auth/refresh')) {
    const refreshedToken = await performTokenRefresh();

    if (refreshedToken) {
      headers.set('Authorization', `Bearer ${refreshedToken}`);
      const retryResponse = await fetch(url, { ...config, headers });

      if (retryResponse.ok) {
        if (retryResponse.status === 204) {
          return {} as T;
        }
        return (await retryResponse.json()) as T;
      }
      response = retryResponse;
    }
  }

  if (!response.ok) {
    let errorCode = 'API_ERROR';
    let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
    let errorDetails: unknown = undefined;

    try {
      const errorJson = await response.json();
      if (errorJson && typeof errorJson === 'object') {
        if ('error' in errorJson && typeof errorJson.error === 'object') {
          errorCode = errorJson.error.code ?? errorCode;
          errorMessage = errorJson.error.message ?? errorMessage;
          errorDetails = errorJson.error.details;
        } else if ('message' in errorJson) {
          errorMessage = errorJson.message;
        }
      }
    } catch {
      // Non-JSON response body
    }

    throw new ApiError(errorMessage, response.status, errorCode, errorDetails);
  }

  if (response.status === 204) {
    return {} as T;
  }

  return (await response.json()) as T;
}

export const http = {
  get: <T>(url: string, options?: RequestOptions) => request<T>(url, { ...options, method: 'GET' }),
  post: <T>(url: string, body?: unknown, options?: RequestOptions) =>
    request<T>(url, {
      ...options,
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  put: <T>(url: string, body?: unknown, options?: RequestOptions) =>
    request<T>(url, {
      ...options,
      method: 'PUT',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  patch: <T>(url: string, body?: unknown, options?: RequestOptions) =>
    request<T>(url, {
      ...options,
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  delete: <T>(url: string, options?: RequestOptions) =>
    request<T>(url, { ...options, method: 'DELETE' }),
};
