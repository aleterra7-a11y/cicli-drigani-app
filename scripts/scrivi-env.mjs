// Legge la configurazione web restituita da `firebase apps:sdkconfig WEB --json`
// (da stdin) e scrive il file .env dell'app. Uso: ... | node scripts/scrivi-env.mjs VAPID_KEY
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const raw = readFileSync(0, 'utf8');
let cfg = null;

// Cerca un oggetto con apiKey dentro il JSON, ovunque sia annidato
const find = (v) => {
  if (!v || typeof v !== 'object') return null;
  if (typeof v.apiKey === 'string' && v.projectId) return v;
  for (const x of Object.values(v)) {
    const r = find(x);
    if (r) return r;
  }
  return null;
};
try { cfg = find(JSON.parse(raw)); } catch { /* non JSON: provo con le espressioni sotto */ }

if (!cfg) {
  const pick = (k) => (raw.match(new RegExp(`"?${k}"?\\s*:\\s*"([^"]+)"`)) || [])[1];
  cfg = {
    apiKey: pick('apiKey'), authDomain: pick('authDomain'), projectId: pick('projectId'),
    storageBucket: pick('storageBucket'), messagingSenderId: pick('messagingSenderId'), appId: pick('appId'),
  };
}
if (!cfg.apiKey || !cfg.projectId || !cfg.appId) {
  console.error('Configurazione web non riconosciuta. Output ricevuto:\n' + raw.slice(0, 800));
  process.exit(1);
}

const vapid = (process.argv[2] || '').trim();
const previousVapid = existsSync('.env') ? (readFileSync('.env', 'utf8').match(/^VITE_FIREBASE_VAPID_KEY=(.*)$/m) || [])[1] : '';

const lines = [
  `VITE_FIREBASE_API_KEY=${cfg.apiKey}`,
  `VITE_FIREBASE_AUTH_DOMAIN=${cfg.authDomain || `${cfg.projectId}.firebaseapp.com`}`,
  `VITE_FIREBASE_PROJECT_ID=${cfg.projectId}`,
  `VITE_FIREBASE_STORAGE_BUCKET=${cfg.storageBucket || `${cfg.projectId}.firebasestorage.app`}`,
  `VITE_FIREBASE_MESSAGING_SENDER_ID=${cfg.messagingSenderId || ''}`,
  `VITE_FIREBASE_APP_ID=${cfg.appId}`,
  `VITE_FIREBASE_VAPID_KEY=${vapid || previousVapid || ''}`,
  'VITE_USE_EMULATORS=false',
  '',
];
writeFileSync('.env', lines.join('\n'));
console.log(`Configurazione salvata in .env (progetto ${cfg.projectId}).`);
