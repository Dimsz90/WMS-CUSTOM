import type { ApiResponse, PaginationMeta } from '@wms/shared';

const DEFAULT_API_URL =
  process.env.NODE_ENV === 'production' ? '/api' : 'http://localhost:4000/api';
export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');
const TOKEN_STORAGE_KEY = 'wms_mti_token';

export class ApiError extends Error {
  status: number;
  errors?: ApiResponse['errors'];

  constructor(message: string, status: number, errors?: ApiResponse['errors']) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  const fromStorage = window.localStorage.getItem(TOKEN_STORAGE_KEY);
  if (fromStorage) return fromStorage;

  const match = document.cookie.match(new RegExp(`(?:^|; )${TOKEN_STORAGE_KEY}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function setAuthToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${TOKEN_STORAGE_KEY}=${encodeURIComponent(token)}; path=/; max-age=${60 * 60 * 24 * 7}; SameSite=Lax${secureFlag}`;
}

export function clearAuthToken(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${TOKEN_STORAGE_KEY}=; path=/; max-age=0; SameSite=Lax${secureFlag}`;
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  params?: Record<string, string | number | boolean | undefined | null>;
  skipAuthRedirect?: boolean;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: PaginationMeta;
}

function buildUrl(path: string, params?: RequestOptions['params']): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const raw = `${API_BASE_URL}${cleanPath}`;
  const isAbsolute = /^https?:\/\//i.test(raw);
  const base =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4000';
  const url = isAbsolute ? new URL(raw) : new URL(raw, base);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    });
  }
  return isAbsolute ? url.toString() : `${url.pathname}${url.search}`;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
  const { body, params, headers, skipAuthRedirect = false, ...rest } = options;
  const token = getAuthToken();

  const requestHeaders = new Headers(headers);
  if (token) {
    requestHeaders.set('Authorization', `Bearer ${token}`);
  }

  let serializedBody: BodyInit | undefined;
  if (body !== undefined) {
    if (body instanceof FormData) {
      serializedBody = body;
    } else {
      requestHeaders.set('Content-Type', 'application/json');
      serializedBody = JSON.stringify(body);
    }
  }

  const response = await fetch(buildUrl(path, params), {
    ...rest,
    headers: requestHeaders,
    body: serializedBody,
  });

  if (response.status === 401 && !skipAuthRedirect) {
    clearAuthToken();
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.location.href = '/login';
    }
  }

  let payload: ApiResponse<T>;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    if (!response.ok) {
      throw new ApiError(`Terjadi kesalahan server (${response.status}).`, response.status);
    }
    throw new ApiError('Format respons server tidak valid.', response.status);
  }

  if (!response.ok || !payload.success) {
    throw new ApiError(
      payload.message || `Permintaan gagal dengan status ${response.status}.`,
      response.status,
      payload.errors,
    );
  }

  return payload;
}

export const apiClient = {
  async get<T>(path: string, params?: RequestOptions['params']): Promise<T> {
    const res = await apiRequest<T>(path, { method: 'GET', params });
    return res.data as T;
  },

  async getPaginated<T>(path: string, params?: RequestOptions['params']): Promise<PaginatedResult<T>> {
    const res = await apiRequest<T[]>(path, { method: 'GET', params });
    return {
      data: res.data ?? [],
      meta: res.meta ?? { page: 1, limit: 20, total: 0, totalPages: 0 },
    };
  },

  async post<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T> {
    const res = await apiRequest<T>(path, { ...options, method: 'POST', body });
    return res.data as T;
  },

  async put<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T> {
    const res = await apiRequest<T>(path, { ...options, method: 'PUT', body });
    return res.data as T;
  },

  async patch<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T> {
    const res = await apiRequest<T>(path, { ...options, method: 'PATCH', body });
    return res.data as T;
  },

  async delete<T = void>(path: string, options?: Omit<RequestOptions, 'method'>): Promise<T> {
    const res = await apiRequest<T>(path, { ...options, method: 'DELETE' });
    return res.data as T;
  },
};
