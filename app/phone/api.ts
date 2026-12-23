import type { PhoneClip, PhoneJob } from '../shared/types';

export interface Me {
  language: 'tr' | 'en';
  device: string;
  collections: string[];
  hosts: string[];
}

export interface Page {
  total: number;
  items: PhoneClip[];
  next: number | null;
}

/** The computer cannot be reached: asleep, app closed, or another network. */
export class Unreachable extends Error {}
/** This phone is not connected (any more). */
export class NotPaired extends Error {}

async function ask<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  let res: Response;
  try {
    res = await fetch(path, { signal: AbortSignal.timeout(12_000), ...init });
  } catch {
    throw new Unreachable();
  }
  if (res.status === 401) throw new NotPaired();
  return { status: res.status, body: (await res.json().catch(() => ({}))) as T };
}

const post = <T>(path: string, body: unknown, headers: Record<string, string> = {}) =>
  ask<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

export const pair = (code: string, name: string) =>
  post<{ ok: boolean; token?: string; hosts?: string[]; reason?: 'wrong_code' | 'expired' | 'slow_down' }>('/api/pair', { code, name }).then((r) => r.body);

/** The phone apps keep the token; the page itself lives on the cookie it is exchanged for. */
export const resume = (token: string) => post<{ ok: boolean }>('/api/session', {}, { Authorization: `Bearer ${token}` }).then((r) => r.body.ok);

export const me = () => ask<Me>('/api/me').then((r) => r.body);

export function library(query: { q?: string; collection?: string; favorites?: boolean; from?: number }): Promise<Page> {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.collection) params.set('collection', query.collection);
  if (query.favorites) params.set('favorites', '1');
  if (query.from) params.set('from', String(query.from));
  return ask<Page>(`/api/library?${params}`).then((r) => r.body);
}

export const jobs = () => ask<{ jobs: PhoneJob[] }>('/api/jobs').then((r) => r.body.jobs ?? []);
export const send = (url: string, collection?: string) => post<{ ok: boolean; error?: string; job?: PhoneJob }>('/api/send', { url, collection }).then((r) => r.body);
export const favorite = (id: string, on: boolean) => post<{ ok: boolean }>('/api/favorite', { id, favorite: on }).then((r) => r.body.ok);
/** The phone apps close this page as soon as it says it has left, so the computer is told first; a computer that is away is not waited for. */
export const leave = () =>
  ask('/api/leave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(2500) }).then(
    () => {},
    () => {}
  );

export const thumbUrl = (id: string) => `/api/thumb/${id}`;
export const mediaUrl = (id: string) => `/api/media/${id}`;
