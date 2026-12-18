import { supabase } from "./supabase";

export const WEB_BASE_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? "https://www.shapebazaar.com").replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  /** Sunucunun JSON yanıtı (ör. 409'da `code` ve `blockers`) */
  data: any;
  constructor(message: string, status: number, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/**
 * Kimlik doğrulamalı istek (Authorization: Bearer <access_token>). 401 gelirse oturumu yenileyip bir kez
 * daha dener. Hata durumunda `ApiError` fırlatır.
 */
async function authedFetch<T>(path: string, init: { method: string; body?: BodyInit; json?: boolean; signal?: AbortSignal }): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new ApiError("NO_SESSION", 401);

  const send = (accessToken: string) =>
    fetch(`${WEB_BASE_URL}${path}`, {
      method: init.method,
      signal: init.signal,
      // multipart'ta Content-Type verilmez: sınır (boundary) değerini fetch kendisi ekler
      headers: { ...(init.json ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${accessToken}` },
      body: init.body,
    });

  let res = await send(session.access_token);
  if (res.status === 401) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    if (refreshed.session) res = await send(refreshed.session.access_token);
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json?.error ?? json?.code ?? `HTTP_${res.status}`, res.status, json);
  return json as T;
}

/** Web API'sine kimlik doğrulamalı JSON POST. */
export function apiPost<T = unknown>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return authedFetch<T>(path, { method: "POST", body: JSON.stringify(body), json: true, signal });
}

/** Web API'sine kimlik doğrulamalı GET. */
export function apiGet<T = unknown>(path: string, signal?: AbortSignal): Promise<T> {
  return authedFetch<T>(path, { method: "GET", signal });
}

/** Web API'sine kimlik doğrulamalı multipart POST (fotoğraf yükleme). */
export function apiPostForm<T = unknown>(path: string, form: FormData, signal?: AbortSignal): Promise<T> {
  return authedFetch<T>(path, { method: "POST", body: form, signal });
}
