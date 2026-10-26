import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, where, type QuerySnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { getCleanActionVerb } from '../utils/actions';
import {
  AssemblyItem, Customer, GoodsItem, GoodsStatus, HistoryLog, InventoryItem, Quote,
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

const ACTIVE_STATUSES = [GoodsStatus.PENDING_LOAD, GoodsStatus.IN_PREPARATION, GoodsStatus.PENDING_PICKUP];
const RECENT_GOODS = 600;
const RECENT_LOGS = 300;

const toList = <T,>(snap: QuerySnapshot) => snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, user } = useAuth();
  const { showToast } = useToast();
  const [activeGoods, setActiveGoods] = useState<GoodsItem[]>([]);
  const [recentGoods, setRecentGoods] = useState<GoodsItem[]>([]);
  const [logs, setLogs] = useState<HistoryLog[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [assemblies, setAssemblies] = useState<AssemblyItem[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loaded, setLoaded] = useState({ active: false, recent: false });
  const [unreadCount, setUnreadCount] = useState(0);
  const sessionStart = useRef(Date.now());
  const firstLogs = useRef(true);

  useEffect(() => {
    if (!role || !user) return;
    firstLogs.current = true;
    const onErr = (what: string) => (e: unknown) => console.error(`[dati] ${what}:`, e);

    const unsubs = [
      // Pratiche aperte (sempre tutte) + storico recente: veloce anche con anni di dati
      onSnapshot(query(collection(db, 'goods'), where('status', 'in', ACTIVE_STATUSES)), (s) => {
        setActiveGoods(toList<GoodsItem>(s));
        setLoaded((l) => ({ ...l, active: true }));
      }, onErr('goods attive')),
      onSnapshot(query(collection(db, 'goods'), orderBy('createdAt', 'desc'), limit(RECENT_GOODS)), (s) => {
        setRecentGoods(toList<GoodsItem>(s));
        setLoaded((l) => ({ ...l, recent: true }));
      }, onErr('goods recenti')),
      onSnapshot(query(collection(db, 'historyLogs'), orderBy('timestamp', 'desc'), limit(RECENT_LOGS)), (s) => {
        setLogs(toList<HistoryLog>(s));
        if (firstLogs.current) { firstLogs.current = false; return; }
        if (s.metadata.fromCache) return;
        s.docChanges().forEach((c) => {
          if (c.type !== 'added') return;
          const log = c.doc.data() as HistoryLog;
          if (log.user === user.email) return;
          setUnreadCount((n) => n + 1);
          if (new Date(log.timestamp).getTime() >= sessionStart.current - 2000) {
            const who = log.userName || log.user?.split('@')[0] || 'Qualcuno';
            showToast(`${who} ${getCleanActionVerb(log.action, log.itemType, who)} ${log.itemParty}`, 'info');
          }
        });
      }, onErr('storico')),
      onSnapshot(collection(db, 'inventory'), (s) => setInventory(toList<InventoryItem>(s)), onErr('inventario')),
      onSnapshot(collection(db, 'suppliers'), (s) => setSuppliers(s.docs.map((d) => d.id).sort((a, b) => a.localeCompare(b))), onErr('fornitori')),
      onSnapshot(query(collection(db, 'assemblies'), orderBy('createdAt', 'desc')), (s) => setAssemblies(toList<AssemblyItem>(s)), onErr('montaggi')),
      onSnapshot(query(collection(db, 'quotes'), orderBy('createdAt', 'desc')), (s) => setQuotes(toList<Quote>(s)), onErr('preventivi')),
      onSnapshot(query(collection(db, 'customers'), orderBy('name')), (s) => setCustomers(toList<Customer>(s)), onErr('clienti')),
    ];
    return () => unsubs.forEach((u) => u());
  }, [role, user, showToast]);

  const goods = useMemo(() => {
    const map = new Map<string, GoodsItem>();
    recentGoods.forEach((g) => map.set(g.id, g));
    activeGoods.forEach((g) => map.set(g.id, g));
    return Array.from(map.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [activeGoods, recentGoods]);

  const value = useMemo<DataState>(() => ({
    goods, logs, inventory, suppliers, assemblies, quotes, customers,
    loading: !(loaded.active && loaded.recent),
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
