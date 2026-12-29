/**
 * Schede condivise: link a una registrazione che si apre senza login (sola lettura),
 * valido 7 giorni. Il link è firmato: non si può indovinare né modificare.
 */
import { Firestore, parseServiceAccount, type ServiceAccount } from './google';

const DAYS = 7;

const b64url = (bytes: Uint8Array) => {
  let s = '';
  bytes.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// Chiave di firma ricavata dalla chiave privata del server (nessun segreto in più da gestire)
const signingKey = async (sa: ServiceAccount) => {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`scheda:${sa.private_key}`));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
};

export const createShareToken = async (saRaw: string, itemId: string) => {
  const sa = parseServiceAccount(saRaw);
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ i: itemId, e: Math.floor(Date.now() / 1000) + DAYS * 86400 })));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(sa), new TextEncoder().encode(payload))).slice(0, 18);
  return `${payload}.${b64url(sig)}`;
};

const readToken = async (sa: ServiceAccount, token: string): Promise<{ id: string; exp: number } | null> => {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(sa), new TextEncoder().encode(payload))).slice(0, 18);
  const given = fromB64url(sig);
  if (given.length !== expected.length || !given.every((b, i) => b === expected[i])) return null;
  try {
    const { i, e } = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    if (typeof i !== 'string' || typeof e !== 'number') return null;
    return { id: i, exp: e };
  } catch { return null; }
};

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const STATUS: Record<string, [string, string]> = {
  PENDING_LOAD: ['Da scaricare', '#d97706'],
  WAREHOUSED: ['Caricato a magazzino', '#059669'],
  IN_PREPARATION: ['In preparazione', '#ea580c'],
  PENDING_PICKUP: ['Pronto ritiro', '#0284c7'],
  PICKED_UP: ['Ritirato', '#059669'],
};

const fmtDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' });
};

const page = (title: string, body: string, status = 200) => new Response(`<!doctype html>
<html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,Inter,Segoe UI,Arial,sans-serif;background:#f1f5f9;color:#0f172a}
header{background:#0f172a;color:#fff;padding:calc(env(safe-area-inset-top) + 14px) 18px 14px;display:flex;align-items:center;gap:10px}
header img{width:34px;height:34px;border-radius:8px;background:#fff}
header b{font-weight:900;letter-spacing:-.3px;text-transform:uppercase}
main{max-width:640px;margin:0 auto;padding:16px}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:18px;margin-bottom:14px}
.num{display:inline-block;font:700 12px ui-monospace,Menlo,monospace;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:8px;padding:3px 8px;color:#334155}
h1{font-size:22px;margin:10px 0 6px;line-height:1.2}
.badge{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:13px;border:1px solid #e2e8f0;border-radius:999px;padding:4px 10px}
.dot{width:8px;height:8px;border-radius:50%}
dl{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;margin:16px 0 0;font-size:14px}
dt{font-weight:800;color:#64748b;text-transform:uppercase;font-size:11px;letter-spacing:.06em;padding-top:2px}
dd{margin:0;word-break:break-word}
.notes{white-space:pre-wrap;font-size:15px;line-height:1.5;margin:0}
.ph{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}
.ph a{display:block;aspect-ratio:1;border-radius:12px;overflow:hidden;background:#e2e8f0}
.ph img{width:100%;height:100%;object-fit:cover;display:block}
.docs a{display:block;padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;margin-top:8px;color:#073b4c;font-weight:700;text-decoration:none}
h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#64748b;margin:0 0 10px}
footer{color:#94a3b8;font-size:12px;text-align:center;padding:8px 16px calc(env(safe-area-inset-bottom) + 20px)}
</style></head><body>
<header><img src="/manifest-icon-192.png" alt=""><b>Cicli Drigani</b></header>
<main>${body}</main></body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });

export const renderShare = async (saRaw: string, projectId: string, token: string) => {
  const sa = parseServiceAccount(saRaw);
  const t = await readToken(sa, token);
  if (!t) return page('Link non valido', '<div class="card"><h1>Link non valido</h1><p>Chiedi a chi te l\'ha mandato di condividere di nuovo la registrazione.</p></div>', 404);
  if (t.exp * 1000 < Date.now()) return page('Link scaduto', '<div class="card"><h1>Link scaduto</h1><p>I link delle registrazioni valgono 7 giorni. Chiedi di condividerla di nuovo.</p></div>', 410);

  const g = await new Firestore(sa, projectId).get(`goods/${t.id}`);
  if (!g) return page('Registrazione non trovata', '<div class="card"><h1>Registrazione non trovata</h1><p>Potrebbe essere stata eliminata.</p></div>', 404);

  const incoming = g.type === 'INCOMING';
  const [label, color] = STATUS[String(g.status)] || [String(g.status || ''), '#64748b'];
  const rows: string[] = [];
  rows.push(`<dt>Tipo</dt><dd>${incoming ? 'Entrata merce' : 'Uscita merce'}</dd>`);
  if (g.createdAt) rows.push(`<dt>Registrata</dt><dd>${esc(fmtDate(g.createdAt))}${g.createdByName || g.createdBy ? ` · ${esc(g.createdByName || String(g.createdBy).split('@')[0])}` : ''}</dd>`);
  if (g.updatedAt) rows.push(`<dt>Aggiornata</dt><dd>${esc(fmtDate(g.updatedAt))}</dd>`);
  if (g.quantity) rows.push(`<dt>${incoming ? 'Colli' : 'Quantità'}</dt><dd>${esc(g.quantity)}</dd>`);
  if (g.trackingInfo) rows.push(`<dt>Tracking</dt><dd>${esc(g.trackingInfo)}</dd>`);
  if (g.deliveryDeadline) rows.push(`<dt>Evasione</dt><dd>${esc(fmtDate(g.deliveryDeadline).split(',')[0])}</dd>`);

  const safeUrl = (u: string) => (/^(\/files\/|https:\/\/)/.test(u) ? u : '');
  const photos = (Array.isArray(g.photos) ? g.photos : []).filter((p: any) => safeUrl(String(p?.src || '')) || safeUrl(String(p?.thumbnailSrc || '')));
  const docs = (Array.isArray(g.documents) ? g.documents : []).filter((d: any) => safeUrl(String(d?.url || '')));

  const body = `
<div class="card">
  ${g.registrationNumber !== undefined && g.registrationNumber !== null ? `<span class="num">N° ${esc(g.registrationNumber)}</span>` : ''}
  <h1>${esc(g.party || 'Registrazione')}</h1>
  <span class="badge"><span class="dot" style="background:${color}"></span>${esc(label)}</span>
  <dl>${rows.join('')}</dl>
</div>
${g.notes ? `<div class="card"><h2>Note</h2><p class="notes">${esc(g.notes)}</p></div>` : ''}
${photos.length ? `<div class="card"><h2>Foto (${photos.length})</h2><div class="ph">${photos.map((p: any) => {
    const full = safeUrl(String(p.src || p.thumbnailSrc)); const th = safeUrl(String(p.thumbnailSrc || p.src));
    return full && th ? `<a href="${esc(full)}" target="_blank" rel="noopener"><img src="${esc(th)}" loading="lazy" alt=""></a>` : '';
  }).join('')}</div></div>` : ''}
${docs.length ? `<div class="card docs"><h2>Documenti</h2>${docs.map((d: any) => safeUrl(String(d.url)) ? `<a href="${esc(safeUrl(String(d.url)))}" target="_blank" rel="noopener">📄 ${esc(d.name || 'Documento')}</a>` : '').join('')}</div>` : ''}
<footer>Scheda di sola lettura condivisa da Cicli Drigani · valida fino al ${esc(new Date(t.exp * 1000).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' }))}</footer>`;
  return page(`${incoming ? 'Entrata' : 'Uscita'} ${g.registrationNumber ?? ''} · ${g.party || ''}`, body);
};
