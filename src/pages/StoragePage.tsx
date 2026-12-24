import React, { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { api, deleteFile } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { GoodsStatus, type GoodsItem, type Photo } from '../lib/types';
import Modal from '../components/Modal';

export interface StorageStats {
  bytes: number;
  objects: number;
  checkedAt: string;
  freeBytes: number;
  alertBytes: number;
}

const GB = 1024 ** 3;
const fmtGb = (b: number) => `${(b / GB).toLocaleString('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} GB`;
const OPEN = new Set<string>([GoodsStatus.PENDING_LOAD, GoodsStatus.IN_PREPARATION, GoodsStatus.PENDING_PICKUP]);
const MONTHS = [6, 8, 12, 18, 24];

/** Statistiche dello spazio (documento aggiornato ogni giorno dal server). */
export const useStorageStats = (enabled: boolean) => {
  const [stats, setStats] = useState<StorageStats | null>(null);
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(doc(db, 'system_settings', 'storage'), (s) => setStats((s.data() as StorageStats) || null), () => {});
  }, [enabled]);
  return stats;
};

const isOriginal = (p: Photo) => !!p.src && p.src.startsWith('/files/') && p.src !== p.thumbnailSrc;

/** Pratiche chiuse più vecchie di N mesi con foto a piena risoluzione ancora salvate. */
const eligible = (goods: GoodsItem[], months: number) => {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - months);
  const iso = cutoff.toISOString();
  return goods.filter((g) => !OPEN.has(g.status) && (g.createdAt || '') < iso && (g.photos || []).some(isOriginal));
};

const StoragePage: React.FC = () => {
  const { can } = useAuth();
  const { goods } = useData();
  const { showToast } = useToast();
  const isAdmin = can('users.manage');
  const stats = useStorageStats(isAdmin);
  const [months, setMonths] = useState(12);
  const [confirm, setConfirm] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const list = useMemo(() => eligible(goods, months), [goods, months]);
  const photoCount = useMemo(() => list.reduce((n, g) => n + (g.photos || []).filter(isOriginal).length, 0), [list]);

  if (!isAdmin) return <Navigate to="/" replace />;

  const refresh = async () => {
    setRefreshing(true);
    try { await api('/api/admin/storage-refresh'); } catch (e: any) { showToast(e.message || 'Controllo non riuscito.', 'error'); }
    setRefreshing(false);
  };

  const run = async () => {
    setConfirm(false);
    setProgress({ done: 0, total: list.length });
    let errors = 0;
    const now = new Date().toISOString();
    // A gruppi di 4 pratiche alla volta, per non intasare la connessione
    for (let i = 0; i < list.length; i += 4) {
      await Promise.all(list.slice(i, i + 4).map(async (g) => {
        try {
          const photos = g.photos || [];
          await Promise.all(photos.filter(isOriginal).map((p) => deleteFile(p.src).catch(() => undefined)));
          // Resta la miniatura (piccola) al posto della foto originale; se non c'è, la foto sparisce
          const kept = photos
            .map((p) => (isOriginal(p) ? (p.thumbnailSrc ? { ...p, src: p.thumbnailSrc } : null) : p))
            .filter(Boolean) as Photo[];
          await updateDoc(doc(db, 'goods', g.id), { photos: kept, photosArchivedAt: now, updatedAt: now });
        } catch (e) {
          console.error('pulizia', g.id, e);
          errors++;
        }
      }));
      setProgress({ done: Math.min(i + 4, list.length), total: list.length });
    }
    setProgress(null);
    showToast(errors ? `Fatto, ma ${errors} pratiche non sono state aggiornate: riprova.` : 'Spazio liberato.', errors ? 'error' : 'success');
    refresh();
  };

  const used = stats?.bytes || 0;
  const free = stats?.freeBytes || 10 * GB;
  const pct = Math.min(100, (used / free) * 100);
  const barColor = used >= (stats?.alertBytes || 8 * GB) ? 'bg-amber-500' : 'bg-[#073b4c]';

  return (
    <div className="space-y-5 pb-6 max-w-2xl">
      <h1 className="text-xl font-black uppercase tracking-tight">Spazio e pulizia</h1>

      <section className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">Foto e documenti</p>
            <p className="text-2xl font-black text-slate-900">{stats ? fmtGb(used) : '—'} <span className="text-sm font-bold text-slate-400">su {fmtGb(free)} gratuiti</span></p>
          </div>
          <button onClick={refresh} disabled={refreshing} className="btn-secondary text-xs">{refreshing ? 'Controllo…' : 'Aggiorna ora'}</button>
        </div>
        <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
          <div className={`h-full ${barColor} transition-all`} style={{ width: `${pct}%` }} />
        </div>
        <p className="text-xs text-slate-500">
          {stats ? `${stats.objects.toLocaleString('it-IT')} file · controllato il ${new Date(stats.checkedAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}` : 'Ancora nessun controllo: premi "Aggiorna ora".'}
        </p>
        <p className="text-xs text-slate-500">
          Il controllo è automatico ogni mattina. Sopra gli <strong>8 GB</strong> gli amministratori ricevono una notifica.
          Oltre i 10 GB Cloudflare chiede circa 1,5 centesimi al mese per ogni GB in più. Il database non costa mai: al massimo si ferma fino a mezzanotte.
        </p>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 space-y-4">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">Libera spazio</h2>
          <p className="text-xs text-slate-500 mt-1">
            Elimina le foto <strong>a piena risoluzione</strong> delle pratiche chiuse più vecchie del periodo scelto.
            Restano le miniature, tutte le registrazioni, le note, lo storico e i documenti (DDT, PDF).
          </p>
        </div>
        <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 -mb-2">Foto più vecchie di</p>
        <div className="grid grid-cols-5 gap-2">
          {MONTHS.map((m) => (
            <button key={m} onClick={() => setMonths(m)}
              className={`px-1 py-2.5 rounded-xl text-xs font-black border ${months === m ? 'bg-[#073b4c] text-white border-[#073b4c]' : 'bg-white text-slate-600 border-slate-200'}`}>
              {m} mesi
            </button>
          ))}
        </div>
        <p className="text-sm text-slate-700">
          {photoCount
            ? <>Trovate <strong>{photoCount.toLocaleString('it-IT')} foto</strong> in <strong>{list.length.toLocaleString('it-IT')} pratiche</strong>.</>
            : 'Nessuna foto da eliminare per questo periodo.'}
        </p>
        {progress ? (
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-[#073b4c]" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
            <p className="text-xs text-slate-500">Pulizia in corso: {progress.done} di {progress.total} pratiche. Non chiudere l'app.</p>
          </div>
        ) : (
          <button disabled={!photoCount} onClick={() => setConfirm(true)} className="btn-primary w-full py-3 text-xs font-black uppercase tracking-widest">
            Elimina {photoCount ? `${photoCount} foto` : 'foto'}
          </button>
        )}
      </section>

      {confirm && (
        <Modal title="Eliminare le foto vecchie?" onClose={() => setConfirm(false)}>
          <div className="p-5 space-y-4">
            <p className="text-sm text-slate-600">
              Verranno eliminate <strong>{photoCount} foto a piena risoluzione</strong> di {list.length} pratiche chiuse più vecchie di {months} mesi.
              Nelle pratiche restano le miniature. <strong>Non si può annullare.</strong>
            </p>
            <p className="text-xs text-slate-500">Le foto copiate dalla 3.0 restano comunque anche lì finché non la spegnete.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirm(false)} className="btn-secondary">Annulla</button>
              <button onClick={run} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-bold">Elimina</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default StoragePage;
