// Test delle regole di sicurezza per ruolo. Esegui con: npm run test:rules
// (avvia l'emulatore Firestore in automatico; serve Java installato)
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection } from 'firebase/firestore';

let env;
const as = (role, uid = role, email = `${role}@test.it`) =>
  env.authenticatedContext(uid, role ? { role, email } : { email }).firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-drigani',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'goods/g1'), { party: 'Mario', status: 'IN_PREPARATION' });
    await setDoc(doc(db, 'inventory/i1'), { description: 'Catena', quantity: 3 });
    await setDoc(doc(db, 'quotes/q1'), { customerName: 'Mario', status: 'DRAFT' });
    await setDoc(doc(db, 'customers/c1'), { name: 'Mario' });
    await setDoc(doc(db, 'users/banco'), { email: 'banco@test.it', role: 'banco', active: true, displayName: 'B' });
    await setDoc(doc(db, 'historyLogs/l1'), { user: 'admin@test.it' });
  });
});

test('senza ruolo (registrato ma non abilitato) non legge nulla', async () => {
  await assertFails(getDoc(doc(as(null, 'x'), 'goods/g1')));
  await assertFails(getDoc(doc(as(null, 'x'), 'customers/c1')));
});

test('non loggato non legge nulla', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'goods/g1')));
});

test('banco: legge magazzino ma non lo modifica', async () => {
  const db = as('banco');
  await assertSucceeds(getDoc(doc(db, 'goods/g1')));
  await assertFails(updateDoc(doc(db, 'goods/g1'), { status: 'PICKED_UP' }));
  await assertFails(updateDoc(doc(db, 'inventory/i1'), { quantity: 0 }));
  await assertFails(setDoc(doc(db, 'counters/goods'), { next: 2 }));
});

test('banco: crea preventivi e clienti, non elimina clienti', async () => {
  const db = as('banco');
  await assertSucceeds(setDoc(doc(db, 'quotes/q2'), { customerName: 'Luca' }));
  await assertSucceeds(setDoc(doc(db, 'counters/quotes-2026'), { next: 2 }));
  await assertSucceeds(setDoc(doc(db, 'customers/c2'), { name: 'Luca' }));
  await assertFails(deleteDoc(doc(db, 'customers/c1')));
  await assertSucceeds(deleteDoc(doc(db, 'quotes/q1')));
});

test('magazzino: gestisce merci e giacenze, non elimina preventivi', async () => {
  const db = as('magazzino');
  await assertSucceeds(updateDoc(doc(db, 'goods/g1'), { status: 'PICKED_UP' }));
  await assertSucceeds(updateDoc(doc(db, 'inventory/i1'), { quantity: 2 }));
  await assertSucceeds(setDoc(doc(db, 'counters/goods'), { next: 2 }));
  await assertFails(deleteDoc(doc(db, 'quotes/q1')));
});

test('nessuno può darsi un ruolo da solo', async () => {
  const db = as('banco');
  await assertFails(updateDoc(doc(db, 'users/banco'), { role: 'admin' }));
  await assertFails(updateDoc(doc(db, 'users/banco'), { active: true, role: 'admin' }));
  await assertSucceeds(updateDoc(doc(db, 'users/banco'), { displayName: 'Banco 1' }));
});

test('storico: si registra solo a proprio nome e non si modifica', async () => {
  const db = as('magazzino');
  await assertSucceeds(addDoc(collection(db, 'historyLogs'), { user: 'magazzino@test.it', action: 'CREATED' }));
  await assertFails(addDoc(collection(db, 'historyLogs'), { user: 'admin@test.it', action: 'CREATED' }));
  await assertFails(updateDoc(doc(db, 'historyLogs/l1'), { user: 'x' }));
  await assertSucceeds(updateDoc(doc(as('admin'), 'historyLogs/l1'), { note: 'ok' }));
});

test('token notifiche: solo i propri', async () => {
  await assertSucceeds(setDoc(doc(as('banco'), 'fcmTokens/banco'), { tokens: ['t'] }));
  await assertFails(getDoc(doc(as('banco'), 'fcmTokens/admin')));
});

test('manutenzione: solo admin', async () => {
  await assertFails(setDoc(doc(as('magazzino'), 'system_settings/maintenance'), { isSuspended: true }));
  await assertSucceeds(setDoc(doc(as('admin'), 'system_settings/maintenance'), { isSuspended: true }));
});
