import React, { lazy } from 'react';
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { DataProvider } from './contexts/DataContext';
import { EditorsProvider } from './contexts/EditorsContext';
import { ShareProvider } from './contexts/ShareContext';
import AppLayout from './layout/AppLayout';
import Login from './components/Login';
import Skeleton from './components/Skeleton';
import { GoodsType } from './lib/types';
import DashboardPage from './pages/DashboardPage';
import { api } from './lib/api';
import { FEATURES } from './lib/features';

// Pagine secondarie caricate solo quando servono: apertura più veloce su telefono
const GoodsListPage = lazy(() => import('./pages/GoodsListPage'));
const GoodsFormPage = lazy(() => import('./pages/GoodsFormPage'));
const InventoryPage = lazy(() => import('./pages/InventoryPage'));
const AssembliesPage = lazy(() => import('./pages/AssembliesPage'));
const QuotesPage = lazy(() => import('./pages/QuotesPage'));
const CustomersPage = lazy(() => import('./pages/CustomersPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const StoragePage = lazy(() => import('./pages/StoragePage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));

export const routes = [
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'entrate', element: <GoodsListPage type={GoodsType.INCOMING} /> },
      { path: 'entrate/nuova', element: <GoodsFormPage type={GoodsType.INCOMING} /> },
      { path: 'uscite', element: <GoodsListPage type={GoodsType.OUTGOING} /> },
      { path: 'uscite/nuova', element: <GoodsFormPage type={GoodsType.OUTGOING} /> },
      { path: 'inventario', element: FEATURES.inventory ? <InventoryPage /> : <Navigate to="/" replace /> },
      { path: 'montaggi', element: FEATURES.assemblies ? <AssembliesPage /> : <Navigate to="/" replace /> },
      { path: 'preventivi', element: FEATURES.quotes ? <QuotesPage /> : <Navigate to="/" replace /> },
      { path: 'clienti', element: <CustomersPage /> },
      { path: 'storico', element: <HistoryPage /> },
      { path: 'cerca', element: <SearchPage /> },
      { path: 'utenti', element: <UsersPage /> },
      { path: 'spazio', element: <StoragePage /> },
      { path: 'profilo', element: <ProfilePage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];
const router = createBrowserRouter(routes);

const PendingScreen: React.FC = () => {
  const { user, logout } = useAuth();
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const claim = async () => {
    setBusy(true); setMsg('');
    try {
      await api('/api/claim-admin');
      await user?.getIdToken(true);
      window.location.reload();
    } catch (e: any) {
      setMsg(e?.message || 'Non autorizzato.');
    } finally { setBusy(false); }
  };
  return (
    <div className="min-h-[100dvh] flex items-center justify-center p-6 bg-slate-50">
      <div className="max-w-sm text-center bg-white border border-slate-200 rounded-2xl p-7 shadow-sm">
        <h1 className="text-lg font-black uppercase tracking-tight mb-2">Account non abilitato</h1>
        <p className="text-sm text-slate-600 mb-6">
          {user?.email} non ha ancora un ruolo assegnato, oppure è stato disattivato. Chiedi a un amministratore di abilitarlo dalla pagina Utenti.
        </p>
        <button onClick={logout} className="btn-secondary w-full">Esci</button>
        <button onClick={claim} disabled={busy} className="mt-4 text-[11px] font-bold text-slate-400 hover:text-slate-700">
          {busy ? 'Verifica…' : 'Primo avvio? Attiva come amministratore'}
        </button>
        {msg && <p className="text-xs text-rose-600 mt-2">{msg}</p>}
      </div>
    </div>
  );
};

const Gate: React.FC = () => {
  const { user, loading, pending } = useAuth();
  if (loading) return <div className="p-6 max-w-3xl mx-auto"><Skeleton count={4} type="card" /></div>;
  if (!user) return <Login />;
  if (pending) return <PendingScreen />;
  return (
    <DataProvider>
      <ShareProvider>
      <EditorsProvider>
        <RouterProvider router={router} />
      </EditorsProvider>
      </ShareProvider>
    </DataProvider>
  );
};

const App: React.FC = () => (
  <ToastProvider>
    <AuthProvider>
      <Gate />
    </AuthProvider>
  </ToastProvider>
);

export default App;
