#!/usr/bin/env node
/**
 * Configura il NUOVO progetto Firebase usando la sua chiave "account di servizio":
 *  - pubblica le regole di sicurezza del database (firestore.rules)
 *  - aggiunge l'indirizzo dell'app ai domini autorizzati (link per reimpostare la password)
 *  - controlla che accesso Email/password e database siano attivi
 *
 * Uso: node scripts/configura-firebase.mjs --key nuovo.json --app-url https://cicli-drigani.xxx.workers.dev
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({ options: { key: { type: 'string' }, 'app-url': { type: 'string' } } });
const key = JSON.parse(readFileSync(args.key, 'utf8'));
const pid = key.project_id;
const app = initializeApp({ credential: cert(key), projectId: pid });
const token = async () => (await app.options.credential.getAccessToken()).access_token;
const ok = (m) => console.log(`\x1b[0;32m✔ ${m}\x1b[0m`);
const warn = (m) => console.log(`\x1b[0;33m! ${m}\x1b[0m`);
let problems = 0;

// 1) Regole del database
try {
  await getSecurityRules(app).releaseFirestoreRulesetFromSource(readFileSync('firestore.rules', 'utf8'));
  ok('Regole di sicurezza del database pubblicate');
} catch (e) {
  problems++;
  warn(`Regole non pubblicate: ${e.message}`);
  if (/NOT_FOUND|database/i.test(e.message)) warn('Hai creato il database Firestore? Console Firebase → Firestore Database → Crea database.');
}

// 2) Configurazione accessi
const cfgUrl = `https://identitytoolkit.googleapis.com/admin/v2/projects/${pid}/config`;
try {
  const res = await fetch(cfgUrl, { headers: { authorization: `Bearer ${await token()}` } });
  const cfg = await res.json();
  if (!res.ok) throw new Error(cfg?.error?.message || res.status);

  if (cfg.signIn?.email?.enabled) ok('Accesso con Email/password attivo');
  else { problems++; warn('Accesso con Email/password NON attivo: Console Firebase → Authentication → Metodo di accesso → Email/password → Attiva.'); }

  if (args['app-url']) {
    const host = new URL(args['app-url']).host;
    const domains = cfg.authorizedDomains || [];
    if (domains.includes(host)) ok(`Dominio ${host} già autorizzato`);
    else {
      const up = await fetch(`${cfgUrl}?updateMask=authorizedDomains`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
        body: JSON.stringify({ authorizedDomains: [...domains, host] }),
      });
      if (!up.ok) throw new Error(`domini: ${(await up.json())?.error?.message || up.status}`);
      ok(`Dominio ${host} autorizzato`);
    }
  }
} catch (e) {
  problems++;
  warn(`Configurazione accessi non verificata (${e.message}).`);
  if (args['app-url']) warn(`Aggiungilo a mano: Authentication → Impostazioni → Domini autorizzati → Aggiungi → ${new URL(args['app-url']).host}`);
}

process.exit(problems ? 2 : 0);
