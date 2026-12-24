/**
 * Accesso alle API Google dal Worker, senza SDK:
 *  - token OAuth dal service account (JWT firmato con WebCrypto)
 *  - verifica dei token di accesso Firebase degli operatori
 *  - Firestore REST, Identity Toolkit (utenti), FCM HTTP v1 (push)
 */
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

// ---------------------------------------------------------------------------
// Token OAuth del service account (in cache finché valido)
// ---------------------------------------------------------------------------

const SCOPES = [
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/datastore',
  'https://www.googleapis.com/auth/firebase.messaging',
  'https://www.googleapis.com/auth/identitytoolkit',
].join(' ');

let cachedToken: { value: string; exp: number; email: string } | null = null;

const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = '';
  bytes.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const importKey = (pem: string) => {
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
};

export const parseServiceAccount = (raw: string | undefined): ServiceAccount => {
  if (!raw) throw new Error('Secret GOOGLE_SERVICE_ACCOUNT mancante.');
  const sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key) throw new Error('GOOGLE_SERVICE_ACCOUNT non valido.');
  return sa;
};

export const accessToken = async (sa: ServiceAccount): Promise<string> => {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.email === sa.client_email && cachedToken.exp - 120 > now) return cachedToken.value;
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email, scope: SCOPES, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }));
  const key = await importKey(sa.private_key);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${b64url(sig)}`,
    }),
  });
  if (!res.ok) throw new Error(`OAuth Google: ${res.status} ${await res.text()}`);
  const json = await res.json() as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, exp: now + json.expires_in, email: sa.client_email };
  return json.access_token;
};

// ---------------------------------------------------------------------------
// Verifica token Firebase degli operatori
// ---------------------------------------------------------------------------

const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export interface Caller extends JWTPayload {
  uid: string;
  email?: string;
  name?: string;
  role?: string;
}

export const verifyIdToken = async (token: string, projectId: string): Promise<Caller> => {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });
  if (!payload.sub) throw new Error('Token senza utente.');
  return { ...payload, uid: payload.sub } as Caller;
};

// ---------------------------------------------------------------------------
// Firestore REST
// ---------------------------------------------------------------------------

type FsValue = Record<string, any>;

export const encode = (v: any): FsValue => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } };
  return { stringValue: String(v) };
};

export const decode = (v: FsValue): any => {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  if ('referenceValue' in v) return v.referenceValue;
  return null;
};

const decodeFields = (fields: Record<string, FsValue>) =>
  Object.fromEntries(Object.entries(fields).map(([k, x]) => [k, decode(x)]));

export class Firestore {
  constructor(private sa: ServiceAccount, private projectId: string) {}

  private get root() { return `projects/${this.projectId}/databases/(default)/documents`; }
  private get base() { return `https://firestore.googleapis.com/v1/${this.root}`; }

  private async req(url: string, init: RequestInit = {}) {
    const res = await fetch(url, {
      ...init,
      headers: { authorization: `Bearer ${await accessToken(this.sa)}`, 'content-type': 'application/json', ...(init.headers || {}) },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Firestore ${res.status}: ${await res.text()}`);
    return res.json() as Promise<any>;
  }

  async get(path: string): Promise<Record<string, any> | null> {
    const d = await this.req(`${this.base}/${path}`);
    return d ? decodeFields(d.fields || {}) : null;
  }

  async list(collection: string): Promise<{ id: string; data: Record<string, any> }[]> {
    const out: { id: string; data: Record<string, any> }[] = [];
    let pageToken = '';
    do {
      const d = await this.req(`${this.base}/${collection}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
      (d?.documents || []).forEach((doc: any) => out.push({ id: doc.name.split('/').pop(), data: decodeFields(doc.fields || {}) }));
      pageToken = d?.nextPageToken || '';
    } while (pageToken);
    return out;
  }

  /** set con merge: aggiorna solo i campi passati. */
  async merge(path: string, data: Record<string, any>) {
    const mask = Object.keys(data).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
    await this.req(`${this.base}/${path}?${mask}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, encode(v)])) }),
    });
  }

  async arrayRemove(path: string, field: string, values: string[]) {
    await this.req(`${this.base}:commit`, {
      method: 'POST',
      body: JSON.stringify({ writes: [{
        transform: { document: `${this.root}/${path}`, fieldTransforms: [{ fieldPath: field, removeAllFromArray: { values: values.map(encode) } }] },
      }] }),
    });
  }

  async query(collection: string, filters: [string, string, any][], limit?: number) {
    const where = filters.map(([f, op, v]) => ({ fieldFilter: { field: { fieldPath: f }, op, value: encode(v) } }));
    const body = {
      structuredQuery: {
        from: [{ collectionId: collection }],
        ...(where.length ? { where: where.length === 1 ? where[0] : { compositeFilter: { op: 'AND', filters: where } } } : {}),
        ...(limit ? { limit } : {}),
      },
    };
    const rows = await this.req(`${this.base}:runQuery`, { method: 'POST', body: JSON.stringify(body) });
    return (rows || []).filter((r: any) => r.document).map((r: any) => ({
      id: r.document.name.split('/').pop() as string, data: decodeFields(r.document.fields || {}),
    }));
  }
}

// ---------------------------------------------------------------------------
// Identity Toolkit (utenti Firebase Auth, come l'Admin SDK)
// ---------------------------------------------------------------------------

export class AuthAdmin {
  constructor(private sa: ServiceAccount, private projectId: string) {}

  private async call(op: string, body: unknown) {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${this.projectId}/${op}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await accessToken(this.sa)}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json() as any;
    if (!res.ok) throw new Error(json?.error?.message || `Identity Toolkit ${res.status}`);
    return json;
  }

  async getByEmail(email: string): Promise<{ localId: string; email?: string } | null> {
    const r = await this.call('accounts:lookup', { email: [email] });
    return r.users?.[0] || null;
  }

  async getByUid(uid: string): Promise<{ localId: string; email?: string } | null> {
    const r = await this.call('accounts:lookup', { localId: [uid] });
    return r.users?.[0] || null;
  }

  async create(email: string, displayName: string): Promise<string> {
    const r = await this.call('accounts', { email, displayName, emailVerified: false });
    return r.localId;
  }

  async setClaims(uid: string, claims: Record<string, unknown>) {
    await this.call('accounts:update', { localId: uid, customAttributes: JSON.stringify(claims) });
  }

  async setDisabled(uid: string, disabled: boolean) {
    await this.call('accounts:update', {
      localId: uid, disableUser: disabled,
      ...(disabled ? { validSince: String(Math.floor(Date.now() / 1000)) } : {}),
    });
  }

  async resetLink(email: string, continueUrl: string): Promise<string> {
    await this.ensureAuthorizedDomain(new URL(continueUrl).host).catch((e) => console.warn('domini autorizzati', e));
    const r = await this.call('accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email, returnOobLink: true, continueUrl });
    return r.oobLink;
  }

  /** L'indirizzo dell'app deve essere tra i "domini autorizzati" di Firebase Auth: lo aggiungiamo da soli. */
  private static checkedDomains = new Set<string>();
  async ensureAuthorizedDomain(host: string) {
    if (AuthAdmin.checkedDomains.has(host)) return;
    const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${this.projectId}/config`;
    const headers = { authorization: `Bearer ${await accessToken(this.sa)}`, 'content-type': 'application/json' };
    const cfg = await (await fetch(url, { headers })).json() as { authorizedDomains?: string[] };
    const domains = cfg.authorizedDomains || [];
    if (!domains.includes(host)) {
      const res = await fetch(`${url}?updateMask=authorizedDomains`, { method: 'PATCH', headers, body: JSON.stringify({ authorizedDomains: [...domains, host] }) });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    }
    AuthAdmin.checkedDomains.add(host);
  }
}

// ---------------------------------------------------------------------------
// FCM HTTP v1
// ---------------------------------------------------------------------------

export type PushResult = 'ok' | 'invalid' | 'error';

export const sendPush = async (
  sa: ServiceAccount, projectId: string, token: string,
  msg: { title: string; body: string; link: string; tag: string },
): Promise<PushResult> => {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await accessToken(sa)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ message: {
      token,
      notification: { title: msg.title, body: msg.body },
      data: { link: msg.link },
      webpush: {
        headers: { Urgency: 'high', TTL: String(24 * 3600) },
        notification: { icon: '/manifest-icon-192.png', badge: '/badge-72.png', tag: msg.tag, renotify: true },
        fcm_options: { link: msg.link },
      },
    } }),
  });
  if (res.ok) return 'ok';
  const text = await res.text();
  // Token scaduti o non più validi: vanno tolti dall'elenco
  if (res.status === 404 || /UNREGISTERED|THIRD_PARTY_AUTH_ERROR|SENDER_ID_MISMATCH|not a valid FCM registration token/.test(text)) return 'invalid';
  console.warn('FCM', res.status, text);
  return 'error';
};
