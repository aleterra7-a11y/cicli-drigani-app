import React, { useMemo } from 'react';
import Inventory from '../components/Inventory';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useActor } from '../hooks/useActor';
import { ActionType } from '../lib/types';
import * as ops from '../lib/ops';

const InventoryPage: React.FC = () => {
  const { inventory, suppliers, logs } = useData();
  const { can } = useAuth();
  const { showToast } = useToast();
  const actor = useActor();
  const canWrite = can('inventory.write');
  const guard = <T extends any[]>(fn: (...a: T) => Promise<void>) => async (...a: T) => {
    if (!canWrite) { showToast('Il tuo ruolo può solo consultare l\'inventario.', 'info'); return; }
    await fn(...a);
  };
  const priceAlerts = useMemo(() => logs.filter((l) => l.itemType === 'INVENTORY' && l.action === ActionType.INVENTORY_UPDATED && l.details?.includes('Prezzo aggiornato da IA')), [logs]);
  const find = (id: string) => inventory.find((i) => i.id === id);

  return (
    <Inventory
      items={inventory}
      allSuppliers={suppliers}
      priceAlerts={priceAlerts}
      canWrite={canWrite}
      onUpdateQuantity={guard(async (id, q) => {
        const it = find(id); if (!it) return;
        try { await ops.setInventoryQuantity(actor, it, q); } catch { showToast('Errore aggiornamento giacenza.', 'error'); }
      })}
      onImportCSV={guard(async (csv, supplier) => {
        try { const n = await ops.importInventoryCsv(csv, supplier); showToast(`${n} articoli importati.`, 'success'); }
        catch { showToast('Errore import.', 'error'); }
      })}
      onAddItem={guard(async (data) => {
        try { await ops.addInventoryItem(actor, data); showToast('Articolo aggiunto!', 'success'); } catch { showToast('Errore.', 'error'); }
      })}
      onAddSupplier={guard(async (name) => {
        try { await ops.addSupplier(name); showToast(`Fornitore ${name} aggiunto.`, 'success'); } catch { showToast('Errore aggiunta fornitore.', 'error'); }
      })}
      onDeleteItem={guard(async (id) => {
        const it = find(id); if (!it) return;
        try { await ops.deleteInventoryItem(actor, it); showToast('Articolo eliminato.', 'success'); } catch { showToast('Errore eliminazione.', 'error'); }
      })}
      onUpdateItem={guard(async (id, data) => {
        try { await ops.updateInventoryItem(id, data); showToast('Articolo aggiornato.', 'success'); } catch { showToast('Errore aggiornamento.', 'error'); }
      })}
      onDeleteSupplier={guard(async (name) => {
        try { await ops.deleteSupplier(name); showToast(`Fornitore ${name} e relativi articoli eliminati.`, 'success'); } catch { showToast('Errore eliminazione fornitore.', 'error'); }
      })}
      onRenameSupplier={guard(async (oldName, newName) => {
        try { await ops.renameSupplier(oldName, newName); showToast(`Fornitore rinominato in ${newName}.`, 'success'); } catch { showToast('Errore rinomina.', 'error'); }
      })}
      onAiPriceUpdate={async (item, price) => { if (canWrite) await ops.updateInventoryPriceByAi(actor, item, price); }}
    />
  );
};

export default InventoryPage;
