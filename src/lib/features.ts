/**
 * Sezioni attive dell'app. Per riattivarne una basta mettere true e pubblicare:
 * dati e codice restano intatti, sono solo nascoste.
 */
export const FEATURES = {
  quotes: false,      // Preventivi
  assemblies: false,  // Montaggi
  inventory: false,   // Inventario
};

/** Indirizzi delle sezioni spente (se qualcuno li apre torna alla Home). */
export const HIDDEN_PATHS = [
  ...(FEATURES.quotes ? [] : ['/preventivi']),
  ...(FEATURES.assemblies ? [] : ['/montaggi']),
  ...(FEATURES.inventory ? [] : ['/inventario']),
];
