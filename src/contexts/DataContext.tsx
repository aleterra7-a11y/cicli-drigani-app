import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy } from 'firebase/firestore';
import { syncCollection, syncDeletions, type SyncHandle } from '../lib/sync';
import { FEATURES } from '../lib/features';
import { db } from '../lib/firebase';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { getCleanActionVerb } from '../utils/actions';
import {
  AssemblyItem, Customer, GoodsItem, HistoryLog, InventoryItem, Quote,
} from '../lib/types';

interface DataState {
  goods: GoodsItem[];
  logs: HistoryLog[];
  inventory: InventoryItem[];
  suppliers: string[];
  assemblies: AssemblyItem[];
  quotes: Quote[];
  customers: Customer[];
  loading: boolean;
  unreadCount: number;
  resetUnread: () => void;
}

export const DataContext = createContext<DataState | null>(null);

const MAX_LOGS = 500;
const byDesc = (field: string) => (a: any, b: any) => String(b[field] || '').localeCompare(String(a[field] || ''));

/**
 * Dati condivisi. Le collezioni grandi usano la sincronizzazione "a delta"
 * (lib/sync.ts): all'apertura si leggono dal server solo i documenti cambiati,
 * così il piano gratuito di Firestore basta anche con migliaia di articoli.
 */
export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, user } = useAuth();
  const { showToast } = useToast();
  const [goods, setGoods] = useState<GoodsItem[]>([]);
  const [logs, setLogs] = useState<HistoryLog[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [assemblies, setAssemblies] = useState<AssemblyItem[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const sessionStart = useRef(Date.now());

  useEffect(() => {
    if (!role || !user) return;
    const onErr = (what: string) => (e: unknown) => console.error(`[dati] ${what}:`, e);

    const handles: Record<string, SyncHandle> = {
      goods: syncCollection<GoodsItem>({
        name: 'goods', field: 'updatedAt',
        onChange: (items) => { setGoods(items.sort(byDesc('createdAt'))); setLoaded(true); },
        onError: onErr('registrazioni'),
      }),
      historyLogs: syncCollection<HistoryLog>({
        name: 'historyLogs', field: 'timestamp',
        initial: [orderBy('timestamp', 'desc'), limit(300)], initialLimit: 300,
        onChange: (items) => setLogs(items.sort(byDesc('timestamp')).slice(0, MAX_LOGS)),
        onAdded: (log) => {
          if (log.user === user.email) return;
          if (new Date(log.timestamp).getTime() < sessionStart.current - 2000) return;
          setUnreadCount((n) => n + 1);
          const who = log.userName || log.user?.split('@')[0] || 'Qualcuno';
          showToast(`${who} ${getCleanActionVerb(log.action, log.itemType, who)} ${log.itemParty}`, 'info');
        },
        onError: onErr('storico'),
      }),
      ...(FEATURES.inventory ? {
        inventory: syncCollection<InventoryItem>({
          name: 'inventory', field: 'lastUpdated', onChange: setInventory, onError: onErr('inventario'),
        }),
      } : {}),
      ...(FEATURES.assemblies ? {
        assemblies: syncCollection<AssemblyItem>({
          name: 'assemblies', field: 'updatedAt',
          onChange: (items) => setAssemblies(items.sort(byDesc('createdAt'))), onError: onErr('montaggi'),
        }),
      } : {}),
      ...(FEATURES.quotes ? {
        quotes: syncCollection<Quote>({
          name: 'quotes', field: 'updatedAt',
          onChange: (items) => setQuotes(items.sort(byDesc('createdAt'))), onError: onErr('preventivi'),
        }),
      } : {}),
      customers: syncCollection<Customer>({
        name: 'customers', field: 'updatedAt',
        onChange: (items) => setCustomers(items.sort((a, b) => (a.name || '').localeCompare(b.name || ''))), onError: onErr('clienti'),
      }),
    };
    const unsubs = [
      syncDeletions(handles, onErr('eliminazioni')),
      // Pochi documenti: ascolto normale
      onSnapshot(collection(db, 'suppliers'), (s) => setSuppliers(s.docs.map((d) => d.id).sort((a, b) => a.localeCompare(b))), onErr('fornitori')),
    ];
    return () => {
      Object.values(handles).forEach((h) => h.stop());
      unsubs.forEach((u) => u());
    };
  }, [role, user, showToast]);

  const value = useMemo<DataState>(() => ({
    goods, logs, inventory, suppliers, assemblies, quotes, customers,
    loading: !loaded,
    unreadCount,
    resetUnread: () => setUnreadCount(0),
  }), [goods, logs, inventory, suppliers, assemblies, quotes, customers, loaded, unreadCount]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

export const useData = (): DataState => {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData fuori da DataProvider');
  return ctx;
};
