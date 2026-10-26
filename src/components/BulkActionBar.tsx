
import React, { useState } from 'react';
import { GoodsItem, GoodsType, GoodsStatus } from '../lib/types';
import { CheckCircleIcon, TruckIcon, TrashIcon, XCircleIcon } from './Icons';
import Modal from './Modal';

interface BulkActionBarProps {
  selectedCount: number;
  items: GoodsItem[];
  type: GoodsType;
  onClearSelection: () => void;
  onBulkUpdateStatus: (ids: string[], newStatus: GoodsStatus) => void;
  onBulkDelete: (ids: string[]) => void;
}

const BulkActionBar: React.FC<BulkActionBarProps> = ({
  selectedCount,
  items,
  type,
  onClearSelection,
  onBulkUpdateStatus,
  onBulkDelete,
}) => {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const canWarehouse = type === GoodsType.INCOMING && items.every(item => item.status === GoodsStatus.PENDING_LOAD);
  
  // Per poter segnare come PRONTI massivamente, devono essere tutti in preparazione E tutti completati come registrazione dati
  const canMarkAsReady = type === GoodsType.OUTGOING && 
                         items.every(item => item.status === GoodsStatus.IN_PREPARATION) &&
                         items.every(item => item.isComplete !== false);
                         
  const canPickup = type === GoodsType.OUTGOING && items.every(item => item.status === GoodsStatus.PENDING_PICKUP);
  const selectedIds = items.map(item => item.id);
  
  const handleBulkUpdate = (newStatus: GoodsStatus) => {
    onBulkUpdateStatus(selectedIds, newStatus);
    onClearSelection();
  };

  const handleConfirmDelete = () => {
    onBulkDelete(selectedIds);
    setShowDeleteConfirm(false);
    onClearSelection();
  };
  
  const getReadyButtonTooltip = () => {
    if (!items.every(item => item.status === GoodsStatus.IN_PREPARATION)) {
        return 'Azione non disponibile: non tutti gli articoli sono in stato "In preparazione"';
    }
    if (!items.every(item => item.isComplete !== false)) {
        return 'Azione bloccata: alcune delle attività selezionate sono incomplete. Completale singolarmente prima di segnarle come pronte.';
    }
    return 'Contrassegna tutti gli articoli selezionati come pronti';
  };
  
  return (
    <>
      {showDeleteConfirm && (
        <Modal title="Conferma Eliminazione Multipla" onClose={() => setShowDeleteConfirm(false)}>
            <div className="p-6 text-center">
                <p className="text-lg text-slate-800 mb-6">
                    Sei sicuro di voler eliminare {selectedCount} registrazioni in modo permanente?
                </p>
                <div className="flex justify-center gap-4">
                    <button
                        onClick={() => setShowDeleteConfirm(false)}
                        className="px-6 py-2 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-400"
                    >
                        Annulla
                    </button>
                    <button
                        onClick={handleConfirmDelete}
                        className="px-6 py-2 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500"
                    >
                        Conferma Elimina
                    </button>
                </div>
            </div>
        </Modal>
      )}

      <div className="fixed bottom-0 left-0 right-0 bg-slate-900 text-white p-4 shadow-lg z-40 animate-slide-up">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-4">
            <span className="font-bold text-lg">{selectedCount} selezionati</span>
            <button onClick={onClearSelection} className="flex items-center gap-1 text-sm text-slate-300 hover:text-white hover:underline">
              <XCircleIcon className="w-5 h-5" />
              Annulla selezione
            </button>
          </div>
          <div className="flex items-center gap-3">
            {type === GoodsType.INCOMING && (
              <button
                onClick={() => handleBulkUpdate(GoodsStatus.WAREHOUSED)}
                disabled={!canWarehouse}
                title={canWarehouse ? 'Contrassegna tutti gli articoli selezionati come caricati a magazzino' : 'Azione non disponibile: non tutti gli articoli sono in stato "In attesa di carico"'}
                className="flex items-center gap-2 px-4 py-2 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-500 disabled:cursor-not-allowed"
              >
                <CheckCircleIcon />
                Carica a Magazzino
              </button>
            )}
            {type === GoodsType.OUTGOING && (
             <>
                <button
                    onClick={() => handleBulkUpdate(GoodsStatus.PENDING_PICKUP)}
                    disabled={!canMarkAsReady}
                    title={getReadyButtonTooltip()}
                    className="flex items-center gap-2 px-4 py-2 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-slate-600 hover:bg-slate-700 disabled:bg-slate-500 disabled:cursor-not-allowed"
                >
                    <CheckCircleIcon />
                    Contrassegna Pronti
                </button>
                <button
                    onClick={() => handleBulkUpdate(GoodsStatus.PICKED_UP)}
                    disabled={!canPickup}
                    title={canPickup ? 'Contrassegna tutti gli articoli selezionati come ritirati' : 'Azione non disponibile: non tutti gli articoli sono "Pronti per il ritiro"'}
                    className="flex items-center gap-2 px-4 py-2 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:bg-slate-500 disabled:cursor-not-allowed"
                >
                    <TruckIcon />
                    Contrassegna Ritirati
                </button>
             </>
            )}
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="flex items-center gap-2 px-4 py-2 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-red-600 hover:bg-red-700"
            >
              <TrashIcon />
              Elimina
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default BulkActionBar;
