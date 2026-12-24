import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { OnlineUser } from '../lib/types';

// Battito lento: ogni scrittura viene letta da tutti gli altri dispositivi aperti
const HEARTBEAT_MS = 120_000;
const ONLINE_WINDOW_MS = 300_000;

/** Segna l'utente come online e restituisce chi è attivo adesso (visto negli ultimi 5 minuti). */
export const usePresence = (uid: string | undefined, email: string, displayName: string): OnlineUser[] => {
  const [online, setOnline] = useState<OnlineUser[]>([]);

  useEffect(() => {
    if (!uid) { setOnline([]); return; }
    const ref = doc(db, 'presence', uid);
    const beat = (isOnline: boolean) =>
      setDoc(ref, { uid, email, displayName, lastSeen: Date.now(), online: isOnline }, { merge: true }).catch(() => {});

    beat(true);
    const timer = setInterval(() => { if (document.visibilityState !== 'hidden') beat(true); }, HEARTBEAT_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') beat(true); };
    const onLeave = () => beat(false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', onLeave);

    const unsub = onSnapshot(collection(db, 'presence'), (snap) => {
      const cutoff = Date.now() - ONLINE_WINDOW_MS;
      const list: OnlineUser[] = [];
      snap.forEach((d) => {
        const p = d.data() as OnlineUser;
        const self = d.id === uid;
        if (self || (p.online !== false && (p.lastSeen || 0) > cutoff)) {
          list.push({
            uid: d.id,
            email: p.email || '',
            displayName: self ? displayName : (p.displayName || p.email?.split('@')[0] || 'Utente'),
            lastSeen: p.lastSeen || Date.now(),
            online: true,
          });
        }
      });
      list.sort((a, b) => (a.uid === uid ? -1 : b.uid === uid ? 1 : a.displayName.localeCompare(b.displayName)));
      setOnline(list);
    }, () => {});

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onLeave);
      unsub();
      beat(false);
    };
  }, [uid, email, displayName]);

  return online;
};
