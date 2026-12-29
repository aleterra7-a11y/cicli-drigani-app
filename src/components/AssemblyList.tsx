
import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AssemblyItem, AssemblyStatus, AssemblyDeliveryMethod, Photo, HistoryLog } from '../lib/types';
import { PlusIcon, ArrowLeftIcon, SearchIcon, PencilIcon, CheckCircleIcon, ClockIcon, UndoIcon, WrenchIcon, TruckIcon, UserIcon, CloseIcon, ChevronDownIcon, ExclamationTriangleIcon, TrashIcon } from './Icons';
import PullToRefresh from './PullToRefresh';
import Modal from './Modal';
import { getActionVisuals, humanizeDetails } from '../utils/actions';

interface AssemblyListProps {
  items: AssemblyItem[];
  onAdd: () => void;
  onEdit: (item: AssemblyItem) => void;
  onDelete: (id: string) => void;
  onUpdateStatus: (id: string, status: AssemblyStatus) => void;
  onShip: (item: AssemblyItem) => void; // Nuova prop per il ponte con le spedizioni
  logs: HistoryLog[];
}

const ImagePreview: React.FC<{ photo: Photo; onClose: () => void }> = ({ photo, onClose }) => {
    return createPortal(
        <div 
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] z-[100] flex flex-col items-center justify-center p-4 safe-overlay animate-fade-in"
            onClick={onClose}
        >
            <button 
                onClick={(e) => { e.stopPropagation(); onClose(); }}
                aria-label="Chiudi"
                className="safe-close absolute right-3 z-10 w-12 h-12 flex items-center justify-center rounded-full bg-slate-900/80 text-white shadow-lg hover:bg-slate-900 transition-colors"
            >
                <CloseIcon className="w-7 h-7" />
            </button>
            <div className="max-w-5xl w-full h-full flex items-center justify-center" onClick={e => e.stopPropagation()}>
                <img 
                    src={photo.src} 
                    alt="Anteprima Montaggio" 
                    className="max-w-full max-h-full object-contain rounded-lg shadow-2xl animate-slide-in-up"
                />
            </div>
            {photo.quickNotes && (
                <div className="absolute bottom-10 bg-white/10 backdrop-blur-md px-6 py-3 rounded-2xl border border-white/20 text-white text-sm">
                    {photo.quickNotes}
                </div>
            )}
        </div>,
        document.body
    );
};

const AssemblyList: React.FC<AssemblyListProps> = ({ items, onAdd, onEdit, onDelete, onUpdateStatus, onShip, logs }) => {
  const [query, setQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<AssemblyStatus | 'ALL'>('ALL');
  const [previewPhoto, setPreviewPhoto] = useState<Photo | null>(null);
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const getLogDetails = (itemId: string) => {
    return logs
        .filter(l => l.itemId === itemId)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  };

  const filteredItems = useMemo(() => {
    const filtered = items.filter(item => {
      const matchesSearch = `${item.customerOrOrder} ${item.bikeBrandModel} ${item.operator} ${item.seller}`.toLowerCase().includes(query.toLowerCase());
      const matchesStatus = filterStatus === 'ALL' || item.status === filterStatus;
      return matchesSearch && matchesStatus;
    });

    return [...filtered].sort((a, b) => {
        const aIsDelivered = a.status === AssemblyStatus.DELIVERED;
        const bIsDelivered = b.status === AssemblyStatus.DELIVERED;
        if (aIsDelivered && !bIsDelivered) return 1;
        if (!aIsDelivered && bIsDelivered) return -1;
        const dateA = new Date(a.updatedAt || a.createdAt).getTime();
        const dateB = new Date(b.updatedAt || b.createdAt).getTime();
        return dateB - dateA;
    });
  }, [items, query, filterStatus]);

  const toggleExpand = (id: string) => {
    setExpandedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDeleteClick = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteConfirmId(id);
  };

  const confirmDelete = () => {
    if (deleteConfirmId) {
      onDelete(deleteConfirmId);
      setDeleteConfirmId(null);
    }
  };

  const getStatusVisuals = (status: AssemblyStatus) => {
    switch (status) {
      case AssemblyStatus.READY:
        return { label: 'In coda', color: 'bg-purple-100 text-purple-700 border-purple-200', icon: <ClockIcon className="w-2.5 h-2.5" /> };
      case AssemblyStatus.WAITING_PARTS:
        return { label: 'In attesa', color: 'bg-amber-100 text-amber-700 border-amber-200', icon: <ClockIcon className="w-2.5 h-2.5" /> };
      case AssemblyStatus.IN_PROGRESS:
        return { label: 'In montaggio', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: <WrenchIcon className="w-2.5 h-2.5" /> };
      case AssemblyStatus.COMPLETED:
        return { label: 'Pronto', color: 'bg-emerald-100/50 text-emerald-700 border-emerald-200', icon: <CheckCircleIcon className="w-2.5 h-2.5" /> };
      case AssemblyStatus.DELIVERED:
        return { label: 'Consegnata', color: 'bg-slate-100 text-slate-400 border-slate-200', icon: <CheckCircleIcon className="w-2.5 h-2.5" /> };
    }
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const getShippingDeadlineStyle = (deadlineStr?: string) => {
    if (!deadlineStr) return { color: 'bg-slate-50 text-slate-400 border-slate-200', showWarning: false, pulse: false };
    
    const deadline = new Date(deadlineStr);
    const now = new Date();
    const diffTime = deadline.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays <= 3) {
      return { 
        color: 'bg-red-50 text-red-600 border-red-200', 
        showWarning: true, 
        pulse: true 
      };
    } else if (diffDays <= 5) {
      return { 
        color: 'bg-amber-50 text-amber-600 border-amber-200', 
        showWarning: true, 
        pulse: false 
      };
    } else {
      return { 
        color: 'bg-emerald-50 text-emerald-600 border-emerald-200', 
        showWarning: false, 
        pulse: false 
      };
    }
  };

  return (
    <PullToRefresh onRefresh={async () => {}}>
      <div className="animate-fade-in pb-12 px-1 sm:px-4">
        {previewPhoto && <ImagePreview photo={previewPhoto} onClose={() => setPreviewPhoto(null)} />}
        
        {deleteConfirmId && (
            <Modal title="Conferma Eliminazione" onClose={() => setDeleteConfirmId(null)}>
                <div className="p-6 text-center">
                    <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-red-100">
                        <TrashIcon className="w-8 h-8 text-red-500" />
                    </div>
                    <p className="text-lg font-black text-slate-900 mb-2 tracking-tight">ELIMINARE IL MONTAGGIO?</p>
                    <p className="text-sm text-slate-500 mb-8 text-balance">Questa azione è irreversibile. Tutti i dati e le foto associate verranno eliminati permanentemente.</p>
                    <div className="flex flex-col sm:flex-row justify-center gap-3">
                        <button onClick={() => setDeleteConfirmId(null)} className="btn-secondary px-8 py-3 uppercase text-xs font-black tracking-widest">Annulla</button>
                        <button onClick={confirmDelete} className="bg-red-600 text-white font-black uppercase text-xs tracking-widest px-8 py-3 rounded-xl shadow-lg hover:bg-red-700 transition-all active:scale-95">Sì, Elimina ora</button>
                    </div>
                </div>
            </Modal>
        )}

        <div className="max-w-7xl mx-auto">
          {/* Header Section */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
            <div className="flex items-center gap-4">
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tighter uppercase">Gestione Montaggi</h1>
              <span className="text-xs font-black text-slate-400 bg-slate-100 px-3 py-1 rounded-full">{filteredItems.length}</span>
            </div>
            <div className="flex gap-2 w-full sm:w-auto">
              <button onClick={onAdd} className="btn-primary flex-1 sm:flex-none flex items-center justify-center gap-2 py-2.5 px-6 text-xs font-black tracking-widest shadow-indigo-200">
                <PlusIcon className="w-4 h-4" /> NUOVO MONTAGGIO
              </button>
            </div>
          </div>

          {/* Search and Filters Bar */}
          <div className="bg-white p-3 rounded-2xl shadow-sm border border-slate-200 mb-6 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
              <div className="relative flex-grow">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                      <SearchIcon className="h-4 h-4 text-slate-400" />
                  </div>
                  <input
                      type="text"
                      className="block w-full pl-11 pr-4 py-2.5 border-slate-200 bg-slate-50 focus:bg-white focus:ring-1 focus:ring-slate-800 text-sm rounded-xl transition-all"
                      placeholder="Cerca cliente, bici, operatore..."
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                  />
              </div>
              <select 
                value={filterStatus} 
                onChange={e => setFilterStatus(e.target.value as any)}
                className="w-full md:w-auto py-2.5 px-4 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-xl font-bold transition-all cursor-pointer"
              >
                  <option value="ALL">Tutti gli stati</option>
                  <option value={AssemblyStatus.READY}>In coda</option>
                  <option value={AssemblyStatus.WAITING_PARTS}>In attesa</option>
                  <option value={AssemblyStatus.IN_PROGRESS}>In montaggio</option>
                  <option value={AssemblyStatus.COMPLETED}>Pronti</option>
                  <option value={AssemblyStatus.DELIVERED}>Consegnati</option>
              </select>
          </div>

          {/* List Section */}
          <div className="space-y-3">
              {filteredItems.length > 0 ? (
                  filteredItems.map(item => {
                      const isCompleted = item.status === AssemblyStatus.COMPLETED;
                      const isDelivered = item.status === AssemblyStatus.DELIVERED;
                      const isReady = item.status === AssemblyStatus.READY;
                      const isInProgress = item.status === AssemblyStatus.IN_PROGRESS;
                      const isWaitingParts = item.status === AssemblyStatus.WAITING_PARTS;
                      const isShipping = item.deliveryMethod === AssemblyDeliveryMethod.SHIPPING;
                      
                      // LOGICA RICHIESTA: Se completato ma da spedire, usa i colori amber della dashboard
                      const isCompletedButShipping = isCompleted && isShipping && !isDelivered;

                      const { label, color, icon } = getStatusVisuals(item.status);
                      const hasPhotos = item.photos && item.photos.length > 0;
                      const isExpanded = expandedItems.has(item.id);
                      const deadlineStyle = getShippingDeadlineStyle(item.shippingDeadline);
                      
                      return (
                          <div 
                            key={item.id} 
                            className={`border rounded-2xl shadow-sm transition-all overflow-hidden ${
                                isDelivered
                                ? 'bg-slate-100 border-slate-200 opacity-25 grayscale-[0.9] hover:opacity-40'
                                : isCompletedButShipping
                                ? 'bg-amber-50/60 border-amber-200 hover:border-amber-400'
                                : isCompleted 
                                ? 'bg-emerald-50/40 border-emerald-200/60 hover:border-emerald-400' 
                                : isReady
                                ? 'bg-purple-50/60 border-purple-200 hover:border-purple-400'
                                : isInProgress
                                ? 'bg-blue-50/60 border-blue-200 hover:border-blue-400'
                                : isWaitingParts
                                ? 'bg-amber-50/60 border-amber-200 hover:border-amber-400'
                                : 'bg-white border-slate-200 hover:border-slate-400'
                            }`}
                          >
                              {/* Main Row */}
                              <div className="p-3 sm:px-6 sm:py-4 flex items-center gap-4 sm:gap-8 cursor-pointer group" onClick={() => toggleExpand(item.id)}>
                                  {/* Copertina */}
                                  <div className="flex-shrink-0 w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center">
                                      {hasPhotos ? (
                                        <button 
                                          onClick={(e) => { e.stopPropagation(); setPreviewPhoto(item.photos![0]); }}
                                          className={`w-full h-full rounded-xl overflow-hidden border shadow-sm transition-all cursor-zoom-in ${isCompletedButShipping ? 'border-amber-200 hover:ring-2 hover:ring-amber-400' : isCompleted ? 'border-emerald-200 hover:ring-2 hover:ring-emerald-400' : isReady ? 'border-purple-200 hover:ring-2 hover:ring-purple-400' : isInProgress ? 'border-blue-200 hover:ring-2 hover:ring-blue-400' : isWaitingParts ? 'border-amber-200 hover:ring-2 hover:ring-amber-400' : 'border-slate-200 hover:ring-2 hover:ring-slate-400'}`}
                                        >
                                          <img src={item.photos![0].thumbnailSrc || item.photos![0].src} className="w-full h-full object-cover" />
                                        </button>
                                      ) : (
                                        <div className={`w-full h-full rounded-xl border flex items-center justify-center ${isCompletedButShipping ? 'bg-amber-100/50 border-amber-100 text-amber-300' : isCompleted ? 'bg-emerald-100/50 border-emerald-100 text-emerald-300' : isReady ? 'bg-purple-100/50 border-purple-100 text-purple-300' : isInProgress ? 'bg-blue-100/50 border-blue-100 text-blue-300' : isWaitingParts ? 'bg-amber-100/50 border-amber-100 text-amber-300' : 'bg-slate-50 border-slate-100 text-slate-200'}`}>
                                            <WrenchIcon className="w-6 h-6" />
                                        </div>
                                      )}
                                  </div>

                                  {/* Info Principali */}
                                  <div className="flex-grow min-w-0 flex flex-col justify-center">
                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mb-1">
                                          <h3 className={`text-base font-black truncate uppercase tracking-tight leading-tight ${isCompletedButShipping ? 'text-amber-900' : isCompleted ? 'text-emerald-900' : isReady ? 'text-purple-900' : isInProgress ? 'text-blue-900' : isWaitingParts ? 'text-amber-900' : isDelivered ? 'text-slate-500' : 'text-slate-900'}`}>
                                            {item.customerOrOrder}
                                          </h3>
                                          <div className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-black uppercase border shadow-sm ${color}`}>
                                              {icon} {label}
                                          </div>
                                          {item.retuilService && (
                                              <span className="bg-purple-100 text-purple-700 px-2 py-0.5 rounded text-[10px] font-black uppercase border border-purple-200 flex items-center gap-1 shadow-sm">
                                                  RETÜL {item.retulDate && <span className="opacity-60 text-[9px]">• {formatDate(item.retulDate)}</span>}
                                              </span>
                                          )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-3">
                                        <p className={`text-xs font-bold truncate uppercase tracking-wide ${isCompletedButShipping ? 'text-amber-600/80' : isCompleted ? 'text-emerald-600/80' : isReady ? 'text-purple-600/80' : isInProgress ? 'text-blue-600/80' : isWaitingParts ? 'text-amber-600/80' : 'text-slate-500'}`}>
                                            {item.bikeBrandModel}
                                        </p>
                                        {isShipping && !isDelivered && (
                                            <div className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-black uppercase border shadow-sm ${deadlineStyle.color} ${deadlineStyle.pulse ? 'animate-pulse-slow' : ''}`}>
                                                {deadlineStyle.showWarning && <ExclamationTriangleIcon className="w-3.5 h-3.5" />} 
                                                SPEDIRE ENTRO IL {formatDate(item.shippingDeadline)}
                                            </div>
                                        )}
                                      </div>
                                  </div>

                                  {/* Griglia Metadati Desktop */}
                                  <div className="hidden md:grid w-[400px] flex-shrink-0 grid-cols-4 gap-6 items-center">
                                      <div className="min-w-0">
                                          <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Taglia</p>
                                          <p className={`text-xs font-bold leading-tight truncate ${isCompletedButShipping ? 'text-amber-800' : isCompleted ? 'text-emerald-800' : isReady ? 'text-purple-800' : isInProgress ? 'text-blue-800' : isWaitingParts ? 'text-amber-800' : 'text-slate-700'}`}>{item.size || '---'}</p>
                                      </div>
                                      <div className="min-w-0">
                                          <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Meccanico</p>
                                          <p className={`text-xs font-bold truncate leading-tight uppercase ${isCompletedButShipping ? 'text-amber-800' : isCompleted ? 'text-emerald-800' : isReady ? 'text-purple-800' : isInProgress ? 'text-blue-800' : isWaitingParts ? 'text-amber-800' : 'text-slate-700'}`}>{item.operator || '---'}</p>
                                      </div>
                                      <div className="min-w-0">
                                          <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Venditore</p>
                                          <p className={`text-xs font-bold truncate leading-tight uppercase ${isCompletedButShipping ? 'text-amber-800' : isCompleted ? 'text-emerald-800' : isReady ? 'text-purple-800' : isInProgress ? 'text-blue-800' : isWaitingParts ? 'text-amber-800' : 'text-slate-700'}`}>{item.seller || '---'}</p>
                                      </div>
                                      <div className="min-w-0">
                                          <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Ubicazione</p>
                                          <p className={`text-xs font-black leading-tight uppercase truncate ${isCompletedButShipping ? 'text-amber-900' : isCompleted ? 'text-emerald-900' : isReady ? 'text-purple-900' : isInProgress ? 'text-blue-900' : isWaitingParts ? 'text-amber-900' : 'text-slate-900'}`}>{item.location || 'MAG'}</p>
                                      </div>
                                  </div>

                                  {/* Actions Side - PULSANTI RAPIDI PC + CHEVRON */}
                                  <div className="flex items-center gap-1 sm:gap-2 ml-auto">
                                      {/* Quick Action Button for PC View */}
                                      {isCompleted && !isDelivered && (
                                          <div className="hidden md:flex items-center mr-2">
                                              {isShipping ? (
                                                  <button 
                                                      onClick={(e) => { e.stopPropagation(); onShip(item); }}
                                                      className="flex items-center justify-center gap-2 py-2 px-4 bg-indigo-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-indigo-700 transition-all shadow-md active:scale-95 whitespace-nowrap"
                                                  >
                                                      <TruckIcon className="w-3.5 h-3.5" /> Crea Spedizione
                                                  </button>
                                              ) : (
                                                  <button 
                                                      onClick={(e) => { e.stopPropagation(); onUpdateStatus(item.id, AssemblyStatus.DELIVERED); }}
                                                      className="flex items-center justify-center gap-2 py-2 px-4 bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-black transition-all shadow-md active:scale-95 whitespace-nowrap"
                                                  >
                                                      <UserIcon className="w-3.5 h-3.5" /> Consegna
                                                  </button>
                                              )}
                                          </div>
                                      )}
                                      <div className={`transition-transform duration-500 p-1 ml-1 ${isExpanded ? 'rotate-180' : ''}`}>
                                          <ChevronDownIcon className={`w-6 h-6 ${isCompletedButShipping ? 'text-amber-300' : isCompleted ? 'text-emerald-300' : isReady ? 'text-purple-300' : isInProgress ? 'text-blue-300' : isWaitingParts ? 'text-amber-300' : 'text-slate-300'}`} />
                                      </div>
                                  </div>
                              </div>

                              {/* Expanded Panel */}
                              {isExpanded && (
                                  <div className={`px-4 sm:px-6 pb-6 pt-2 border-t animate-slide-in-up ${isCompletedButShipping ? 'border-amber-100 bg-amber-50/20' : isCompleted ? 'border-emerald-100 bg-emerald-50/20' : isReady ? 'border-purple-100 bg-purple-50/20' : isInProgress ? 'border-blue-100 bg-blue-50/20' : isWaitingParts ? 'border-amber-100 bg-amber-50/20' : isDelivered ? 'border-slate-200 bg-slate-100/30' : 'border-slate-100 bg-slate-50/30'}`}>
                                      <div className="grid grid-cols-2 sm:grid-cols-3 md:hidden gap-6 mb-6">
                                          <div>
                                              <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Taglia</p>
                                              <p className={`text-sm font-bold ${isCompletedButShipping ? 'text-amber-800' : isCompleted ? 'text-emerald-800' : isReady ? 'text-purple-800' : isInProgress ? 'text-blue-800' : isWaitingParts ? 'text-amber-800' : 'text-slate-700'}`}>{item.size || '---'}</p>
                                          </div>
                                          <div>
                                              <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Operatore</p>
                                              <p className={`text-sm font-bold uppercase ${isCompletedButShipping ? 'text-amber-800' : isCompleted ? 'text-emerald-800' : isReady ? 'text-purple-800' : isInProgress ? 'text-blue-800' : isWaitingParts ? 'text-amber-800' : 'text-slate-700'}`}>{item.operator || '---'}</p>
                                          </div>
                                          <div>
                                              <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Venditore</p>
                                              <p className={`text-sm font-bold uppercase ${isCompletedButShipping ? 'text-amber-800' : isCompleted ? 'text-emerald-800' : isReady ? 'text-purple-800' : isInProgress ? 'text-blue-800' : isWaitingParts ? 'text-amber-800' : 'text-slate-700'}`}>{item.seller || '---'}</p>
                                          </div>
                                          <div>
                                              <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Ubicazione</p>
                                              <p className={`text-sm font-black uppercase ${isCompletedButShipping ? 'text-amber-900' : isCompleted ? 'text-emerald-900' : isReady ? 'text-purple-900' : isInProgress ? 'text-blue-900' : isWaitingParts ? 'text-amber-900' : 'text-slate-900'}`}>{item.location || 'Magazzino'}</p>
                                          </div>
                                          <div>
                                              <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Metodo Consegna</p>
                                              <div className="flex items-center gap-2 mt-1">
                                                  {isShipping ? <TruckIcon className="w-4 h-4 text-slate-400" /> : <UserIcon className="w-4 h-4 text-slate-400" />}
                                                  <span className="text-sm font-bold text-slate-700">{isShipping ? 'Spedizione' : 'Ritiro'}</span>
                                              </div>
                                          </div>
                                          <div>
                                              <p className={`text-[9px] font-black uppercase tracking-widest mb-1 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Creato il</p>
                                              <p className="text-sm font-bold text-slate-700">{new Date(item.createdAt).toLocaleDateString('it-IT')}</p>
                                          </div>
                                      </div>

                                      {/* Foto Gallery Section */}
                                      {item.photos && item.photos.length > 1 && (
                                          <div className="mb-6">
                                              <p className={`text-[10px] font-black uppercase tracking-widest mb-3 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Galleria Foto ({item.photos.length})</p>
                                              <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
                                                  {item.photos.map((photo, index) => (
                                                      <button 
                                                          key={index}
                                                          onClick={(e) => { e.stopPropagation(); setPreviewPhoto(photo); }}
                                                          className={`relative flex-shrink-0 w-20 h-20 rounded-2xl overflow-hidden border-2 transition-all hover:scale-105 ${isCompletedButShipping ? 'border-amber-100 hover:border-amber-400' : isCompleted ? 'border-emerald-100 hover:border-emerald-400' : isReady ? 'border-purple-100 hover:border-purple-400' : isInProgress ? 'border-blue-100 hover:border-blue-400' : isWaitingParts ? 'border-amber-100 hover:border-amber-400' : 'border-slate-200 hover:border-slate-500'}`}
                                                      >
                                                          <img src={photo.thumbnailSrc || photo.src} alt="" className="w-full h-full object-cover" />
                                                          {index === 0 && (
                                                              <div className="absolute bottom-0 left-0 right-0 bg-slate-900/70 text-white text-[7px] py-0.5 text-center font-black uppercase tracking-tighter">Copertina</div>
                                                          )}
                                                      </button>
                                                  ))}
                                              </div>
                                          </div>
                                      )}

                                      {item.notes && (
                                          <div className="mb-6">
                                              <p className={`text-[10px] font-black uppercase tracking-widest mb-2 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Osservazioni Officina</p>
                                              <p className={`text-sm p-4 rounded-2xl border italic leading-relaxed shadow-inner ${isCompletedButShipping ? 'text-amber-800 bg-white border-amber-100' : isCompleted ? 'text-emerald-800 bg-white border-emerald-100' : isReady ? 'text-purple-800 bg-white border-purple-100' : isInProgress ? 'text-blue-800 bg-white border-blue-100' : isWaitingParts ? 'text-amber-800 bg-white border-amber-100' : 'text-slate-600 bg-white border-slate-200'}`}>
                                                  {item.notes}
                                              </p>
                                          </div>
                                      )}

                                      {/* History Section for Assembly */}
                                      <div className="mb-6">
                                          <p className={`text-[10px] font-black uppercase tracking-widest mb-3 ${isCompletedButShipping ? 'text-amber-400' : isCompleted ? 'text-emerald-400' : isReady ? 'text-purple-400' : isInProgress ? 'text-blue-400' : isWaitingParts ? 'text-amber-400' : 'text-slate-400'}`}>Cronologia Modifiche</p>
                                          <div className="space-y-3">
                                              {getLogDetails(item.id).map((log, idx, arr) => {
                                                  const { icon } = getActionVisuals(log.action);
                                                  return (
                                                      <div key={log.id} className="flex gap-3 items-start relative">
                                                          {idx < arr.length - 1 && (
                                                              <div className="absolute left-[11px] top-6 bottom-[-12px] w-0.5 bg-slate-200/50"></div>
                                                          )}
                                                          <div className="flex-shrink-0 w-6 h-6 rounded-full bg-white border border-slate-200 flex items-center justify-center z-10 shadow-sm">
                                                              <div className="scale-[0.5] text-slate-500">
                                                                  {icon}
                                                              </div>
                                                          </div>
                                                          <div className="flex-grow min-w-0">
                                                              <div className="flex justify-between items-center gap-2">
                                                                  <p className="text-[11px] font-black text-slate-900 truncate uppercase">
                                                                      {log.userName || log.user.split('@')[0]}
                                                                  </p>
                                                                  <p className="text-[9px] font-bold text-slate-400 whitespace-nowrap">
                                                                      {new Date(log.timestamp).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                                                                  </p>
                                                              </div>
                                                              <p className="text-[11px] text-slate-600 mt-0.5 leading-tight font-medium">
                                                                  {humanizeDetails(log.details)}
                                                              </p>
                                                          </div>
                                                      </div>
                                                  );
                                              })}
                                              {getLogDetails(item.id).length === 0 && (
                                                  <p className="text-[10px] text-slate-400 italic">Nessuna modifica registrata.</p>
                                              )}
                                          </div>
                                      </div>

                                      {/* Action Buttons expanded */}
                                      <div className="flex flex-wrap gap-2 items-center">
                                          {/* Status Update Actions */}
                                          <div className="flex flex-wrap gap-2 flex-grow">
                                              {item.status === AssemblyStatus.COMPLETED ? (
                                                  <>
                                                    {isShipping ? (
                                                        <button 
                                                            onClick={() => onShip(item)}
                                                            className="flex items-center justify-center gap-1.5 py-1 px-3 bg-indigo-600 text-white rounded-md text-[9px] font-black uppercase tracking-wider hover:bg-indigo-700 transition-all shadow-md active:scale-95"
                                                        >
                                                            <TruckIcon className="w-3.5 h-3.5" /> Crea Spedizione
                                                        </button>
                                                    ) : (
                                                        <button 
                                                            onClick={() => onUpdateStatus(item.id, AssemblyStatus.DELIVERED)}
                                                            className="flex items-center justify-center gap-1.5 py-1 px-3 bg-slate-900 text-white rounded-md text-[9px] font-black uppercase tracking-wider hover:bg-black transition-all shadow-md active:scale-95"
                                                        >
                                                            <UserIcon className="w-3.5 h-3.5" /> Consegna
                                                        </button>
                                                    )}
                                                    <button 
                                                      onClick={() => onUpdateStatus(item.id, AssemblyStatus.READY)}
                                                      className="flex items-center justify-center gap-1 py-0.5 px-2 bg-white text-slate-500 border border-slate-200 rounded-md text-[9px] font-black uppercase tracking-wider hover:bg-slate-50 transition-all shadow-sm active:scale-95"
                                                    >
                                                        <UndoIcon className="w-3 h-3" /> Ripristina
                                                    </button>
                                                  </>
                                              ) : item.status === AssemblyStatus.DELIVERED ? (
                                                  <button 
                                                    onClick={() => onUpdateStatus(item.id, AssemblyStatus.COMPLETED)}
                                                    className="flex items-center justify-center gap-1 py-0.5 px-2 bg-white text-slate-500 border border-slate-200 rounded-md text-[9px] font-black uppercase tracking-wider hover:bg-slate-50 transition-all shadow-sm active:scale-95"
                                                  >
                                                      <UndoIcon className="w-3 h-3" /> Annulla Consegna
                                                  </button>
                                              ) : (
                                                  <button 
                                                    onClick={() => onUpdateStatus(item.id, AssemblyStatus.COMPLETED)}
                                                    className="flex items-center justify-center gap-1 py-0.5 px-2 bg-emerald-500 text-white rounded-md text-[9px] font-black uppercase tracking-wider hover:bg-emerald-600 transition-all shadow-md active:scale-95"
                                                  >
                                                      <CheckCircleIcon className="w-3 h-3" /> Completato
                                                  </button>
                                              )}
                                              
                                              {item.status !== AssemblyStatus.IN_PROGRESS && item.status !== AssemblyStatus.COMPLETED && item.status !== AssemblyStatus.DELIVERED && (
                                                  <button 
                                                    onClick={() => onUpdateStatus(item.id, AssemblyStatus.IN_PROGRESS)}
                                                    className="flex items-center justify-center gap-1 py-0.5 px-2.5 bg-indigo-600 text-white rounded-md text-[9px] font-black uppercase tracking-wider hover:bg-indigo-700 transition-all shadow-md active:scale-95"
                                                  >
                                                      <WrenchIcon className="w-3 h-3" /> Inizia Ora
                                                  </button>
                                              )}

                                              {item.status === AssemblyStatus.READY && (
                                                  <button 
                                                    onClick={() => onUpdateStatus(item.id, AssemblyStatus.WAITING_PARTS)}
                                                    className="flex items-center justify-center gap-1 py-0.5 px-2.5 bg-amber-500 text-white rounded-md text-[9px] font-black uppercase tracking-wider hover:bg-amber-600 transition-all shadow-md active:scale-95"
                                                  >
                                                      <ClockIcon className="w-3 h-3" /> In Attesa Parti
                                                  </button>
                                              )}
                                          </div>

                                          {/* PULSANTI DI GESTIONE ESPLICITI */}
                                          <div className="flex gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 sm:border-l border-slate-200 sm:pl-4 w-full sm:w-auto">
                                              <button 
                                                onClick={() => onEdit(item)}
                                                className="flex-1 sm:flex-none flex items-center justify-center gap-2 py-2 px-4 bg-slate-200 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-300 transition-all shadow-sm active:scale-95"
                                              >
                                                  <PencilIcon className="w-3.5 h-3.5" /> Modifica
                                              </button>
                                              <button 
                                                onClick={(e) => handleDeleteClick(item.id, e)}
                                                className="flex-1 sm:flex-none flex items-center justify-center gap-2 py-2 px-4 bg-red-100 text-red-600 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-red-200 transition-all shadow-sm active:scale-95"
                                              >
                                                  <TrashIcon className="w-3.5 h-3.5" /> Elimina
                                              </button>
                                          </div>
                                      </div>
                                  </div>
                              )}
                          </div>
                      );
                  })
              ) : (
                  <div className="bg-white p-16 rounded-3xl border-2 border-dashed border-slate-200 text-center">
                      <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-100">
                        <WrenchIcon className="w-8 h-8 text-slate-300" />
                      </div>
                      <p className="text-sm font-black text-slate-400 uppercase tracking-widest">Nessun montaggio trovato</p>
                  </div>
              )}
          </div>
        </div>
      </div>
    </PullToRefresh>
  );
};

export default AssemblyList;
