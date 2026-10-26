import React, { useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import GoodsForm from '../components/GoodsForm';
import { GoodsType } from '../lib/types';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useActor } from '../hooks/useActor';
import * as ops from '../lib/ops';

const GoodsFormPage: React.FC<{ type: GoodsType }> = ({ type }) => {
  const { goods } = useData();
  const { can } = useAuth();
  const { showToast } = useToast();
  const actor = useActor();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const [saving, setSaving] = useState(false);
  const prefilled = (location.state as any)?.prefilled;
  const quickAction = (params.get('azione') as 'camera' | 'upload' | null) || null;
  const nextNumber = useMemo(() => goods.reduce((m, g) => Math.max(m, g.registrationNumber || 0), 0) + 1, [goods]);

  if (!can('goods.write')) return <Navigate to={type === GoodsType.INCOMING ? '/entrate' : '/uscite'} replace />;

  return (
    <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
      <GoodsForm
        type={type}
        isSaving={saving}
        quickAction={quickAction}
        initialData={prefilled}
        nextRegistrationNumber={nextNumber}
        existingItems={goods}
        onCancel={() => navigate(-1)}
        onSave={async (data, files) => {
          setSaving(true);
          try {
            const n = await ops.createGoods(actor, data as ops.NewGoodsData, files);
            showToast(`Registrazione N° ${n} completata con successo!`, 'success');
            navigate('/', { replace: true });
          } catch (e) {
            console.error(e);
            showToast('Errore durante il salvataggio.', 'error');
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
};

export default GoodsFormPage;
