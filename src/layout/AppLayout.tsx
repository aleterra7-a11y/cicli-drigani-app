import React, { Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { useActor } from '../hooks/useActor';
import { setMaintenance, updateMyProfile } from '../lib/ops';
import { usePresence } from '../hooks/usePresence';
import { GoodsType, ROLE_LABELS, type HistoryLog } from '../lib/types';
import { ArchiveIcon, BoxIcon, LogoIcon, BellIcon, UserIcon, ArrowLeftIcon, WrenchIcon, HistoryIcon } from '../components/Icons';
import { HomeIcon, OutIcon, InIcon, QuoteIcon, MoreIcon, UsersIcon, ContactIcon } from '../components/NavIcons';
import NotificationPanel from '../components/NotificationPanel';
import NotificationManager from '../components/NotificationManager';
import SearchBar from '../components/SearchBar';
import MaintenanceScreen from '../components/MaintenanceScreen';
import Skeleton from '../components/Skeleton';
import Modal from '../components/Modal';
import { HIDDEN_PATHS } from '../lib/features';
import { useStorageStats } from '../pages/StoragePage';

const visible = <T extends { to: string }>(list: T[]) => list.filter((l) => !HIDDEN_PATHS.includes(l.to));

const PRIMARY_TABS: { to: string; label: string; icon: React.FC<{ className?: string }>; end?: boolean }[] = visible([
  { to: '/', label: 'Home', icon: HomeIcon, end: true },
  { to: '/uscite', label: 'Uscite', icon: OutIcon },
  { to: '/entrate', label: 'Entrate', icon: InIcon },
  { to: '/preventivi', label: 'Preventivi', icon: QuoteIcon },
  { to: '/storico', label: 'Storico', icon: HistoryIcon },
]).slice(0, 4);

const MORE_LINKS = visible([
  { to: '/inventario', label: 'Inventario', icon: BoxIcon },
  { to: '/montaggi', label: 'Montaggi', icon: WrenchIcon },
  { to: '/clienti', label: 'Clienti', icon: ContactIcon },
  { to: '/storico', label: 'Storico attività', icon: HistoryIcon },
  { to: '/profilo', label: 'Profilo e notifiche', icon: UserIcon },
]).filter((l) => !PRIMARY_TABS.some((t) => t.to === l.to));

export const logPath = (log: HistoryLog) => {
  const path = logPathRaw(log);
  return HIDDEN_PATHS.some((h) => path.startsWith(h)) ? '/' : path;
};
const logPathRaw = (log: HistoryLog) => {
  if (log.itemType === 'QUOTE') return '/preventivi';
  if (log.itemType === 'CUSTOMER') return '/clienti';
  if (log.itemType === 'ASSEMBLY') return '/montaggi';
  if (log.itemType === 'INVENTORY') return '/inventario';
  return `${log.itemType === GoodsType.INCOMING ? '/entrate' : '/uscite'}?item=${log.itemId}`;
};

const AppLayout: React.FC = () => {
  const { user, profile, role, displayName, logout, can } = useAuth();
  const { logs, unreadCount, resetUnread } = useData();
  const { showToast } = useToast();
  const actor = useActor();
  const navigate = useNavigate();
  const location = useLocation();
  const [panelOpen, setPanelOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [maintenance, setMaintenanceState] = useState<{ on: boolean; message?: string }>({ on: false });
  const [confirmMaintenance, setConfirmMaintenance] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const onlineUsers = usePresence(user?.uid, user?.email || '', displayName);
  const recentSearches = profile?.recentSearches || [];
  const saveRecentSearches = (list: string[]) => {
    if (user) updateMyProfile(user.uid, { recentSearches: list.slice(0, 5) }).catch(() => {});
  };
  const runSearch = (q: string) => {
    const term = q.trim();
    if (!term) return;
    saveRecentSearches([term, ...recentSearches.filter((x) => x.toLowerCase() !== term.toLowerCase())]);
    navigate(`/cerca?q=${encodeURIComponent(term)}`);
  };
  const OnlineList = () => (
    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
      <p className="text-[10px] uppercase font-black text-slate-600 tracking-wider mb-2 flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Online ora ({onlineUsers.length || 1})
      </p>
      <ul className="space-y-1 max-h-36 overflow-y-auto">
        {onlineUsers.map((u) => (
          <li key={u.uid} className="flex items-center gap-2 text-xs">
            <span className="w-6 h-6 rounded-full bg-white border border-slate-200 flex items-center justify-center text-[10px] font-black text-slate-500">
              {(u.displayName || u.email).charAt(0).toUpperCase()}
            </span>
            <span className="font-semibold text-slate-700 truncate">{u.displayName}</span>
            {u.uid === user?.uid && <span className="text-[9px] font-bold text-slate-400 uppercase">tu</span>}
          </li>
        ))}
      </ul>
    </div>
  );
  const bellRef = useRef<HTMLDivElement>(null);

  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Controlla aggiornamenti ogni ora (l'app installata resta aperta a lungo)
      if (reg) setInterval(() => reg.update(), 60 * 60 * 1000);
    },
  });

  useEffect(() => onSnapshot(doc(db, 'system_settings', 'maintenance'), (s) => {
    setMaintenanceState({ on: !!s.data()?.isSuspended, message: s.data()?.message });
  }, () => {}), []);

  useEffect(() => { setMoreOpen(false); setMenuOpen(false); setPanelOpen(false); window.scrollTo(0, 0); }, [location.pathname]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setPanelOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  if (maintenance.on && role !== 'admin') {
    return <MaintenanceScreen userEmail={user?.email || ''} onLogout={logout} customMessage={maintenance.message} />;
  }

  const isHome = location.pathname === '/';
  const moreLinks = can('users.manage')
    ? [...MORE_LINKS, { to: '/utenti', label: 'Utenti e ruoli', icon: UsersIcon }, { to: '/spazio', label: 'Spazio e pulizia', icon: ArchiveIcon }]
    : MORE_LINKS;
  const storage = useStorageStats(can('users.manage'));
  const storageAlert = !!storage && storage.bytes >= storage.alertBytes;
  // Logo (e tab Home): porta alla Home e in cima alla pagina
  const goHomeTop = (e: React.MouseEvent) => {
    if (location.pathname === '/') {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    }
  };
  const toggleMaintenance = async (on: boolean) => {
    try {
      await setMaintenance(actor, on);
      showToast(on ? 'Servizio sospeso per gli altri utenti.' : 'Servizio riattivato.', on ? 'info' : 'success');
    } catch { showToast('Errore modifica manutenzione.', 'error'); }
    setConfirmMaintenance(false);
  };

  return (
    <div className="min-h-[100dvh] bg-slate-100 text-slate-900 pb-[calc(env(safe-area-inset-bottom)+5rem)] sm:pb-10">
      <div className="sticky top-0 z-40 bg-slate-900 pt-safe mb-5">
      {role === 'admin' && maintenance.on && (
        <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold flex items-center justify-between gap-3">
          <span>MANUTENZIONE ATTIVA: gli altri utenti vedono la schermata di blocco.</span>
          <button onClick={() => toggleMaintenance(false)} className="px-3 py-1 bg-slate-950 text-white rounded-lg uppercase">Riattiva</button>
        </div>
      )}

      {storageAlert && (
        <NavLink to="/spazio" className="block bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold">
          Spazio foto quasi pieno: {(storage!.bytes / 1024 ** 3).toFixed(1)} GB su 10 GB gratuiti → tocca qui per liberarne
        </NavLink>
      )}

      {needRefresh && (
        <div className="bg-[#073b4c] text-white px-4 py-2.5 text-sm flex items-center justify-between gap-3">
          <span className="font-semibold">È disponibile una nuova versione dell'app.</span>
          <button onClick={() => updateServiceWorker(true)} className="px-3 py-1.5 bg-white text-slate-900 rounded-lg text-xs font-black uppercase">Aggiorna</button>
        </div>
      )}

      <header className="header-dark bg-slate-900 text-white">
        {/* relative: la ricerca aperta e i pannelli si posizionano su questa riga, non sulla zona dell'orologio */}
        <div className="relative max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {!isHome && (
              <button onClick={() => navigate(-1)} className="p-2 -ml-1 rounded-xl header-btn" aria-label="Indietro">
                <ArrowLeftIcon className="w-5 h-5" />
              </button>
            )}
            <NavLink to="/" onClick={goHomeTop} className="flex items-center gap-2.5 min-w-0 active:opacity-70" aria-label="Torna alla Home">
              <span className="bg-white text-slate-900 p-1 rounded-lg shadow-sm shrink-0"><LogoIcon className="w-7 h-7" strokeWidth={1.3} /></span>
              <span className="text-lg font-black tracking-tight uppercase truncate">Cicli Drigani</span>
            </NavLink>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <SearchBar
              onSearch={runSearch}
              onClear={() => navigate('/')}
              recentSearches={recentSearches}
              onRemoveRecentSearch={(t) => saveRecentSearches(recentSearches.filter((x) => x !== t))}
              onClearRecentSearches={() => saveRecentSearches([])}
            />
            <NotificationManager />
            <div className="sm:relative" ref={bellRef}>
              <button
                onClick={() => { setPanelOpen((o) => !o); resetUnread(); }}
                className="p-2 rounded-xl header-btn relative"
                aria-label="Attività recenti"
              >
                <BellIcon className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold ring-2 ring-slate-900">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {panelOpen && (
                <NotificationPanel logs={logs} onClose={() => setPanelOpen(false)}
                  onNotificationClick={(log) => { setPanelOpen(false); navigate(logPath(log)); }} />
              )}
            </div>
            <div className="relative hidden sm:block" ref={menuRef}>
              <button onClick={() => setMenuOpen((o) => !o)} className="px-2.5 py-2 rounded-xl header-btn flex items-center gap-1.5" aria-label="Menu utente"
                title={`${onlineUsers.length || 1} online`}>
                <UserIcon className="w-5 h-5" />
                <span className="flex items-center gap-1 bg-emerald-400/15 text-emerald-300 border border-emerald-400/30 px-1.5 py-0.5 rounded-full text-[10px] font-black">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{onlineUsers.length || 1}
                </span>
              </button>
              {menuOpen && (
                <div className="absolute top-full right-0 mt-2 w-64 bg-white text-slate-900 border border-slate-200 py-2 rounded-xl shadow-xl z-50">
                  <div className="px-4 py-2 border-b border-slate-100 mb-1">
                    <p className="font-bold text-sm truncate">{displayName}</p>
                    <p className="text-[11px] text-slate-400 truncate">{user?.email} · {role ? ROLE_LABELS[role] : ''}</p>
                  </div>
                  <OnlineList />
                  {moreLinks.map((l) => (
                    <NavLink key={l.to} to={l.to} className="block px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">{l.label}</NavLink>
                  ))}
                  {can('system.maintenance') && (
                    <button onClick={() => (maintenance.on ? toggleMaintenance(false) : setConfirmMaintenance(true))}
                      className="w-full text-left px-4 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-50">
                      {maintenance.on ? 'Riattiva servizio' : 'Sospendi servizio (manutenzione)'}
                    </button>
                  )}
                  <button onClick={logout} className="w-full text-left px-4 py-2 text-sm font-black text-red-600 hover:bg-red-50 uppercase tracking-wider">Esci</button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Navigazione desktop */}
        <nav className="hidden sm:block max-w-7xl mx-auto px-4 pb-2 -mt-1 overflow-x-auto">
          <div className="flex gap-1">
            {[...PRIMARY_TABS, ...MORE_LINKS.slice(0, 4)].map((t) => (
              <NavLink key={t.to} to={t.to} end={'end' in t ? !!(t as any).end : false}
                className={({ isActive }) => `px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider whitespace-nowrap transition-colors ${
                  isActive ? 'bg-white text-slate-900' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}>
                {t.label}
              </NavLink>
            ))}
          </div>
        </nav>
      </header>
      </div>

      <main className="px-4 max-w-7xl mx-auto">
        <Suspense fallback={<div className="py-6"><Skeleton count={3} type="card" /></div>}>
          <Outlet />
        </Suspense>
      </main>

      {/* Barra in basso su telefono, come un'app nativa */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5">
          {PRIMARY_TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} onClick={t.to === '/' ? goHomeTop : undefined}
              className={({ isActive }) => `relative flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold ${isActive ? 'text-[#073b4c] before:absolute before:top-0 before:inset-x-[30%] before:h-[3px] before:rounded-b before:bg-[#073b4c]' : 'text-slate-400'}`}>
              <t.icon className="w-6 h-6" />
              {t.label}
            </NavLink>
          ))}
          <button onClick={() => setMoreOpen(true)} className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold ${moreOpen ? 'text-[#073b4c]' : 'text-slate-400'}`}>
            <MoreIcon className="w-6 h-6" />
            Altro
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div className="sm:hidden fixed inset-0 z-50 bg-black/40" onClick={() => setMoreOpen(false)}>
          <div className="absolute bottom-0 inset-x-0 bg-white rounded-t-3xl p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-4" />
            <div className="flex items-center gap-3 px-2 pb-3 mb-2 border-b border-slate-100">
              <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center font-black text-slate-500">{displayName.charAt(0).toUpperCase()}</div>
              <div className="min-w-0">
                <p className="font-bold truncate">{displayName}</p>
                <p className="text-xs text-slate-400 truncate">{profile?.email} · {role ? ROLE_LABELS[role] : ''}</p>
              </div>
            </div>
            <div className="-mx-4 mb-3"><OnlineList /></div>
            <div className="grid grid-cols-3 gap-2">
              {moreLinks.map((l) => (
                <NavLink key={l.to} to={l.to} className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-slate-50 border border-slate-100 text-[11px] font-bold text-slate-700 text-center">
                  <l.icon className="w-6 h-6" />
                  {l.label}
                </NavLink>
              ))}
            </div>
            {can('system.maintenance') && (
              <button onClick={() => (maintenance.on ? toggleMaintenance(false) : setConfirmMaintenance(true))}
                className="w-full mt-3 py-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-black uppercase tracking-wider">
                {maintenance.on ? 'Riattiva servizio' : 'Sospendi servizio'}
              </button>
            )}
            <button onClick={logout} className="w-full mt-3 py-3 rounded-xl text-red-600 text-xs font-black uppercase tracking-widest">Esci</button>
          </div>
        </div>
      )}

      {confirmMaintenance && (
        <Modal title="Sospendere il servizio?" onClose={() => setConfirmMaintenance(false)}>
          <div className="p-5 space-y-4">
            <p className="text-sm text-slate-600">Tutti gli utenti non amministratori vedranno la schermata di manutenzione finché non riattivi il servizio. I dati restano al sicuro.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmMaintenance(false)} className="btn-secondary">Annulla</button>
              <button onClick={() => toggleMaintenance(true)} className="px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-bold">Sospendi</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default AppLayout;
