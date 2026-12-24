import { auth } from './firebase';

/**
 * Chiamate al backend su Cloudflare (stesso indirizzo dell'app).
 * Ogni richiesta porta il token dell'operatore loggato: il server lo verifica.
 */
const authHeader = async (): Promise<Record<string, string>> => {
  const token = await auth.currentUser?.getIdToken();
  return token ? { authorization: `Bearer ${token}` } : {};
};

const parse = async <T,>(res: Response): Promise<T> => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any)?.error || `Errore ${res.status}`);
  return data as T;
};

export const api = async <T,>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(await authHeader()) },
    body: JSON.stringify(body ?? {}),
  });
  return parse<T>(res);
};

/** Carica un file su R2 e restituisce l'indirizzo da salvare nel database. */
export const uploadFile = async (blob: Blob, folder: string, name: string): Promise<string> => {
  const qs = new URLSearchParams({ folder, name });
  const res = await fetch(`/api/files?${qs}`, {
    method: 'POST',
    headers: { 'content-type': blob.type || 'application/octet-stream', ...(await authHeader()) },
    body: blob,
  });
  return (await parse<{ url: string }>(res)).url;
};

export const deleteFile = async (url: string) => {
  const res = await fetch(`/api/files?${new URLSearchParams({ url })}`, { method: 'DELETE', headers: await authHeader() });
  await parse(res);
};

/** Fa partire la notifica push per una nuova riga di storico (non blocca l'interfaccia). */
export const notifyLog = (logId: string) => {
  api('/api/notify', { logId }).catch((e) => console.warn('[push] notifica non inviata', e));
};
