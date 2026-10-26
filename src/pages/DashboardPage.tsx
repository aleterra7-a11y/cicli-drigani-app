import React from 'react';
import Dashboard from '../components/Dashboard';
import { useData } from '../contexts/DataContext';
import { useEditors } from '../contexts/EditorsContext';
import { useToast } from '../contexts/ToastContext';
import { useActor } from '../hooks/useActor';
import { useViewNavigate } from '../lib/routes';
import * as ops from '../lib/ops';

const DashboardPage: React.FC = () => {
  const { goods, logs, inventory } = useData();
  const { editGoods, deleteGoods } = useEditors();
  const { showToast } = useToast();
  const actor = useActor();
  const go = useViewNavigate();

  return (
    <Dashboard
      onNavigate={go as any}
      logs={logs}
      goodsItems={goods}
      inventoryItems={inventory}
      onEditItem={editGoods}
      onTogglePreparation={async (id, on) => {
        try {
          await ops.togglePreparation(actor, id, on);
          showToast(on ? `${actor.name} ha iniziato la preparazione.` : 'Preparazione interrotta.', on ? 'success' : 'info');
        } catch { showToast("Errore durante l'aggiornamento.", 'error'); }
      }}
      onUpdateCustomsStatus={async (id, required, status) => {
        const item = goods.find((g) => g.id === id);
        if (!item) return;
        try {
          const label = await ops.updateCustoms(actor, item, required, status);
          showToast(`Stato dogana aggiornato: ${label}`, 'success');
        } catch { showToast("Errore durante l'aggiornamento dogana.", 'error'); }
      }}
      onDeleteItem={async (id) => {
        const item = goods.find((g) => g.id === id);
        if (item) await deleteGoods(item);
      }}
    />
  );
};

export default DashboardPage;
