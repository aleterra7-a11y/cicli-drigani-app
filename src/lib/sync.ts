/**
 * Sincronizzazione "a basso consumo" per il piano gratuito di Firestore
 * (50.000 letture al giorno).
 *
 * Ogni collezione resta salvata sul dispositivo (cache IndexedDB di Firestore).
 * All'apertura l'app mostra subito i dati in cache, poi chiede al server SOLO
 * i documenti cambiati dall'ultima volta (campo data aggiornato a ogni scrittura).
 * La lettura completa avviene solo la prima volta su un dispositivo, se la cache
 * è stata svuotata, o una volta al mese per sicurezza.
 *
 * Le eliminazioni arrivano tramite la collezione "deletions" (vedi ops.ts).
 */
import {
  collection, getCountFromServer, getDocs, getDocsFromCache, onSnapshot, query, where,
  type DocumentData, type QueryConstraint,
} from 'firebase/firestore';
import { db, firebaseConfig } from './firebase';

const MARGIN_MS = 60 * 60 * 1000;            // tolleranza per orologi dei dispositivi non allineati
const FULL_EVERY_MS = 30 * 24 * 3600 * 1000;   // ricontrollo completo mensile

interface Meta { last: string; count: number; full: number }

const metaKey = (name: string) => `sync:${firebaseConfig.projectId}:${name}`;
const readMeta = (name: string): Meta | null => {
  try { return JSON.parse(localStorage.getItem(metaKey(name)) || 'null'); } catch { return null; }
};
const writeMeta = (name: string, m: Meta) => {
  try { localStorage.setItem(metaKey(name), JSON.stringify(m)); } catch { /* storage pieno o privato */ }
};
const shiftIso = (iso: string, ms: number) => {
  const t = new Date(iso).getTime();
  return isNaN(t) ? '1970-01-01T00:00:00.000Z' : new Date(t + ms).toISOString();
};

// Id eliminati da altri dispositivi: la cache locale potrebbe ancora contenerli
const MAX_DELETED = 20000;
const deletedKey = (name: string) => `deleted:${firebaseConfig.projectId}:${name}`;
const deletedSets = new Map<string, Set<string>>();
const deletedSet = (name: string) => {
  let set = deletedSets.get(name);
  if (!set) {
    try { set = new Set<string>(JSON.parse(localStorage.getItem(deletedKey(name)) || '[]')); } catch { set = new Set(); }
    deletedSets.set(name, set);
  }
  return set;
};
const rememberDeleted = (name: string, ids: string[]) => {
  const set = deletedSet(name);
  ids.forEach((id) => set.add(id));
  const list = Array.from(set).slice(-MAX_DELETED);
  try { localStorage.setItem(deletedKey(name), JSON.stringify(list)); } catch { /* ignora */ }
};

export interface SyncOptions<T> {
  name: string;
  /** Campo ISO aggiornato a ogni scrittura (updatedAt, lastUpdated, timestamp…) */
  field: string;
  /** Prima lettura: se indicata, al posto dell'intera collezione (es. ultimi 300 log) */
  initial?: QueryConstraint[];
  /** Quanti documenti legge la prima lettura "initial" (per il controllo di coerenza) */
  initialLimit?: number;
  onChange: (items: T[]) => void;
  /** Documenti nuovi arrivati dal server mentre l'app è aperta */
  onAdded?: (item: T) => void;
  onError?: (e: unknown) => void;
}

export interface SyncHandle {
  stop: () => void;
  remove: (ids: string[]) => void;
}

export const syncCollection = <T extends { id: string }>(o: SyncOptions<T>): SyncHandle => {
  const map = new Map<string, T>();
  let maxField = '';
  let stopped = false;
  let unsub: () => void = () => {};
  let fullAt = 0;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const deleted = deletedSet(o.name);
  const put = (id: string, data: DocumentData) => {
    if (deleted.has(id)) return;
    map.set(id, { id, ...data } as T);
    const v = data[o.field];
    if (typeof v === 'string' && v > maxField) maxField = v;
  };
  const emit = () => { if (!stopped) o.onChange(Array.from(map.values())); };
  const save = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => writeMeta(o.name, { last: maxField, count: map.size, full: fullAt }), 800);
  };
  const fail = (e: unknown) => { if (!stopped) (o.onError || console.error)(e); };

  (async () => {
    const meta = readMeta(o.name);
    fullAt = meta?.full || 0;

    try {
      const cached = await getDocsFromCache(collection(db, o.name));
      cached.forEach((d) => put(d.id, d.data()));
    } catch { /* nessuna cache disponibile */ }
    if (stopped) return;
    if (map.size) emit();

    const needFull = !meta?.last
      || map.size < meta.count * 0.9
      || (!o.initial && Date.now() - (meta.full || 0) > FULL_EVERY_MS);

    let since: string;
    if (needFull) {
      const snap = await getDocs(o.initial ? query(collection(db, o.name), ...o.initial) : collection(db, o.name));
      if (stopped) return;
      if (!o.initial) map.clear();
      snap.forEach((d) => put(d.id, d.data()));
      fullAt = Date.now();
      emit();
      since = maxField || new Date().toISOString();
    } else {
      since = meta!.last;
    }
    save();

    // Controllo di coerenza (costa pochissimo: 1 lettura ogni 1000 documenti).
    // Se dopo il delta il numero di documenti sul server non torna con quello locale
    // (es. dati copiati dalla 3.0 con date vecchie, o eliminazioni perse) si rilegge tutto.
    let checked = false;
    const verify = async () => {
      if (checked || stopped) return;
      checked = true;
      try {
        const count = (await getCountFromServer(collection(db, o.name))).data().count;
        if (stopped) return;
        const limitN = o.initialLimit ?? Infinity;
        if (!o.initial && count !== map.size) {
          const snap = await getDocs(collection(db, o.name));
          if (stopped) return;
          map.clear();
          snap.forEach((d) => put(d.id, d.data()));
          fullAt = Date.now();
          emit(); save();
        } else if (o.initial && map.size < limitN && count > map.size) {
          const snap = await getDocs(query(collection(db, o.name), ...o.initial));
          if (stopped) return;
          snap.forEach((d) => put(d.id, d.data()));
          emit(); save();
        }
      } catch (e) { console.warn(`[sync] controllo ${o.name}`, e); }
    };

    unsub = onSnapshot(query(collection(db, o.name), where(o.field, '>', shiftIso(since, -MARGIN_MS))), (snap) => {
      if (!snap.metadata.fromCache && !checked) setTimeout(verify, 2500);
      snap.docChanges().forEach((c) => {
        if (c.type === 'removed') return;
        put(c.doc.id, c.doc.data());
        if (c.type === 'added' && !snap.metadata.fromCache && o.onAdded) o.onAdded({ id: c.doc.id, ...c.doc.data() } as T);
      });
      emit();
      save();
    }, fail);
  })().catch(fail);

  return {
    stop: () => { stopped = true; unsub(); if (saveTimer) clearTimeout(saveTimer); },
    remove: (ids) => {
      rememberDeleted(o.name, ids);
      let changed = false;
      ids.forEach((id) => { changed = map.delete(id) || changed; });
      if (changed) { emit(); save(); }
    },
  };
};

/** Ascolta le eliminazioni recenti e le applica alle collezioni sincronizzate. */
export const syncDeletions = (handles: Record<string, SyncHandle>, onError?: (e: unknown) => void) => {
  const meta = readMeta('deletions');
  const since = meta?.last ? shiftIso(meta.last, -MARGIN_MS) : new Date(Date.now() - 45 * 24 * 3600 * 1000).toISOString();
  let last = meta?.last || '';
  return onSnapshot(query(collection(db, 'deletions'), where('at', '>', since)), (snap) => {
    snap.docChanges().forEach((c) => {
      if (c.type === 'removed') return;
      const d = c.doc.data() as { col: string; ids: string[]; at: string };
      if (Array.isArray(d.ids)) handles[d.col]?.remove(d.ids);
      if (d.at > last) last = d.at;
    });
    writeMeta('deletions', { last, count: 0, full: 0 });
  }, onError || console.error);
};
