import React, { createContext, lazy, Suspense, useCallback, useContext, useMemo, useState } from 'react';
import type { AssemblyItem, GoodsItem } from '../lib/types';
import Modal from '../components/Modal';
import { useData } from './DataContext';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { useActor } from '../hooks/useActor';
import * as ops from '../lib/ops';
import { GoodsStatus } from '../lib/types';

const GoodsItemEditor = lazy(() => import('../components/GoodsPhotoEditor'));
const AssemblyForm = lazy(() => import('../components/AssemblyForm'));
const InventoryReceivingModal = lazy(() => import('../components/InventoryReceivingModal'));

interface Editors {
  editGoods: (item: GoodsItem) => void;
  receiveGoods: (item: GoodsItem) => void;
  editAssembly: (item: AssemblyItem | null) => void;
  deleteGoods: (item: GoodsItem) => Promise<void>;
}

const EditorsContext = createContext<Editors | null>(null);

/** Finestre di modifica condivise da tutte le pagine. */
export const EditorsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { inventory, suppliers, goods } = useData();
  const { can } = useAuth();
  const { showToast } = useToast();
  const actor = useActor();
  const [goodsItem, setGoodsItem] = useState<GoodsItem | null>(null);
  const [receiving, setReceiving] = useState<GoodsItem | null>(null);
  const [assembly, setAssembly] = useState<AssemblyItem | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  // Navigazione avanti/indietro tra le registrazioni dello stesso tipo, in ordine di numero
  const siblings = useMemo(() => {
    if (!goodsItem) return [];
    return goods.filter((g) => g.type === goodsItem.type).sort((a, b) => {
      const ra = a.registrationNumber ?? -1;
      const rb = b.registrationNumber ?? -1;
      return ra !== rb ? ra - rb : (a.createdAt || '').localeCompare(b.createdAt || '');
    });
  }, [goods, goodsItem]);
  const editIndex = goodsItem ? siblings.findIndex((g) => g.id === goodsItem.id) : -1;
  const prevItem = editIndex > 0 ? siblings[editIndex - 1] : null;
  const nextItem = editIndex !== -1 && editIndex < siblings.length - 1 ? siblings[editIndex + 1] : null;
  const navLabel = (g: GoodsItem | null) => (g ? (g.registrationNumber !== undefined ? `N° ${g.registrationNumber}` : g.party) : undefined);

  const deleteGoods = useCallback(async (item: GoodsItem) => {
    try {
      await ops.deleteGoods(actor, item);
      showToast('Registrazione eliminata.', 'success');
      setGoodsItem(null);
    } catch (e) {
      console.error(e);
      showToast("Errore durante l'eliminazione.", 'error');
    }
  }, [actor, showToast]);

  const value = useMemo<Editors>(() => ({
    editGoods: (item) => {
      if (!can('goods.write')) { showToast('Il tuo ruolo può solo consultare le registrazioni.', 'info'); return; }
      setGoodsItem(item);
    },
    receiveGoods: (item) => setReceiving(item),
    editAssembly: (item) => setAssembly(item),
    deleteGoods,
  }), [can, showToast, deleteGoods]);

  return (
    <EditorsContext.Provider value={value}>
      {children}
      <Suspense fallback={null}>
        {goodsItem && (
          <Modal title="Modifica Registrazione" onClose={() => setGoodsItem(null)}>
            <GoodsItemEditor
              key={goodsItem.id}
              canNavigatePrev={Boolean(prevItem)}
              canNavigateNext={Boolean(nextItem)}
              prevLabel={navLabel(prevItem)}
              nextLabel={navLabel(nextItem)}
              onNavigatePrev={() => prevItem && setGoodsItem(prevItem)}
              onNavigateNext={() => nextItem && setGoodsItem(nextItem)}
              item={goods.find((g) => g.id === goodsItem.id) || goodsItem}
              isSaving={saving}
              onCancel={() => setGoodsItem(null)}
              onDelete={(id) => {
                const it = goods.find((g) => g.id === id) || goodsItem;
                if (can('goods.delete')) deleteGoods(it);
                else showToast('Solo magazzino e amministratori possono eliminare.', 'error');
              }}
              onSave={async (_id, party, photos, notes, quantity, trackingInfo, keptDocuments, newDocumentFiles,
                isComplete, deliveryDeadline, isBoxed, isCustomsRequired, customsDocStatus, isCourierBooked, hasPedals) => {
                setSaving(true);
                try {
                  const ready = await ops.updateGoods(actor, goodsItem, {
                    party, photos, notes, quantity, trackingInfo, keptDocuments, newDocumentFiles,
                    isComplete, deliveryDeadline, isBoxed, isCustomsRequired, customsDocStatus, isCourierBooked, hasPedals,
                  });
                  showToast(ready ? 'Completato e segnato come PRONTO!' : 'Modifiche salvate.', 'success');
                  setGoodsItem(null);
                } catch (e) {
                  console.error(e);
                  showToast('Errore durante la modifica.', 'error');
                } finally {
                  setSaving(false);
                }
              }}
            />
          </Modal>
        )}

        {receiving && (
          <InventoryReceivingModal
            item={receiving}
            allSuppliers={suppliers}
            inventoryItems={inventory}
            onCancel={() => setReceiving(null)}
            onConfirm={async (supplierName, updates, newItems, createSupplier) => {
              try {
                await ops.receiveIntoInventory(actor, supplierName, updates, newItems, createSupplier, inventory);
                await ops.updateGoodsStatus(actor, receiving, GoodsStatus.WAREHOUSED);
                showToast('Inventario aggiornato con successo.', 'success');
                setReceiving(null);
              } catch (e) {
                console.error(e);
                showToast('Errore aggiornamento inventario.', 'error');
              }
            }}
          />
        )}

        {assembly !== undefined && (
          <Modal title={assembly ? 'Modifica Montaggio' : 'Nuovo Montaggio'} onClose={() => setAssembly(undefined)}>
            <AssemblyForm
              item={assembly || undefined}
              isSaving={saving}
              onCancel={() => setAssembly(undefined)}
              onDelete={assembly ? async () => {
                try {
                  await ops.deleteAssembly(actor, assembly);
                  showToast('Montaggio eliminato.', 'success');
                  setAssembly(undefined);
                } catch { showToast('Errore eliminazione.', 'error'); }
              } : undefined}
              onSave={async (data, files) => {
                setSaving(true);
                try {
                  await ops.saveAssembly(actor, data as any, files, assembly);
                  showToast('Montaggio salvato!', 'success');
                  setAssembly(undefined);
                } catch (e) {
                  console.error(e);
                  showToast('Errore salvataggio montaggio.', 'error');
                } finally {
                  setSaving(false);
                }
              }}
            />
          </Modal>
        )}
      </Suspense>
    </EditorsContext.Provider>
  );
};

export const useEditors = (): Editors => {
  const ctx = useContext(EditorsContext);
  if (!ctx) throw new Error('useEditors fuori da EditorsProvider');
  return ctx;
};
