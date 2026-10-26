import React from 'react';
import { useNavigate } from 'react-router-dom';
import AssemblyList from '../components/AssemblyList';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { useEditors } from '../contexts/EditorsContext';
import { useToast } from '../contexts/ToastContext';
import { useActor } from '../hooks/useActor';
import * as ops from '../lib/ops';

const AssembliesPage: React.FC = () => {
  const { assemblies, logs } = useData();
  const { can } = useAuth();
  const { editAssembly } = useEditors();
  const { showToast } = useToast();
  const actor = useActor();
  const navigate = useNavigate();

  return (
    <AssemblyList
      items={assemblies}
      logs={logs}
      onAdd={() => editAssembly(null)}
      onEdit={editAssembly}
      onDelete={async (id) => {
        const it = assemblies.find((a) => a.id === id); if (!it) return;
        try { await ops.deleteAssembly(actor, it); showToast('Montaggio eliminato.', 'success'); } catch { showToast('Errore eliminazione.', 'error'); }
      }}
      onUpdateStatus={async (id, status) => {
        const it = assemblies.find((a) => a.id === id); if (!it) return;
        try { await ops.updateAssemblyStatus(actor, it, status); } catch { showToast('Errore aggiornamento stato.', 'error'); }
      }}
      onShip={(item) => {
        if (!can('goods.write')) { showToast('Chiedi al magazzino di registrare la spedizione.', 'info'); return; }
        navigate('/uscite/nuova', { state: { prefilled: {
          party: item.customerOrOrder,
          notes: `Spedizione Bici Montata: ${item.bikeBrandModel} (${item.size})\nDestinatario: ${item.customerOrOrder}\nContatto: ${item.contact || 'N/A'}\nNote Officina: ${item.notes}`,
        } } });
      }}
    />
  );
};

export default AssembliesPage;
