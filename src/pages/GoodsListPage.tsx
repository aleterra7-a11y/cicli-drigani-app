import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FEATURES } from '../lib/features';
import { Link, useSearchParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import HistoryList from '../components/HistoryList';
import { GoodsItem, GoodsStatus, GoodsType } from '../lib/types';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { useEditors } from '../contexts/EditorsContext';
import { useToast } from '../contexts/ToastContext';
import { useActor } from '../hooks/useActor';
import { PlusIcon } from '../components/Icons';
import * as ops from '../lib/ops';

const GoodsListPage: React.FC<{ type: GoodsType }> = ({ type }) => {
  const { goods, logs, loading } = useData();
  const { can } = useAuth();
  const { editGoods, receiveGoods } = useEditors();
  const { showToast } = useToast();
  const actor = useActor();
  const [params, setParams] = useSearchParams();
  const focusId = params.get('item');
  const filter = (params.get('stato') as GoodsStatus | null) || 'ALL';
  const [extra, setExtra] = useState<GoodsItem | null>(null);

  // Link da notifica a una registrazione vecchia (non tra quelle caricate): la recuperiamo apposta
  useEffect(() => {
    if (!focusId || loading || goods.some((g) => g.id === focusId)) return;
    getDoc(doc(db, 'goods', focusId)).then((s) => {
      if (s.exists()) setExtra({ id: s.id, ...s.data() } as GoodsItem);
      else showToast('La registrazione non esiste più.', 'info');
    });
  }, [focusId, loading, goods, showToast]);

  const items = useMemo(() => (extra && !goods.some((g) => g.id === extra.id) ? [extra, ...goods] : goods), [goods, extra]);
  const clearFocus = useCallback(() => {
    setParams((p) => { p.delete('item'); return p; }, { replace: true });
  }, [setParams]);

  const isIn = type === GoodsType.INCOMING;
  return (
    <>
      {can('goods.write') && (
        <div className="flex justify-end mb-3">
          <Link to={isIn ? '/entrate/nuova' : '/uscite/nuova'}
            className="btn-primary inline-flex items-center gap-2 py-2.5 px-5 text-xs font-black tracking-widest uppercase">
            <PlusIcon className="w-4 h-4" /> {isIn ? 'Nuova entrata' : 'Nuova uscita'}
          </Link>
        </div>
      )}
      <HistoryList
        items={items}
        type={type}
        logs={logs}
        itemIdToFocus={focusId}
        onFocusHandled={clearFocus}
        initialFilterStatus={filter}
        onEdit={editGoods}
        onPromoteToInventory={FEATURES.inventory && can('inventory.write') ? receiveGoods : undefined}
        onUpdateStatus={async (id, status) => {
          const item = items.find((g) => g.id === id);
          if (!item) return;
          if (!can('goods.write')) { showToast('Il tuo ruolo non può cambiare lo stato.', 'error'); return; }
          try { await ops.updateGoodsStatus(actor, item, status); showToast('Stato aggiornato.', 'success'); }
          catch { showToast('Errore aggiornamento stato.', 'error'); }
        }}
        onBulkUpdateStatus={can('goods.write') ? async (ids, status) => {
          try {
            await ops.bulkUpdateGoodsStatus(actor, items.filter((g) => ids.includes(g.id)), status);
            showToast(`${ids.length} registrazioni aggiornate.`, 'success');
          } catch { showToast("Errore durante l'aggiornamento di gruppo.", 'error'); }
        } : undefined}
        onUpdatePhotoQuickNotes={async (id, index, notes) => {
          const item = items.find((g) => g.id === id);
          if (!item) return;
          try { await ops.updatePhotoNotes(actor, item, index, notes); showToast('Nota salvata.', 'success'); }
          catch { showToast('Errore salvataggio nota.', 'error'); }
        }}
      />
    </>
  );
};

export default GoodsListPage;
