/**
 * Tutte le operazioni di scrittura sul database, in un unico posto.
 * Le pagine chiamano queste funzioni; ogni operazione registra la sua riga
 * nello storico (che a sua volta fa partire la notifica push lato server).
 */
import {
  addDoc, collection, deleteDoc, doc, getDocs, query, runTransaction, setDoc,
  updateDoc, where, writeBatch, deleteField,
} from 'firebase/firestore';
import { db } from './firebase';
import { deleteFile, notifyLog, uploadFile } from './api';
import {
  ActionType, AssemblyItem, AssemblyStatus, Customer, Document, GoodsItem, GoodsStatus,
  GoodsType, InventoryItem, LogItemType, Photo, Quote, QuoteStatus,
} from './types';
import { quoteLabel } from '../utils/quotes';
import { createThumbnail } from '../utils/file';

export interface Actor {
  email: string;
  name: string;
}

const nowIso = () => new Date().toISOString();

/** Firestore rifiuta i campi undefined: li togliamo prima di salvare. */
const clean = <T extends Record<string, any>>(obj: T): T => {
  const out: Record<string, any> = {};
  Object.entries(obj).forEach(([k, v]) => { if (v !== undefined) out[k] = v; });
  return out as T;
};

// ---------------------------------------------------------------------------
// Storico
// ---------------------------------------------------------------------------

export const logAction = async (
  actor: Actor, itemId: string, itemParty: string, itemType: LogItemType, action: ActionType, details: string,
) => {
  try {
    const r = await addDoc(collection(db, 'historyLogs'), {
      itemId, itemParty, itemType, action, details,
      user: actor.email,
      userName: actor.name,
      timestamp: nowIso(),
    });
    notifyLog(r.id);
  } catch (e) {
    console.error('Errore registrazione storico', e);
  }
};

// ---------------------------------------------------------------------------
// Eliminazioni: insieme al documento scriviamo una "lapide" in deletions,
// così gli altri dispositivi lo tolgono dalla loro copia locale (vedi sync.ts)
// ---------------------------------------------------------------------------

const deleteSynced = async (col: string, id: string) => {
  const b = writeBatch(db);
  b.delete(doc(db, col, id));
  b.set(doc(collection(db, 'deletions')), { col, ids: [id], at: nowIso() });
  await b.commit();
};

// ---------------------------------------------------------------------------
// File (foto e documenti)
// ---------------------------------------------------------------------------

const isStorageUrl = (url?: string) => !!url && url.startsWith('/files/');

/** Carica una foto se è ancora un data URL locale, altrimenti la lascia com'è. */
const uploadPhotoIfNeeded = async (dataUrl: string, folder: string, name: string) => {
  if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl;
  // Originali ridotti a max 2000 px (leggibili anche per etichette e DDT): occupano ~3-4 volte meno spazio
  const src = name.includes('original') ? await createThumbnail(dataUrl, 2000, 2000, 0.82) : dataUrl;
  const blob = await (await fetch(src)).blob();
  return uploadFile(blob, folder, `${name}.jpg`);
};

export const uploadPhotos = async (photos: Photo[], folder: string, prefix = ''): Promise<Photo[]> =>
  Promise.all(photos.map(async (p, i) => ({
    src: await uploadPhotoIfNeeded(p.src, folder, `${prefix}original_${i}`),
    thumbnailSrc: await uploadPhotoIfNeeded(p.thumbnailSrc, folder, `${prefix}thumb_${i}`),
    quickNotes: p.quickNotes || '',
  })));

export const uploadDocuments = async (files: File[], folder: string): Promise<Document[]> =>
  Promise.all(files.map(async (file) => {
    const url = await uploadFile(file, folder, file.name);
    return { name: file.name, url, type: file.type || 'application/octet-stream' };
  }));

const deleteFileByUrl = async (url?: string) => {
  if (!isStorageUrl(url)) return;
  try { await deleteFile(url!); } catch { /* già eliminato */ }
};

const deleteAttachments = async (photos: Photo[] = [], documents: Document[] = []) => {
  await Promise.all([
    ...photos.flatMap((p) => [deleteFileByUrl(p.src), deleteFileByUrl(p.thumbnailSrc)]),
    ...documents.map((d) => deleteFileByUrl(d.url)),
  ]);
};

// ---------------------------------------------------------------------------
// Numerazione progressiva (contatori in transazione: niente numeri doppi
// anche se due operatori registrano nello stesso istante)
// ---------------------------------------------------------------------------

const counterRef = (name: string) => doc(db, 'counters', name);

// ---------------------------------------------------------------------------
// Entrate / Uscite
// ---------------------------------------------------------------------------

export type NewGoodsData = Omit<GoodsItem, 'id' | 'createdAt' | 'status' | 'documents' | 'statusHistory' | 'createdBy' | 'registrationNumber'> & {
  statusHistory?: GoodsItem['statusHistory'];
};

export const createGoods = async (actor: Actor, data: NewGoodsData, documentFiles: File[]): Promise<number> => {
  const goodsRef = doc(collection(db, 'goods'));
  const folder = `goods/${goodsRef.id}`;
  const photos = await uploadPhotos(data.photos || [], folder);
  const documents = await uploadDocuments(documentFiles, `documents/${goodsRef.id}`);
  const now = nowIso();
  const status = data.type === GoodsType.INCOMING
    ? GoodsStatus.PENDING_LOAD
    : (data.isComplete ? GoodsStatus.PENDING_PICKUP : GoodsStatus.IN_PREPARATION);

  const regNum = await runTransaction(db, async (tx) => {
    const c = await tx.get(counterRef('goods'));
    const next = (c.exists() ? Number(c.data().next) : 1) || 1;
    tx.set(counterRef('goods'), { next: next + 1 });
    tx.set(goodsRef, clean({
      ...data,
      photos,
      documents,
      registrationNumber: next,
      createdAt: now,
      updatedAt: now,
      createdBy: actor.email,
      createdByName: actor.name,
      status,
      statusHistory: [{ status, updatedAt: now, updatedBy: actor.email, updatedByName: actor.name }],
    }));
    return next;
  });

  await logAction(actor, goodsRef.id, data.party, data.type, ActionType.CREATED,
    `registrato ${data.type === GoodsType.INCOMING ? 'entrata' : 'uscita'} N° ${regNum} ${data.isComplete ? '(Completa)' : '(Incompleta)'}`);
  return regNum;
};

export const updateGoodsStatus = async (actor: Actor, item: GoodsItem, status: GoodsStatus, bulk = false) => {
  const now = nowIso();
  await updateDoc(doc(db, 'goods', item.id), {
    status,
    updatedAt: now,
    statusHistory: [...(item.statusHistory || []), { status, updatedAt: now, updatedBy: actor.email, updatedByName: actor.name }],
  });
  await logAction(actor, item.id, item.party, item.type, ActionType.STATUS_UPDATED,
    `aggiornato lo stato a ${status}${bulk ? ' (Azione di Gruppo)' : ''}`);
};

export const bulkUpdateGoodsStatus = async (actor: Actor, items: GoodsItem[], status: GoodsStatus) => {
  const now = nowIso();
  const batch = writeBatch(db);
  items.forEach((item) => batch.update(doc(db, 'goods', item.id), {
    status,
    updatedAt: now,
    statusHistory: [...(item.statusHistory || []), { status, updatedAt: now, updatedBy: actor.email, updatedByName: actor.name }],
  }));
  await batch.commit();
  await Promise.all(items.map((item) => logAction(actor, item.id, item.party, item.type, ActionType.STATUS_UPDATED,
    `aggiornato lo stato a ${status} (Azione di Gruppo)`)));
};

export const togglePreparation = async (actor: Actor, itemId: string, isBeingPrepared: boolean) => {
  await updateDoc(doc(db, 'goods', itemId), {
    isBeingPrepared,
    preparedBy: isBeingPrepared ? actor.email : null,
    preparedByName: isBeingPrepared ? actor.name : null,
    updatedAt: nowIso(),
  });
};

export const updateCustoms = async (actor: Actor, item: GoodsItem, isCustomsRequired: boolean, customsDocStatus?: 'PENDING' | 'READY') => {
  await updateDoc(doc(db, 'goods', item.id), clean({ isCustomsRequired, customsDocStatus, updatedAt: nowIso() }));
  const label = customsDocStatus === 'READY' ? 'DOCUMENTI PRONTI 🇨🇭' : 'DOCUMENTI DA PREPARARE 🇨🇭';
  await logAction(actor, item.id, item.party, item.type, ActionType.STATUS_UPDATED, `aggiornato stato dogana: ${label}`);
  return label;
};

export const updatePhotoNotes = async (actor: Actor, item: GoodsItem, photoIndex: number, quickNotes: string) => {
  const photos = [...item.photos];
  photos[photoIndex] = { ...photos[photoIndex], quickNotes };
  await updateDoc(doc(db, 'goods', item.id), { photos, updatedAt: nowIso() });
  await logAction(actor, item.id, item.party, item.type, ActionType.PHOTO_NOTES_UPDATED, `aggiornato note foto: "${quickNotes}"`);
};

export interface GoodsEdit {
  party: string;
  photos: Photo[];
  notes: string;
  quantity?: number;
  trackingInfo?: string;
  keptDocuments: Document[];
  newDocumentFiles: File[];
  isComplete?: boolean;
  deliveryDeadline?: string;
  isBoxed?: boolean;
  isCustomsRequired?: boolean;
  customsDocStatus?: 'PENDING' | 'READY';
  isCourierBooked?: boolean;
  hasPedals?: boolean;
}

/** Salva le modifiche a una registrazione. Ritorna true se è passata a "Pronto per il ritiro". */
export const updateGoods = async (actor: Actor, item: GoodsItem, e: GoodsEdit): Promise<boolean> => {
  const now = nowIso();
  const photos = await uploadPhotos(e.photos, `goods/${item.id}`, 'e_');
  const newDocs = await uploadDocuments(e.newDocumentFiles, `documents/${item.id}`);

  // File rimossi durante la modifica: li cancelliamo anche dallo storage
  const keptPhotoUrls = new Set(photos.flatMap((p) => [p.src, p.thumbnailSrc]));
  const removedPhotos = (item.photos || []).filter((p) => !keptPhotoUrls.has(p.src));
  const keptDocUrls = new Set(e.keptDocuments.map((d) => d.url));
  const removedDocs = (item.documents || []).filter((d) => !keptDocUrls.has(d.url));

  const changes: string[] = [];
  if (e.party !== item.party) changes.push(`cliente/fornitore (${e.party})`);
  if (e.notes !== item.notes) changes.push(`note: "${e.notes}"`);
  if (e.quantity !== item.quantity) changes.push(`quantità: ${e.quantity}`);
  if (e.trackingInfo !== item.trackingInfo) changes.push(`tracking: ${e.trackingInfo}`);
  if (e.isComplete !== item.isComplete) changes.push(e.isComplete ? 'completato' : 'segnato incompleto');
  if ((e.deliveryDeadline || '') !== (item.deliveryDeadline || '')) {
    changes.push(`scadenza: ${e.deliveryDeadline ? new Date(e.deliveryDeadline).toLocaleDateString('it-IT') : 'rimossa'}`);
  }
  if (e.isBoxed !== item.isBoxed) changes.push(e.isBoxed ? 'inscatolato' : 'non inscatolato');
  if (e.isCourierBooked !== item.isCourierBooked) changes.push(e.isCourierBooked ? 'presa corriere fatta' : 'presa corriere da fare');
  if (e.hasPedals !== item.hasPedals) changes.push(e.hasPedals ? 'pedali aggiunti' : 'senza pedali');

  let status = item.status;
  let statusHistory = item.statusHistory || [];
  let verb = `modificato la registrazione${changes.length ? ': ' + changes.join(', ') : ''}`;

  // Uscita che diventa completa → pronta per il ritiro
  const becameReady = item.type === GoodsType.OUTGOING && e.isComplete === true && item.isComplete === false
    && item.status === GoodsStatus.IN_PREPARATION;
  if (becameReady) {
    status = GoodsStatus.PENDING_PICKUP;
    statusHistory = [...statusHistory, { status, updatedAt: now, updatedBy: actor.email, updatedByName: actor.name }];
    verb = `completato e segnato come PRONTO per il ritiro${changes.length ? ' (' + changes.join(', ') + ')' : ''}`;
  }

  await updateDoc(doc(db, 'goods', item.id), clean({
    party: e.party,
    photos,
    notes: e.notes,
    documents: [...e.keptDocuments, ...newDocs],
    status,
    statusHistory,
    updatedAt: now,
    quantity: e.quantity,
    trackingInfo: e.trackingInfo,
    isComplete: e.isComplete,
    deliveryDeadline: e.deliveryDeadline === undefined ? undefined : (e.deliveryDeadline || deleteField()),
    isBoxed: e.isBoxed,
    isCustomsRequired: e.isCustomsRequired,
    customsDocStatus: e.customsDocStatus,
    isCourierBooked: e.isCourierBooked,
    hasPedals: e.hasPedals,
  }));
  await deleteAttachments(removedPhotos, removedDocs);
  await logAction(actor, item.id, e.party, item.type, ActionType.PHOTOS_EDITED, verb);
  return becameReady;
};

export const deleteGoods = async (actor: Actor, item: GoodsItem) => {
  await deleteSynced('goods', item.id);
  await deleteAttachments(item.photos, item.documents);
  await logAction(actor, item.id, item.party, item.type, ActionType.ITEM_DELETED, 'eliminato definitivamente la registrazione');
};

// ---------------------------------------------------------------------------
// Inventario e fornitori
// ---------------------------------------------------------------------------

export const receiveIntoInventory = async (
  actor: Actor,
  supplierName: string,
  increments: Record<string, number>,
  newItems: Omit<InventoryItem, 'id' | 'lastUpdated' | 'supplier'>[],
  createSupplier: boolean | undefined,
  inventory: InventoryItem[],
) => {
  const now = nowIso();
  if (createSupplier) await setDoc(doc(db, 'suppliers', supplierName), { name: supplierName });

  // Incrementi in transazione: nessuna somma persa se due operatori caricano insieme
  const ids = Object.keys(increments).filter((id) => increments[id] > 0);
  if (ids.length) {
    await runTransaction(db, async (tx) => {
      const snaps = await Promise.all(ids.map((id) => tx.get(doc(db, 'inventory', id))));
      snaps.forEach((s, i) => {
        if (!s.exists()) return;
        tx.update(s.ref, { quantity: (Number(s.data().quantity) || 0) + increments[ids[i]], lastUpdated: now });
      });
    });
    await Promise.all(ids.map((id) => {
      const item = inventory.find((i) => i.id === id);
      return logAction(actor, id, item?.description || id, 'INVENTORY', ActionType.INVENTORY_UPDATED,
        `aggiunto ${increments[id]} a ${item?.description || id} (${supplierName})`);
    }));
  }

  for (const n of newItems) {
    const r = await addDoc(collection(db, 'inventory'), clean({ ...n, supplier: supplierName, lastUpdated: now }));
    await logAction(actor, r.id, n.description, 'INVENTORY', ActionType.CREATED, `creato nuovo articolo ${n.description} per ${supplierName}`);
  }
};

export const setInventoryQuantity = async (actor: Actor, item: InventoryItem, quantity: number) => {
  await updateDoc(doc(db, 'inventory', item.id), { quantity, lastUpdated: nowIso() });
  await logAction(actor, item.id, item.description, 'INVENTORY', ActionType.INVENTORY_UPDATED, `aggiornato giacenza a ${quantity} per ${item.description}`);
};

export const addInventoryItem = async (actor: Actor, data: Omit<InventoryItem, 'id' | 'lastUpdated'>) => {
  const r = await addDoc(collection(db, 'inventory'), clean({ ...data, lastUpdated: nowIso() }));
  if (data.supplier) await setDoc(doc(db, 'suppliers', data.supplier), { name: data.supplier }, { merge: true });
  await logAction(actor, r.id, data.description, 'INVENTORY', ActionType.CREATED, `creato articolo ${data.description}`);
};

export const updateInventoryItem = async (id: string, data: Partial<InventoryItem>) => {
  await updateDoc(doc(db, 'inventory', id), clean({ ...data, id: undefined, lastUpdated: nowIso() }));
};

export const updateInventoryPriceByAi = async (actor: Actor, item: InventoryItem, newPrice: number) => {
  const old = item.sellingPrice || 0;
  await updateDoc(doc(db, 'inventory', item.id), { sellingPrice: newPrice, lastPriceCheck: nowIso(), lastUpdated: nowIso() });
  await logAction({ ...actor, name: 'AI Market Agent' }, item.id, item.supplier || 'Magazzino', 'INVENTORY', ActionType.INVENTORY_UPDATED,
    `Prezzo aggiornato da IA: ${item.description} ora €${newPrice} (era €${old})`);
};

export const deleteInventoryItem = async (actor: Actor, item: InventoryItem) => {
  await deleteSynced('inventory', item.id);
  await logAction(actor, item.id, item.description, 'INVENTORY', ActionType.ITEM_DELETED, `eliminato articolo ${item.description}`);
};

export const addSupplier = (name: string) => setDoc(doc(db, 'suppliers', name), { name });

export const deleteSupplier = async (name: string) => {
  const snap = await getDocs(query(collection(db, 'inventory'), where('supplier', '==', name)));
  // Batch da max 500 operazioni
  const refs = snap.docs.map((d) => d.ref);
  for (let i = 0; i < refs.length; i += 400) {
    const chunk = refs.slice(i, i + 400);
    const b = writeBatch(db);
    chunk.forEach((r) => b.delete(r));
    b.set(doc(collection(db, 'deletions')), { col: 'inventory', ids: chunk.map((r) => r.id), at: nowIso() });
    await b.commit();
  }
  await deleteDoc(doc(db, 'suppliers', name));
};

export const renameSupplier = async (oldName: string, newName: string) => {
  const snap = await getDocs(query(collection(db, 'inventory'), where('supplier', '==', oldName)));
  const now = nowIso();
  // Batch da max 500 operazioni: fornitori come Winora hanno migliaia di articoli
  for (let i = 0; i < snap.docs.length; i += 450) {
    const b = writeBatch(db);
    snap.docs.slice(i, i + 450).forEach((d) => b.update(d.ref, { supplier: newName, lastUpdated: now }));
    await b.commit();
  }
  const b = writeBatch(db);
  b.set(doc(db, 'suppliers', newName), { name: newName });
  b.delete(doc(db, 'suppliers', oldName));
  await b.commit();
};

/** Import da CSV (colonne: codice, descrizione, quantità[, prezzo vendita]). Ritorna il numero di articoli creati. */
export const importInventoryCsv = async (csvText: string, supplierName: string): Promise<number> => {
  const rows = csvText.split(/\r?\n/).filter((r) => r.trim());
  const sep = (rows[0] || '').includes(';') ? ';' : ',';
  const now = nowIso();
  const items = rows.slice(1).map((row) => {
    const cols = row.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    const qty = parseInt(cols[2] || '0', 10);
    const price = parseFloat((cols[3] || '').replace(',', '.'));
    return clean({
      code: cols[0] || '',
      description: cols[1] || '',
      quantity: isNaN(qty) ? 0 : qty,
      sellingPrice: isNaN(price) ? undefined : price,
      supplier: supplierName,
      lastUpdated: now,
    });
  }).filter((i) => i.description);
  for (let i = 0; i < items.length; i += 450) {
    const b = writeBatch(db);
    items.slice(i, i + 450).forEach((it) => b.set(doc(collection(db, 'inventory')), it));
    await b.commit();
  }
  await setDoc(doc(db, 'suppliers', supplierName), { name: supplierName }, { merge: true });
  return items.length;
};

// ---------------------------------------------------------------------------
// Montaggi
// ---------------------------------------------------------------------------

export const saveAssembly = async (
  actor: Actor,
  data: Omit<AssemblyItem, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>,
  documentFiles: File[],
  existing?: AssemblyItem | null,
) => {
  const id = existing ? existing.id : doc(collection(db, 'assemblies')).id;
  const now = nowIso();
  const photos = await uploadPhotos(data.photos || [], `goods/${id}`, 'assembly_');
  const newDocs = await uploadDocuments(documentFiles, `assembly_docs/${id}`);
  const payload = clean({
    ...data,
    photos,
    documents: [...(data.documents || []), ...newDocs],
    updatedAt: now,
    ...(existing ? {} : { createdAt: now, createdBy: actor.email, createdByName: actor.name }),
  });

  if (existing) {
    const changes: string[] = [];
    if (data.customerOrOrder !== existing.customerOrOrder) changes.push(`cliente: ${data.customerOrOrder}`);
    if (data.bikeBrandModel !== existing.bikeBrandModel) changes.push(`bici: ${data.bikeBrandModel}`);
    if (data.notes !== existing.notes) changes.push(`note: "${data.notes}"`);
    if (data.operator !== existing.operator) changes.push(`operatore: ${data.operator}`);
    await updateDoc(doc(db, 'assemblies', id), payload);
    await logAction(actor, id, data.bikeBrandModel, 'ASSEMBLY', ActionType.ASSEMBLY_UPDATED,
      `aggiornato montaggio${changes.length ? ': ' + changes.join(', ') : ''}`);
  } else {
    await setDoc(doc(db, 'assemblies', id), payload);
    await logAction(actor, id, data.bikeBrandModel, 'ASSEMBLY', ActionType.ASSEMBLY_CREATED,
      `creato nuovo montaggio per ${data.customerOrOrder} (${data.bikeBrandModel})`);
  }
};

export const deleteAssembly = async (actor: Actor, item: AssemblyItem) => {
  await deleteSynced('assemblies', item.id);
  await deleteAttachments(item.photos, item.documents);
  await logAction(actor, item.id, item.bikeBrandModel, 'ASSEMBLY', ActionType.ASSEMBLY_DELETED, `eliminato montaggio di ${item.customerOrOrder}`);
};

export const updateAssemblyStatus = async (actor: Actor, item: AssemblyItem, status: AssemblyStatus) => {
  await updateDoc(doc(db, 'assemblies', item.id), { status, updatedAt: nowIso() });
  await logAction(actor, item.id, item.bikeBrandModel, 'ASSEMBLY', ActionType.STATUS_UPDATED, `cambiato stato montaggio in ${status}`);
};

// ---------------------------------------------------------------------------
// Clienti
// ---------------------------------------------------------------------------

export type CustomerDraft = Omit<Customer, 'id' | 'searchKey' | 'createdAt' | 'updatedAt' | 'createdBy'>;

const customerSearchKey = (c: CustomerDraft) =>
  [c.name, c.email, c.phone, c.city, c.taxId].filter(Boolean).join(' ').toLowerCase();

export const customerAddressLine = (c: Partial<Customer>) =>
  [c.address, [c.zip, c.city].filter(Boolean).join(' '), c.province ? `(${c.province})` : '', c.country && c.country !== 'Italia' ? c.country : '']
    .filter(Boolean).join(', ').replace(', (', ' (');

export const saveCustomer = async (actor: Actor, draft: CustomerDraft, existing?: Customer | null): Promise<string> => {
  const now = nowIso();
  const data = clean({ ...draft, searchKey: customerSearchKey(draft), updatedAt: now });
  if (existing) {
    await updateDoc(doc(db, 'customers', existing.id), data);
    await logAction(actor, existing.id, draft.name, 'CUSTOMER', ActionType.CUSTOMER_UPDATED, `modificato cliente ${draft.name}`);
    return existing.id;
  }
  const r = await addDoc(collection(db, 'customers'), { ...data, createdAt: now, createdBy: actor.email });
  await logAction(actor, r.id, draft.name, 'CUSTOMER', ActionType.CUSTOMER_CREATED, `creato cliente ${draft.name}`);
  return r.id;
};

export const deleteCustomer = async (actor: Actor, c: Customer) => {
  await deleteSynced('customers', c.id);
  await logAction(actor, c.id, c.name, 'CUSTOMER', ActionType.CUSTOMER_DELETED, `eliminato cliente ${c.name}`);
};

// ---------------------------------------------------------------------------
// Preventivi
// ---------------------------------------------------------------------------

export type QuoteDraft = Omit<Quote, 'id' | 'year' | 'number' | 'status' | 'createdAt' | 'updatedAt' | 'createdBy' | 'createdByName'>;

export const saveQuote = async (actor: Actor, draft: QuoteDraft, existing?: Quote | null): Promise<string> => {
  const now = nowIso();
  if (existing) {
    await updateDoc(doc(db, 'quotes', existing.id), clean({ ...draft, updatedAt: now }));
    await logAction(actor, existing.id, draft.customerName, 'QUOTE', ActionType.QUOTE_UPDATED, `modificato preventivo ${quoteLabel(existing)}`);
    return quoteLabel(existing);
  }
  const year = new Date().getFullYear();
  const qRef = doc(collection(db, 'quotes'));
  const number = await runTransaction(db, async (tx) => {
    const c = await tx.get(counterRef(`quotes-${year}`));
    const next = (c.exists() ? Number(c.data().next) : 1) || 1;
    tx.set(counterRef(`quotes-${year}`), { next: next + 1 });
    tx.set(qRef, clean({
      ...draft, year, number: next, status: QuoteStatus.DRAFT,
      createdAt: now, updatedAt: now, createdBy: actor.email, createdByName: actor.name,
    }));
    return next;
  });
  const label = quoteLabel({ year, number });
  await logAction(actor, qRef.id, draft.customerName, 'QUOTE', ActionType.QUOTE_CREATED, `creato preventivo ${label}`);
  return label;
};

export const deleteQuote = async (actor: Actor, q: Quote) => {
  await deleteSynced('quotes', q.id);
  await logAction(actor, q.id, q.customerName, 'QUOTE', ActionType.QUOTE_DELETED, `eliminato preventivo ${quoteLabel(q)}`);
};

export const updateQuoteStatus = async (actor: Actor, q: Quote, status: QuoteStatus) => {
  await updateDoc(doc(db, 'quotes', q.id), { status, updatedAt: nowIso() });
  await logAction(actor, q.id, q.customerName, 'QUOTE', ActionType.STATUS_UPDATED, `preventivo ${quoteLabel(q)}: stato ${status}`);
};

/**
 * Trasforma il preventivo in uscita merce e scala le giacenze in un'unica transazione:
 * o va tutto a buon fine, o non cambia nulla.
 */
export const convertQuoteToGoods = async (actor: Actor, q: Quote): Promise<{ goodsId: string; regNum: number }> => {
  const label = quoteLabel(q);
  const goodsRef = doc(collection(db, 'goods'));
  const quoteRef = doc(db, 'quotes', q.id);
  const now = nowIso();

  const toDeduct: Record<string, number> = {};
  q.lines.forEach((l) => {
    if (l.inventoryId) toDeduct[l.inventoryId] = (toDeduct[l.inventoryId] || 0) + (Number(l.quantity) || 0);
  });

  const contact = [q.customerAddress, q.customerEmail, q.customerPhone].filter(Boolean).join(' · ');
  const linesText = q.lines.map((l) => `${l.quantity}× ${l.description}${l.code ? ` (${l.code})` : ''}`).join('\n');
  const notes = [`Da preventivo ${label}`, contact, q.notes ? `Note preventivo: ${q.notes}` : '', linesText].filter(Boolean).join('\n');

  const { regNum, changes } = await runTransaction(db, async (tx) => {
    const fresh = await tx.get(quoteRef);
    if (!fresh.exists()) throw new Error('Preventivo non trovato.');
    if (fresh.data().status === QuoteStatus.CONVERTED) throw new Error('Preventivo già trasformato in uscita.');
    const counter = await tx.get(counterRef('goods'));
    const ids = Object.keys(toDeduct);
    const invSnaps = await Promise.all(ids.map((id) => tx.get(doc(db, 'inventory', id))));

    const next = (counter.exists() ? Number(counter.data().next) : 1) || 1;
    tx.set(counterRef('goods'), { next: next + 1 });

    const changes: string[] = [];
    invSnaps.forEach((s, i) => {
      if (!s.exists()) return;
      const cur = Number(s.data().quantity) || 0;
      const nxt = Math.max(0, cur - toDeduct[ids[i]]);
      tx.update(s.ref, { quantity: nxt, lastUpdated: now });
      changes.push(`${s.data().description || ids[i]} ${cur}→${nxt}`);
    });

    tx.set(goodsRef, clean({
      type: GoodsType.OUTGOING,
      party: q.customerName,
      photos: [],
      documents: [],
      notes,
      quantity: 1,
      registrationNumber: next,
      createdAt: now,
      updatedAt: now,
      createdBy: actor.email,
      createdByName: actor.name,
      status: GoodsStatus.IN_PREPARATION,
      isComplete: false,
      statusHistory: [{ status: GoodsStatus.IN_PREPARATION, updatedAt: now, updatedBy: actor.email, updatedByName: actor.name }],
      lines: q.lines,
      quoteId: q.id,
      quoteLabel: label,
      customerId: q.customerId,
    }));
    tx.update(quoteRef, {
      status: QuoteStatus.CONVERTED,
      convertedGoodsId: goodsRef.id,
      convertedRegistrationNumber: next,
      convertedAt: now,
      updatedAt: now,
    });
    return { regNum: next, changes };
  });

  await logAction(actor, q.id, q.customerName, 'QUOTE', ActionType.QUOTE_CONVERTED, `trasformato preventivo ${label} in uscita N° ${regNum}`);
  await logAction(actor, goodsRef.id, q.customerName, GoodsType.OUTGOING, ActionType.CREATED, `registrato uscita N° ${regNum} da preventivo ${label} (Incompleta)`);
  if (changes.length) {
    await logAction(actor, goodsRef.id, q.customerName, 'INVENTORY', ActionType.INVENTORY_UPDATED, `scarico per uscita N° ${regNum}: ${changes.join(', ')}`);
  }
  return { goodsId: goodsRef.id, regNum };
};

// ---------------------------------------------------------------------------
// Profilo e manutenzione
// ---------------------------------------------------------------------------

export const updateMyProfile = (uid: string, data: { displayName?: string; notifyMuted?: string[]; recentSearches?: string[] }) =>
  updateDoc(doc(db, 'users', uid), clean({ ...data, updatedAt: nowIso() }));

export const setMaintenance = (actor: Actor, isSuspended: boolean) =>
  setDoc(doc(db, 'system_settings', 'maintenance'), {
    isSuspended,
    suspendedAt: isSuspended ? nowIso() : null,
    suspendedBy: actor.email,
    message: "L'applicazione è momentaneamente in pausa per manutenzione. Le attività riprenderanno a breve.",
  }, { merge: true });
