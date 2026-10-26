import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Quotes from '../components/Quotes';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useActor } from '../hooks/useActor';
import * as ops from '../lib/ops';

const QuotesPage: React.FC = () => {
  const { quotes, inventory, customers } = useData();
  const { can } = useAuth();
  const { showToast } = useToast();
  const actor = useActor();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [saving, setSaving] = useState(false);

  return (
    <Quotes
      quotes={quotes}
      inventoryItems={inventory}
      customers={customers}
      isSaving={saving}
      canWrite={can('quotes.write')}
      canDelete={can('quotes.delete')}
      canConvert={can('quotes.convert')}
      initialEditId={params.get('apri')}
      presetCustomerId={params.get('cliente')}
      onSave={async (draft, existing, { saveCustomer }) => {
        setSaving(true);
        try {
          let customerId = draft.customerId;
          if (!customerId && saveCustomer) {
            customerId = await ops.saveCustomer(actor, {
              name: draft.customerName, email: draft.customerEmail, phone: draft.customerPhone,
              address: draft.customerAddress, taxId: draft.customerTaxId,
            });
          }
          const label = await ops.saveQuote(actor, { ...draft, customerId }, existing);
          showToast(existing ? `Preventivo ${label} aggiornato` : `Preventivo ${label} creato`, 'success');
          return true;
        } catch (e) {
          console.error(e);
          showToast('Errore durante il salvataggio del preventivo.', 'error');
          return false;
        } finally {
          setSaving(false);
        }
      }}
      onDelete={async (q) => {
        try { await ops.deleteQuote(actor, q); showToast('Preventivo eliminato', 'success'); } catch { showToast("Errore durante l'eliminazione.", 'error'); }
      }}
      onUpdateStatus={async (q, status) => {
        try { await ops.updateQuoteStatus(actor, q, status); } catch { showToast('Errore aggiornamento stato.', 'error'); }
      }}
      onConvert={async (q) => {
        try {
          const { goodsId, regNum } = await ops.convertQuoteToGoods(actor, q);
          showToast(`Uscita N° ${regNum} creata e giacenze scalate.`, 'success');
          navigate(`/uscite?item=${goodsId}`);
          return true;
        } catch (e: any) {
          console.error(e);
          showToast(e?.message || 'Errore durante la conversione del preventivo.', 'error');
          return false;
        }
      }}
      onOpenGoods={(id) => navigate(`/uscite?item=${id}`)}
    />
  );
};

export default QuotesPage;
