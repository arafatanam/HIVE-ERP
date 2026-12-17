// Talking to the HIVE ERP server: sign-in token in the phone's secure store, locations queued while offline.
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const DEFAULT_SERVER = 'https://hive-erp.arafatanam.workers.dev';
const QUEUE = 'hive.queue';

export async function session() {
  const [server, token] = await Promise.all([SecureStore.getItemAsync('server'), SecureStore.getItemAsync('token')]);
  return token ? { server: server || DEFAULT_SERVER, token } : null;
}

async function call(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') {
  const s = await session();
  if (!s) throw new Error('Sign in first.');
  const r = await fetch(`${s.server}${path}`, {
    method, headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) { await SecureStore.deleteItemAsync('token'); throw new Error('Signed out: please sign in again.'); }
  if (!r.ok) throw Object.assign(new Error(data.error ?? `Server error ${r.status}`), { status: r.status });
  return data;
}

export async function signIn(server: string, username: string, password: string) {
  const base = (server.trim() || DEFAULT_SERVER).replace(/\/+$/, '');
  const r = await fetch(`${base}/api/mobile/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? 'Could not sign in.');
  await SecureStore.setItemAsync('server', base);
  await SecureStore.setItemAsync('token', data.token);
}
export const signOut = () => SecureStore.deleteItemAsync('token');

export type Status = { name: string; linked: boolean; tracked: boolean; consent: boolean; minutes: number; today: { check_in?: string; check_out?: string; site?: string; status?: string } | null };
export const status = (): Promise<Status> => call('/api/mobile/status');
export const setConsent = (consent: boolean): Promise<Status> => call('/api/mobile/status', { consent });
export const check = (kind: 'in' | 'out', p: { lat: number; lng: number; accuracy?: number | null }) => call(`/api/mobile/${kind}`, p);

type Point = { lat: number; lng: number; accuracy?: number | null; at: string };
/** Send a location; if there is no network, keep it and send it with the next one (the server keeps its real time). */
export async function ping(p: Point) {
  const q: Point[] = JSON.parse((await AsyncStorage.getItem(QUEUE)) ?? '[]');
  q.push(p);
  const left: Point[] = [];
  for (const x of q.slice(-500)) {
    try { await call('/api/mobile/ping', x); }
    catch (e: any) { if (!e.status) left.push(x); /* a refusal (e.g. checked out) is dropped, not retried */ }
  }
  await AsyncStorage.setItem(QUEUE, JSON.stringify(left));
  return left.length;
}
