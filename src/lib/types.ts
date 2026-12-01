
export enum GoodsType {
  INCOMING = 'INCOMING',
  OUTGOING = 'OUTGOING',
}

export enum GoodsStatus {
  // Stati per merce in entrata
  PENDING_LOAD = 'PENDING_LOAD', // In attesa di carico a magazzino
  WAREHOUSED = 'WAREHOUSED',     // Caricato a magazzino

  // Stati per merce in uscita
  IN_PREPARATION = 'IN_PREPARATION', // In preparazione
  PENDING_PICKUP = 'PENDING_PICKUP', // Pronto per il ritiro
  PICKED_UP = 'PICKED_UP',       // Ritirato dal corriere
}

export interface GoodsStatusUpdate {
  status: GoodsStatus;
  updatedAt: string; // ISO string
  updatedBy: string; // user email
  updatedByName?: string; // user display name
}

export interface Photo {
  src: string; // Firebase Storage URL. Can be a base64 data URL during creation/editing.
  thumbnailSrc: string; // Firebase Storage URL for thumbnail. Can be a base64 data URL during creation/editing.
  quickNotes?: string;
}

export interface Document {
  name: string;
  url: string;
  type: string; // MIME type
}

export interface GoodsItem {
  id: string;
  type: GoodsType;
  party: string; // Fornitore or Vettore/Cliente
  photos: Photo[];
  documents?: Document[];
  notes: string;
  quantity?: number; // Numero Colli
  trackingInfo?: string;
  deliveryDeadline?: string; // Data di evasione prevista (ISO string)
  registrationNumber?: number; // Numero progressivo di registrazione (es. 1, 2, 3...)
  createdAt: string; // ISO string
  updatedAt?: string; // ISO string - Nuova proprietà
  status: GoodsStatus;
  createdBy: string; // user email
  createdByName?: string; // user display name
  statusHistory: GoodsStatusUpdate[];
  isComplete?: boolean; // Se la registrazione è considerata terminata (usato per Outgoing)
  isBoxed?: boolean; // Se il prodotto è inscatolato (per Outgoing)
  isCourierBooked?: boolean; // Se la presa corriere è stata effettuata (per Outgoing)
  hasPedals?: boolean; // Se sono da aggiungere pedali (per Outgoing)
  isBeingPrepared?: boolean; // Sincronizzazione globale preparazione
  preparedBy?: string; // Email di chi sta preparando
  preparedByName?: string; // Nome di chi sta preparando
  isCustomsRequired?: boolean; // Se richiede controllo doganale (es. Svizzera, Extra-UE)
  customsDocStatus?: 'PENDING' | 'READY'; // Stato dei documenti doganali ('PENDING' = Da preparare, 'READY' = Pronti)
  lines?: QuoteLine[]; // Righe articolo (presenti se l'uscita nasce da un preventivo)
  quoteId?: string; // Preventivo di origine
  quoteLabel?: string; // Numero preventivo leggibile (es. 2026/0012)
  customerId?: string; // Cliente in anagrafica (se collegato)
}


// --- NUOVI TIPI PER LA CRONOLOGIA GLOBALE ---

export enum ActionType {
  CREATED = 'CREATED', // Creazione
  STATUS_UPDATED = 'STATUS_UPDATED', // Stato aggiornato
  PHOTOS_EDITED = 'PHOTOS_EDITED', // Foto modificate (aggiunta/rimozione) o note/quantità generali
  PHOTO_NOTES_UPDATED = 'PHOTO_NOTES_UPDATED', // Note rapide su una foto aggiornate
  ITEM_DELETED = 'ITEM_DELETED', // Intera registrazione eliminata
  INVENTORY_UPDATED = 'INVENTORY_UPDATED', // Aggiornamento inventario
  ASSEMBLY_CREATED = 'ASSEMBLY_CREATED',
  ASSEMBLY_UPDATED = 'ASSEMBLY_UPDATED',
  ASSEMBLY_DELETED = 'ASSEMBLY_DELETED',
  QUOTE_CREATED = 'QUOTE_CREATED',
  QUOTE_UPDATED = 'QUOTE_UPDATED',
  QUOTE_DELETED = 'QUOTE_DELETED',
  QUOTE_CONVERTED = 'QUOTE_CONVERTED',
  CUSTOMER_CREATED = 'CUSTOMER_CREATED',
  CUSTOMER_UPDATED = 'CUSTOMER_UPDATED',
  CUSTOMER_DELETED = 'CUSTOMER_DELETED',
}

export type LogItemType = GoodsType | 'INVENTORY' | 'ASSEMBLY' | 'QUOTE' | 'CUSTOMER';

export interface HistoryLog {
  id: string;
  itemId: string;
  itemParty: string;
  itemType: LogItemType;
  action: ActionType;
  user: string;
  userName?: string; // user display name
  timestamp: string; // ISO string
  details: string;
}

// --- NUOVI TIPI PER INVENTARIO ---

export interface InventoryItem {
  id: string;
  code: string;       // Codice a barre o codice prodotto univoco
  description: string;
  supplier: string;
  quantity: number;
  lastUpdated: string; // ISO String
  purchasePrice?: number; // Prezzo di acquisto
  sellingPrice?: number;  // Prezzo di vendita (consigliato/medio EU)
  lastPriceCheck?: string; // Data dell'ultimo controllo prezzi automatico
}

// --- NUOVI TIPI PER ELENCO MONTAGGI ---

export enum AssemblyStatus {
  READY = 'READY',               // In coda montaggio
  WAITING_PARTS = 'WAITING_PARTS', // Attesa componenti
  IN_PROGRESS = 'IN_PROGRESS',   // In montaggio
  COMPLETED = 'COMPLETED',       // Completata (Pronta vendita)
  DELIVERED = 'DELIVERED',       // Consegnata al cliente
}

export enum AssemblyDeliveryMethod {
  PICKUP = 'PICKUP',     // Ritiro in negozio
  SHIPPING = 'SHIPPING', // Spedizione
}

export interface AssemblyItem {
  id: string;
  customerOrOrder: string;
  contact?: string;
  bikeBrandModel: string;
  size: string;
  operator: string;
  retuilService: boolean;
  retulDate?: string; // Nuova proprietà per la data del servizio Retül
  deliveryMethod: AssemblyDeliveryMethod;
  shippingDeadline?: string; // Nuova proprietà per la scadenza spedizione (10gg lavorativi)
  seller: string;
  location: string;
  status: AssemblyStatus;
  notes: string;
  photos?: Photo[];
  documents?: Document[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  createdByName?: string; // user display name
}

// --- PREVENTIVI ---

export enum QuoteStatus {
  DRAFT = 'DRAFT',         // Bozza
  SENT = 'SENT',           // Inviato al cliente
  ACCEPTED = 'ACCEPTED',   // Accettato
  REJECTED = 'REJECTED',   // Rifiutato / scaduto
  CONVERTED = 'CONVERTED', // Trasformato in uscita merce
}

export interface QuoteLine {
  inventoryId?: string; // Articolo di inventario collegato (per lo scarico giacenza)
  code?: string;
  description: string;
  quantity: number;
  unitPrice: number;    // Prezzo unitario (IVA inclusa o esclusa secondo pricesIncludeVat)
  discountPct?: number; // Sconto % sulla riga
}

export interface Quote {
  id: string;
  customerId?: string;      // Cliente in anagrafica (se collegato)
  year: number;
  number: number;           // Progressivo per anno
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerTaxId?: string;   // P.IVA o Codice Fiscale
  lines: QuoteLine[];
  shippingCost?: number;
  vatRate: number;          // es. 22
  pricesIncludeVat: boolean;
  notes?: string;
  validUntil?: string;      // ISO date
  status: QuoteStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  createdByName?: string;
  convertedGoodsId?: string;
  convertedRegistrationNumber?: number;
  convertedAt?: string;
}

// --- CLIENTI ---

export interface Customer {
  id: string;
  name: string;            // Nome e cognome o ragione sociale
  email?: string;
  phone?: string;
  address?: string;        // Via e numero
  zip?: string;
  city?: string;
  province?: string;
  country?: string;        // Default "Italia"
  taxId?: string;          // P.IVA o codice fiscale
  notes?: string;
  searchKey: string;       // Testo minuscolo per la ricerca
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

// --- UTENTI E RUOLI ---

export type UserRole = 'admin' | 'magazzino' | 'banco';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Amministratore',
  magazzino: 'Magazzino',
  banco: 'Banco / Vendita',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: 'Accesso completo, gestione utenti e manutenzione',
  magazzino: 'Entrate, uscite, inventario, montaggi; trasforma i preventivi in uscite',
  banco: 'Preventivi, clienti e montaggi; consulta magazzino e spedizioni',
};

export type NotifyCategory = 'INCOMING' | 'OUTGOING' | 'INVENTORY' | 'ASSEMBLY' | 'QUOTE';

export const NOTIFY_CATEGORY_LABELS: Record<NotifyCategory, string> = {
  INCOMING: 'Entrate merce',
  OUTGOING: 'Uscite merce',
  INVENTORY: 'Inventario',
  ASSEMBLY: 'Montaggi',
  QUOTE: 'Preventivi',
};

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  notifyMuted?: NotifyCategory[]; // Categorie di cui NON ricevere notifiche push
  recentSearches?: string[];      // Ultime ricerche (sincronizzate tra i dispositivi)
  createdAt?: string;
  updatedAt?: string;
}

export interface OnlineUser {
  uid: string;
  email: string;
  displayName: string;
  lastSeen: number;
  online: boolean;
}
