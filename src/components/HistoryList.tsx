
import React, { useRef, useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api';
import { GoodsItem, GoodsType, GoodsStatus, Photo, Document, HistoryLog, ActionType } from '../lib/types';
import { CheckCircleIcon, TruckIcon, UndoIcon, PencilIcon, CopyIcon, CloseIcon, ArrowLeftIcon, ArrowRightIcon, DocumentTextIcon, FilePdfIcon, FileWordIcon, ShareIcon, DownloadIcon, UploadIcon, ExclamationTriangleIcon, ChevronDownIcon, ClockIcon, UserIcon } from './Icons';
import Modal from './Modal';
import { useToast } from '../contexts/ToastContext';
import Skeleton from './Skeleton';
import PullToRefresh from './PullToRefresh';
import DocumentPreviewModal from './DocumentPreviewModal';
import { getActionVisuals, humanizeDetails } from '../utils/actions';
import { detectCarrier } from '../utils/tracking';

const ITEMS_PER_PAGE = 25;
const EMPTY_LOGS: HistoryLog[] = [];

// Helper function to safely parse dates from Firestore (Strings or Timestamps)
const ensureDate = (dateVal: any): Date => {
    if (!dateVal) return new Date();
    if (dateVal instanceof Date) return dateVal;
    if (typeof dateVal.toDate === 'function') return dateVal.toDate();
    if (typeof dateVal === 'object' && dateVal.seconds) return new Date(dateVal.seconds * 1000);
    const parsed = new Date(dateVal);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
};

const ImageGalleryModal: React.FC<{
    item: GoodsItem;
    startIndex: number;
    onClose: () => void;
    onUpdatePhotoQuickNotes: (itemId: string, photoIndex: number, quickNotes: string) => Promise<void>;
}> = ({ item, startIndex, onClose, onUpdatePhotoQuickNotes }) => {
    const [currentIndex, setCurrentIndex] = useState(startIndex);
    const [photoNotes, setPhotoNotes] = useState(item.photos[startIndex]?.quickNotes || '');
    const [isSavingPhotoNotes, setIsSavingPhotoNotes] = useState(false);

    useEffect(() => {
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = ''; };
    }, []);

    useEffect(() => {
        setPhotoNotes(item.photos[currentIndex]?.quickNotes || '');
    }, [currentIndex, item.photos]);

    const handlePrev = () => {
        setCurrentIndex(prev => (prev > 0 ? prev - 1 : prev));
    };

    const handleNext = () => {
        setCurrentIndex(prev => (prev < item.photos.length - 1 ? prev + 1 : prev));
    };

    // Scorrimento col dito (destra/sinistra) e frecce della tastiera
    const touchStart = useRef<{ x: number; y: number } | null>(null);
    const onTouchStart = (e: React.TouchEvent) => {
        const t = e.touches[0];
        touchStart.current = { x: t.clientX, y: t.clientY };
    };
    const onTouchEnd = (e: React.TouchEvent) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            if (dx < 0) handleNext(); else handlePrev();
        }
    };
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
            if (e.key === 'ArrowRight') handleNext();
            else if (e.key === 'ArrowLeft') handlePrev();
            else if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });

    const handleSavePhotoNotes = async () => {
        if (!item.photos[currentIndex]) return;
        setIsSavingPhotoNotes(true);
        try {
            await onUpdatePhotoQuickNotes(item.id, currentIndex, photoNotes);
        } catch (error) {
            console.error("Failed to save photo notes:", error);
        } finally {
            setIsSavingPhotoNotes(false);
        }
    };
    
    const currentPhoto = item.photos[currentIndex];
    if (!currentPhoto) return null;

    const originalNote = currentPhoto.quickNotes || '';
    const hasNoteChanged = photoNotes !== originalNote;

    return createPortal(
        <div 
          className="fixed inset-0 bg-black z-50 flex flex-col justify-center items-center p-4 safe-overlay"
          onClick={onClose}
        >
            <button onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="Chiudi" className="safe-close absolute right-3 z-[60] w-12 h-12 flex items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors">
                <CloseIcon className="w-7 h-7"/>
            </button>

            <div className="relative w-full flex-1 min-h-0 flex items-center justify-center touch-pan-y select-none" onClick={e => e.stopPropagation()} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
                <img 
                    src={currentPhoto.src} 
                    alt={`Foto ${currentIndex + 1}`} 
                    className="max-w-full max-h-full object-contain rounded-xl shadow-2xl pointer-events-none"
                    draggable={false}
                />
                 {item.photos.length > 1 && (
                    <>
                        <button 
                            onClick={handlePrev} 
                            disabled={currentIndex === 0}
                            aria-label="Foto precedente" className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/45 backdrop-blur-md text-white p-4 rounded-full hover:bg-black/60 disabled:opacity-0 disabled:pointer-events-none transition-all"
                        >
                            <ArrowLeftIcon className="w-6 h-6" />
                        </button>
                        <button 
                            onClick={handleNext} 
                            disabled={currentIndex === item.photos.length - 1}
                            aria-label="Foto successiva" className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/45 backdrop-blur-md text-white p-4 rounded-full hover:bg-black/60 disabled:opacity-0 disabled:pointer-events-none transition-all"
                        >
                            <ArrowRightIcon className="w-6 h-6" />
                        </button>
                    </>
                 )}
            </div>

            <div className="w-full max-w-lg p-5 bg-white rounded-2xl mt-4 flex-shrink-0 shadow-lg" onClick={e => e.stopPropagation()}>
                {/* Pulsanti grandi per passare da una foto all'altra (funzionano anche dove il trascinamento no) */}
                <div className="flex justify-between items-center gap-2 mb-3">
                    <button type="button" onClick={handlePrev} disabled={currentIndex === 0}
                        className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold disabled:bg-slate-200 disabled:text-slate-400 active:scale-95 transition-transform">
                        <ArrowLeftIcon className="w-4 h-4" /> Prima
                    </button>
                    <p className="text-slate-500 text-sm font-semibold">Foto {currentIndex + 1} di {item.photos.length}</p>
                    <button type="button" onClick={handleNext} disabled={currentIndex === item.photos.length - 1}
                        className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold disabled:bg-slate-200 disabled:text-slate-400 active:scale-95 transition-transform">
                        Dopo <ArrowRightIcon className="w-4 h-4" />
                    </button>
                </div>
                <textarea
                    value={photoNotes}
                    onChange={(e) => setPhotoNotes(e.target.value)}
                    rows={2}
                    className="block w-full px-4 py-3 bg-slate-50 border border-slate-200 text-slate-800 rounded-xl focus:outline-none focus:ring-1 focus:ring-slate-800 focus:bg-white transition-colors sm:text-sm resize-none"
                    placeholder="Aggiungi una nota..."
                />
                <div className="flex justify-end pt-3">
                    <button
                        onClick={handleSavePhotoNotes}
                        disabled={isSavingPhotoNotes || !hasNoteChanged}
                        className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 transition-colors"
                    >
                        {isSavingPhotoNotes ? 'Salvataggio...' : 'Salva Nota'}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};


interface HistoryItemProps {
    item: GoodsItem;
    onUpdateStatus: (id: string, newStatus: GoodsStatus) => void;
    onPromoteToInventory?: (item: GoodsItem) => void;
    onUpdatePhotoQuickNotes: (itemId: string, photoIndex: number, quickNotes: string) => Promise<void>;
    onEdit: (item: GoodsItem, list?: GoodsItem[]) => void;
    itemLogs: HistoryLog[];
}

const HistoryItem: React.FC<HistoryItemProps> = React.memo(({ item, onUpdateStatus, onPromoteToInventory, onUpdatePhotoQuickNotes, onEdit, itemLogs }) => {
    const isIncoming = item.type === GoodsType.INCOMING;
    const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);
    
    const [undoConfig, setUndoConfig] = useState<{
        targetStatus: GoodsStatus;
        dialogTitle: string;
        dialogMessage: string;
    } | null>(null);

    const [galleryConfig, setGalleryConfig] = useState<{ startIndex: number } | null>(null);
    const [documentToPreview, setDocumentToPreview] = useState<Document | null>(null);
    const { showToast } = useToast();

    const getStatusInfo = () => {
        switch (item.status) {
            case GoodsStatus.PENDING_LOAD:
                return { text: 'In attesa', dotColor: 'bg-amber-500' };
            case GoodsStatus.WAREHOUSED:
                return { text: 'Caricato', dotColor: 'bg-emerald-500' };
            case GoodsStatus.IN_PREPARATION:
                return { text: 'In preparazione', dotColor: 'bg-orange-500' };
            case GoodsStatus.PENDING_PICKUP:
                return { text: 'Pronto ritiro', dotColor: 'bg-sky-500' };
            case GoodsStatus.PICKED_UP:
                return { text: 'Ritirato', dotColor: 'bg-slate-400' };
            default:
                return { text: 'Sconosciuto', dotColor: 'bg-slate-300' };
        }
    };
    
    const { text, dotColor } = getStatusInfo();
    
    const handleConfirmUndo = () => {
        if (undoConfig) {
            onUpdateStatus(item.id, undoConfig.targetStatus);
            setUndoConfig(null);
        }
    };
    
    const handleCopy = (text: string) => {
        navigator.clipboard.writeText(text).then(() => {
            showToast('Copiato!', 'success');
        }, () => {
            showToast('Errore copia', 'error');
        });
    };

    const handleShare = async () => {
        const statusInfo = getStatusInfo();
        const activityDate = ensureDate(item.updatedAt || item.createdAt);
        let shareText = `*Attività Magazzino*\n`;
        if (item.registrationNumber !== undefined) shareText += `N° Registrazione: ${item.registrationNumber}\n`;
        shareText += `${isIncoming ? 'Fornitore' : 'Cliente'}: ${item.party}\n`;
        shareText += `Stato: ${statusInfo.text}\n`;
        shareText += `Data: ${activityDate.toLocaleString('it-IT')}\n`;
        if (isIncoming && item.quantity) shareText += `Colli: ${item.quantity}\n`;
        if (!isIncoming && item.trackingInfo) shareText += `Tracking: ${item.trackingInfo}\n`;
        if (item.notes) shareText += `\nNote:\n${item.notes}\n`;
        // Scheda di sola lettura (si apre senza login, valida 7 giorni)
        let link = '';
        try {
            link = (await api<{ url: string }>('/api/share', { itemId: item.id })).url;
        } catch {
            link = `${window.location.origin}/${isIncoming ? 'entrate' : 'uscite'}?item=${encodeURIComponent(item.id)}`;
        }
        shareText += `\nScheda (valida 7 giorni): ${link}`;
        const shareData = { title: `Magazzino: ${item.party}`, text: shareText };

        if (navigator.share) {
            try { await navigator.share(shareData); }
            catch (error) {
                if (error instanceof Error && error.name === 'NotAllowedError') setPendingShare(shareData); // serve un secondo tocco
                else if (error instanceof Error && error.name !== 'AbortError') showToast('Errore condivisione', 'error');
            }
        } else {
            navigator.clipboard.writeText(shareText).then(() => showToast('Copiato con il link!', 'success'));
        }
    };
    const [pendingShare, setPendingShare] = useState<{ title: string; text: string } | null>(null);

    const isUrl = (text: string) => {
        try {
            if (!text.startsWith('http://') && !text.startsWith('https://')) new URL(`https://${text}`);
            else new URL(text);
            return true;
        } catch (_) { return false; }
    };

    const formatActivityDate = () => {
        const dateToUse = item.updatedAt || item.createdAt;
        if (!dateToUse) return 'N/A';
        const date = ensureDate(dateToUse);
        const prefix = item.updatedAt && item.updatedAt !== item.createdAt ? 'Aggiornato il: ' : 'Creato il: ';
        return `${prefix}${date.toLocaleDateString('it-IT')} ${date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
    };

    const renderActionButton = () => {
        if (isIncoming) {
            if (item.status === GoodsStatus.PENDING_LOAD) {
                return (
                    <button 
                        onClick={() => {
                            if (onPromoteToInventory) {
                                onPromoteToInventory(item);
                            } else {
                                onUpdateStatus(item.id, GoodsStatus.WAREHOUSED);
                            }
                        }} 
                        className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 shadow-sm transition-all"
                    >
                        <CheckCircleIcon className="w-4 h-4" /> Carica
                    </button>
                );
            }
            if (item.status === GoodsStatus.WAREHOUSED) {
                return (
                    <button 
                        onClick={() => setUndoConfig({
                            targetStatus: GoodsStatus.PENDING_LOAD,
                            dialogTitle: "Conferma Annullamento Carico",
                            dialogMessage: `Vuoi riportare ${item.party} allo stato "In attesa"?`
                        })} 
                        className="text-sm font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-1 transition-colors"
                    >
                        <UndoIcon className="w-4 h-4" /> Annulla carico
                    </button>
                );
            }
        }

        if (!isIncoming) {
            if (item.status === GoodsStatus.IN_PREPARATION) {
                const canMarkReady = item.isComplete !== false;
                return (
                    <div className="flex flex-col items-end gap-1.5 w-full sm:w-auto">
                        {!canMarkReady && (
                            <div className="flex items-center gap-1 text-[10px] font-bold text-amber-600 uppercase tracking-tighter bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                <ExclamationTriangleIcon className="w-3 h-3" /> Completa registrazione per sbloccare
                            </div>
                        )}
                        <button 
                            onClick={() => canMarkReady && onUpdateStatus(item.id, GoodsStatus.PENDING_PICKUP)} 
                            disabled={!canMarkReady}
                            className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold shadow-sm transition-all w-full sm:w-auto ${canMarkReady ? 'text-white bg-slate-900 hover:bg-slate-800' : 'text-slate-400 bg-slate-100 cursor-not-allowed border border-slate-200'}`}
                            title={!canMarkReady ? "La registrazione è incompleta. Usa il tasto Modifica per completarla." : "Segna come pronto"}
                        >
                            <CheckCircleIcon className="w-4 h-4" /> Pronto
                        </button>
                    </div>
                );
            }
            if (item.status === GoodsStatus.PENDING_PICKUP) {
                return (
                    <div className="flex items-center gap-2 w-full sm:w-auto">
                        <button 
                            onClick={() => setUndoConfig({
                                targetStatus: GoodsStatus.IN_PREPARATION,
                                dialogTitle: "Conferma Annullamento Pronto",
                                dialogMessage: `Vuoi riportare ${item.party} allo stato "In preparazione"?`
                            })} 
                            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors flex items-center gap-1 text-xs font-semibold" 
                            title="Annulla pronto"
                        >
                            <UndoIcon className="w-4 h-4" /> Annulla pronto
                        </button>
                        <button onClick={() => onUpdateStatus(item.id, GoodsStatus.PICKED_UP)} className="flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 shadow-sm transition-all">
                            <TruckIcon className="w-4 h-4" /> Ritirato
                        </button>
                    </div>
                );
            }
            if (item.status === GoodsStatus.PICKED_UP) {
                return (
                    <button 
                        onClick={() => setUndoConfig({
                            targetStatus: GoodsStatus.PENDING_PICKUP,
                            dialogTitle: "Conferma Annullamento Ritiro",
                            dialogMessage: `Vuoi riportare ${item.party} allo stato "Pronto ritiro"?`
                        })} 
                        className="text-sm font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-1 transition-colors"
                    >
                        <UndoIcon className="w-4 h-4" /> Annulla ritiro
                    </button>
                );
            }
        }
        return null;
    };

    return (
        <>
             {undoConfig && (
                <Modal title={undoConfig.dialogTitle} onClose={() => setUndoConfig(null)}>
                    <div className="p-6 text-center">
                        <p className="text-slate-700 mb-6 font-medium">{undoConfig.dialogMessage}</p>
                        <div className="flex justify-center gap-4">
                            <button onClick={() => setUndoConfig(null)} className="btn-secondary">No</button>
                            <button onClick={handleConfirmUndo} className="btn-primary bg-slate-900 hover:bg-slate-800">Sì, annulla</button>
                        </div>
                    </div>
                </Modal>
            )}

            {documentToPreview && (
                <DocumentPreviewModal 
                    document={documentToPreview}
                    onClose={() => setDocumentToPreview(null)}
                />
            )}

            {galleryConfig && (
                <ImageGalleryModal
                    item={item}
                    startIndex={galleryConfig.startIndex}
                    onClose={() => setGalleryConfig(null)}
                    onUpdatePhotoQuickNotes={onUpdatePhotoQuickNotes}
                />
            )}

            <div id={`item-${item.id}`} className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden hover:shadow-md transition-shadow duration-300">
                <div className="p-5">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4">
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                {item.registrationNumber !== undefined && (
                                    <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-600 border border-slate-200 px-2 py-0.5 rounded-md">
                                        N° {item.registrationNumber}
                                    </span>
                                )}
                                <h3 id={`item-party-${item.id}`} className="text-lg font-bold text-slate-900 truncate">{item.party}</h3>
                                {item.isComplete === false && (
                                    <span className="text-[9px] bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded border border-amber-200 font-black uppercase tracking-tighter">Incompleto</span>
                                )}
                                {item.isBoxed && (
                                    <span className="text-[9px] bg-slate-800 text-white px-1.5 py-0.5 rounded border border-slate-900 font-black uppercase tracking-tighter shadow-sm">Inscatolato</span>
                                )}
                                {item.isCourierBooked && (
                                    <span className="text-[9px] bg-blue-600 text-white px-1.5 py-0.5 rounded border border-blue-700 font-black uppercase tracking-tighter shadow-sm">Presa Fatta</span>
                                )}
                                {item.hasPedals && (
                                    <span className="text-[9px] bg-emerald-700 text-white px-1.5 py-0.5 rounded border border-emerald-800 font-black uppercase tracking-tighter shadow-sm">+ Pedali</span>
                                )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 text-sm text-slate-500">
                                <span>{formatActivityDate()}</span>
                                <span>•</span>
                                <span className="truncate max-w-[150px]">{item.createdBy || 'N/A'}</span>
                            </div>
                        </div>
                        <div className={`pl-2 pr-3 py-1 rounded-full text-xs font-semibold tracking-wide border border-slate-200 bg-white text-slate-700 flex items-center gap-2`}>
                            <span className={`w-2 h-2 rounded-full ${dotColor}`}></span>
                            {text}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                        <div className="md:col-span-7 space-y-4">
                            {item.quantity !== undefined && item.quantity !== null && (
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-400 uppercase w-20">Quantità</span>
                                    <span className="text-sm font-medium text-slate-900">{item.quantity}</span>
                                </div>
                            )}
                            {item.type === GoodsType.OUTGOING && item.trackingInfo && (() => {
                                const detected = detectCarrier(item.trackingInfo);
                                return (
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold text-slate-400 uppercase w-20 flex-shrink-0">Tracking</span>
                                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                                            {detected.url ? (
                                                <a 
                                                    href={detected.url} 
                                                    target="_blank" 
                                                    rel="noopener noreferrer" 
                                                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-slate-600 hover:underline bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg transition-colors truncate max-w-full"
                                                >
                                                    <span className="truncate">{item.trackingInfo}</span>
                                                    <span className="text-[9px] bg-slate-800 text-white font-black px-1.5 py-0.5 rounded-md uppercase tracking-wide">
                                                        {detected.name} ↗
                                                    </span>
                                                </a>
                                            ) : (
                                                <span className="text-sm text-slate-900 truncate font-semibold">{item.trackingInfo}</span>
                                            )}
                                            {detected.fallbackUrl && (
                                                <a 
                                                    href={detected.fallbackUrl} 
                                                    target="_blank" 
                                                    rel="noopener noreferrer" 
                                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline bg-white border border-slate-200 hover:bg-slate-50 px-2.5 py-1 rounded-lg transition-colors"
                                                    title="Cerca su 17track se il sito ufficiale fallisce o non trova la spedizione"
                                                >
                                                    🔍 Alternativa 17track
                                                </a>
                                            )}
                                            <button 
                                                onClick={() => handleCopy(item.trackingInfo!)} 
                                                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-md hover:bg-slate-100"
                                                title="Copia tracciamento"
                                            >
                                                <CopyIcon className="w-3.5 h-3.5"/>
                                            </button>
                                        </div>
                                    </div>
                                );
                            })()}
                            {item.notes && (
                                <div className="flex flex-col gap-2">
                                    <div className="flex items-center gap-2 px-1">
                                      <DocumentTextIcon className="w-3.5 h-3.5 text-slate-400" />
                                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Note Aggiuntive</span>
                                    </div>
                                    <p className="text-sm text-slate-700 leading-relaxed bg-slate-50/50 p-4 rounded-2xl border border-slate-100 shadow-inner italic whitespace-pre-wrap">
                                        {item.notes}
                                    </p>
                                </div>
                            )}
                        </div>

                        <div className="md:col-span-5">
                            {(item.photos.length > 0 || (item.documents && item.documents.length > 0)) ? (
                                <div className="space-y-4">
                                    {item.photos.length > 0 && (
                                        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
                                            {item.photos.map((photo, index) => (
                                                <button 
                                                    key={index}
                                                    onClick={() => setGalleryConfig({ startIndex: index })}
                                                    className="relative flex-shrink-0 w-20 h-20 rounded-xl overflow-hidden border-2 border-slate-100 hover:border-slate-300 transition-all shadow-sm"
                                                >
                                                    <img src={photo.thumbnailSrc || photo.src} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                                    {photo.quickNotes && <div className="absolute top-0 right-0 w-2.5 h-2.5 bg-slate-900 rounded-full border-2 border-white m-1" title="Ha note"></div>}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {item.documents && item.documents.length > 0 && (
                                        <div className="flex flex-wrap gap-2">
                                            {item.documents.map((doc, index) => (
                                                <button 
                                                    key={index} 
                                                    onClick={() => setDocumentToPreview(doc)}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors max-w-full uppercase tracking-tighter"
                                                >
                                                    <span className="truncate max-w-[120px]">{doc.name}</span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="h-full flex items-center justify-center sm:justify-end text-xs text-slate-300 italic">
                                    Nessun allegato
                                </div>
                            )}
                        </div>
                    </div>
                </div>
                
                <div className="bg-slate-50 px-5 py-3 border-t border-slate-100 flex flex-wrap justify-between items-center gap-3">
                    <div className="flex gap-2">
                        <button onClick={handleShare} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-white rounded-lg transition-colors border border-transparent hover:border-slate-200" title="Condividi">
                            <ShareIcon className="w-5 h-5" />
                        </button>
                        {pendingShare && createPortal(
                            <div className="fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center p-4 safe-overlay" onClick={() => setPendingShare(null)}>
                                <div className="w-full max-w-sm bg-white rounded-2xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
                                    <p className="font-bold text-slate-900">Link pronto</p>
                                    <p className="text-sm text-slate-500">La scheda di sola lettura è pronta da condividere.</p>
                                    <button className="btn-primary w-full py-3" onClick={async () => { const d = pendingShare; setPendingShare(null); try { await navigator.share(d); } catch { /* annullato */ } }}>Condividi</button>
                                    <button className="btn-secondary w-full" onClick={() => { navigator.clipboard.writeText(pendingShare.text).then(() => showToast('Copiato con il link!', 'success')); setPendingShare(null); }}>Copia testo e link</button>
                                </div>
                            </div>, document.body)}
                        <button onClick={() => onEdit(item)} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-white rounded-lg transition-colors border border-transparent hover:border-slate-200" title="Modifica">
                            <PencilIcon className="w-5 h-5" />
                        </button>
                    </div>
                    <div className="flex items-center gap-3 flex-grow justify-end">
                        {renderActionButton()}
                    </div>
                </div>

                {/* History Section */}
                {itemLogs.length > 0 && (
                    <div className="border-t border-slate-100">
                        <button 
                            onClick={() => setIsHistoryExpanded(!isHistoryExpanded)}
                            className="w-full px-5 py-3 flex items-center justify-between text-slate-500 hover:bg-slate-50 transition-colors"
                        >
                            <div className="flex items-center gap-2">
                                <ClockIcon className="w-4 h-4" />
                                <span className="text-xs font-bold uppercase tracking-wider">Cronologia Modifiche ({itemLogs.length})</span>
                            </div>
                            <ChevronDownIcon className={`w-5 h-5 transition-transform duration-300 ${isHistoryExpanded ? 'rotate-180' : ''}`} />
                        </button>
                        
                        {isHistoryExpanded && (
                            <div className="px-5 pb-5 pt-1 space-y-3 animate-slide-in-up">
                                {itemLogs.map((log, idx) => {
                                    const { icon } = getActionVisuals(log.action);
                                    return (
                                        <div key={log.id} className="flex gap-3 items-start relative">
                                            {idx < itemLogs.length - 1 && (
                                                <div className="absolute left-[11px] top-6 bottom-[-12px] w-0.5 bg-slate-100"></div>
                                            )}
                                            <div className="flex-shrink-0 w-6 h-6 rounded-full bg-white border border-slate-200 flex items-center justify-center z-10 shadow-sm">
                                                <div className="scale-[0.5] text-slate-500">
                                                    {icon}
                                                </div>
                                            </div>
                                            <div className="flex-grow min-w-0">
                                                <div className="flex justify-between items-center gap-2">
                                                    <p className="text-xs font-bold text-slate-900 truncate">
                                                        {log.userName || log.user.split('@')[0]}
                                                    </p>
                                                    <p className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                                                        {ensureDate(log.timestamp).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                                                    </p>
                                                </div>
                                                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                                    {humanizeDetails(log.details)}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </>
    );
});

interface HistoryListProps {
  items: GoodsItem[];
  type: GoodsType;
  onUpdateStatus: (id: string, newStatus: GoodsStatus) => void;
  onBulkUpdateStatus?: (ids: string[], newStatus: GoodsStatus) => Promise<void>;
  onPromoteToInventory?: (item: GoodsItem) => void;
  onUpdatePhotoQuickNotes: (itemId: string, photoIndex: number, quickNotes: string) => Promise<void>;
  onEdit: (item: GoodsItem, list?: GoodsItem[]) => void;
  itemIdToFocus?: string | null;
  onFocusHandled: () => void;
  initialFilterStatus?: GoodsStatus | 'ALL';
  logs: HistoryLog[];
}

const HistoryList: React.FC<HistoryListProps> = ({ items, type, onUpdateStatus, onBulkUpdateStatus, onPromoteToInventory, onUpdatePhotoQuickNotes, onEdit, itemIdToFocus, onFocusHandled, initialFilterStatus, logs }) => {
  const [sortByDate, setSortByDate] = useState<'asc' | 'desc'>('desc');
  const [filterByStatus, setFilterByStatus] = useState<GoodsStatus | 'ALL'>(initialFilterStatus || 'ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const [isBulkConfirmOpen, setIsBulkConfirmOpen] = useState(false);
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  const readyToPickupItems = useMemo(() => {
    if (type !== GoodsType.OUTGOING) return [];
    return items.filter(item => item.type === GoodsType.OUTGOING && item.status === GoodsStatus.PENDING_PICKUP);
  }, [items, type]);

  const handleBulkPickup = async () => {
    if (readyToPickupItems.length === 0) return;
    setIsBulkUpdating(true);
    try {
      const ids = readyToPickupItems.map(item => item.id);
      if (onBulkUpdateStatus) {
        await onBulkUpdateStatus(ids, GoodsStatus.PICKED_UP);
      } else {
        for (const id of ids) {
          await onUpdateStatus(id, GoodsStatus.PICKED_UP);
        }
      }
      setIsBulkConfirmOpen(false);
    } catch (e) {
      console.error("Bulk pickup error:", e);
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const handleSortChange = (sort: 'asc' | 'desc') => {
    setSortByDate(sort);
    setCurrentPage(1);
  };

  const handleFilterChange = (status: GoodsStatus | 'ALL') => {
    setFilterByStatus(status);
    setCurrentPage(1);
  };

  const [isLoadingFake, setIsLoadingFake] = useState(false);

  const isIncoming = type === GoodsType.INCOMING;
  const title = isIncoming ? 'Merce in Entrata' : 'Merce in Uscita';

  const statusOptions: { value: GoodsStatus; label: string }[] = isIncoming
    ? [
          { value: GoodsStatus.PENDING_LOAD, label: 'In attesa di carico' },
          { value: GoodsStatus.WAREHOUSED, label: 'Caricato a magazzino' },
      ]
    : [
          { value: GoodsStatus.IN_PREPARATION, label: 'In preparazione' },
          { value: GoodsStatus.PENDING_PICKUP, label: 'Pronto per il ritiro' },
          { value: GoodsStatus.PICKED_UP, label: 'Ritirato dal corriere' },
      ];

  // Applica il filtro arrivato dal link solo quando cambia il link,
  // non ogni volta che l'utente sceglie un altro filtro dal menu.
  useEffect(() => {
    setFilterByStatus(initialFilterStatus || 'ALL');
    setCurrentPage(1);
  }, [initialFilterStatus]);

  const logsByItemId = useMemo(() => {
    const map = new Map<string, HistoryLog[]>();
    logs.forEach((log) => {
      if (!log.itemId) return;
      const existing = map.get(log.itemId);
      if (existing) existing.push(log);
      else map.set(log.itemId, [log]);
    });
    map.forEach((list) => {
      if (list.length > 1) {
        list.sort((a, b) => ensureDate(b.timestamp).getTime() - ensureDate(a.timestamp).getTime());
      }
    });
    return map;
  }, [logs]);

  const processedItems = useMemo(() => {
    return items
        .filter(item => item.type === type)
        .filter(item => filterByStatus === 'ALL' || item.status === filterByStatus)
        .sort((a, b) => {
            const dateA = ensureDate(a.updatedAt || a.createdAt).getTime();
            const dateB = ensureDate(b.updatedAt || b.createdAt).getTime();
            return sortByDate === 'desc' ? dateB - dateA : dateA - dateB;
        });
  }, [items, type, filterByStatus, sortByDate]);

  useEffect(() => {
    if (itemIdToFocus && processedItems.length > 0) {
        const index = processedItems.findIndex(i => i.id === itemIdToFocus);
        if (index !== -1) {
            const targetPage = Math.ceil((index + 1) / ITEMS_PER_PAGE);
            if (currentPage !== targetPage) {
                setTimeout(() => setCurrentPage(targetPage), 0);
            }
            setTimeout(() => {
                const element = document.getElementById(`item-${itemIdToFocus}`);
                if (element) {
                    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    element.classList.add('highlight-focus');
                    setTimeout(() => element.classList.remove('highlight-focus'), 3000);
                }
                onFocusHandled();
            }, 300);
        }
    }
  }, [itemIdToFocus, onFocusHandled, processedItems, currentPage]);
  
  const handleRefresh = async () => {
    setIsLoadingFake(true);
    await new Promise(resolve => setTimeout(resolve, 1500));
    setIsLoadingFake(false);
  };

  const editInList = React.useCallback((it: GoodsItem) => onEdit(it, processedItems), [onEdit, processedItems]);
  const totalPages = Math.ceil(processedItems.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const currentItems = processedItems.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  return (
    <PullToRefresh onRefresh={handleRefresh}>
        {isBulkConfirmOpen && (
            <Modal title="Conferma Ritiro di Gruppo" onClose={() => setIsBulkConfirmOpen(false)}>
                <div className="p-6 text-center">
                    <p className="text-slate-700 mb-6 font-medium">
                        Sei sicuro di voler contrassegnare tutte le {readyToPickupItems.length} spedizioni pronte come "Ritirate"?
                    </p>
                    <div className="flex justify-center gap-4">
                        <button onClick={() => setIsBulkConfirmOpen(false)} className="btn-secondary" disabled={isBulkUpdating}>
                            No
                        </button>
                        <button 
                            onClick={handleBulkPickup} 
                            className="btn-primary bg-emerald-700 hover:bg-emerald-800 text-white"
                            disabled={isBulkUpdating}
                        >
                            {isBulkUpdating ? 'Aggiornamento...' : 'Sì, ritirate tutte'}
                        </button>
                    </div>
                </div>
            </Modal>
        )}
        <div className="animate-fade-in pb-12">
        <div className="max-w-5xl mx-auto">
            <div className="mb-6">
                <h1 className="text-3xl font-bold text-slate-900 tracking-tight">{title}</h1>
                <p className="text-slate-500 mt-1">Gestisci lo storico e lo stato delle spedizioni.</p>
            </div>

            {readyToPickupItems.length > 0 && (
                <div className="mb-6 bg-emerald-50 border border-emerald-200 p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 animate-slide-in-up shadow-sm">
                    <div className="flex items-center gap-3">
                        <div className="bg-emerald-100 p-2 rounded-xl text-emerald-800 flex-shrink-0">
                            <TruckIcon className="w-6 h-6" />
                        </div>
                        <div>
                            <p className="text-sm font-bold text-emerald-900">Spedizioni Pronte per il Ritiro</p>
                            <p className="text-xs text-emerald-700">Ci sono {readyToPickupItems.length} spedizioni contrassegnate come "Pronto ritiro".</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsBulkConfirmOpen(true)}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl shadow-md transition-all active:scale-95 cursor-pointer"
                    >
                        <CheckCircleIcon className="w-5 h-5" />
                        Segna tutti come Ritirati
                    </button>
                </div>
            )}

            <div className="mb-6 bg-white p-2 rounded-xl shadow-sm border border-slate-200 flex flex-wrap gap-2">
                <div className="flex-1 min-w-[150px]">
                    <select
                        value={sortByDate}
                        onChange={(e) => handleSortChange(e.target.value as 'asc' | 'desc')}
                        className="block w-full py-2 px-3 bg-slate-50 border-0 rounded-lg text-sm text-slate-700 font-medium focus:ring-2 focus:ring-slate-800 cursor-pointer hover:bg-slate-100 transition-colors"
                    >
                        <option value="desc">📅 Più recenti</option>
                        <option value="asc">📅 Meno recenti</option>
                    </select>
                </div>
                <div className="flex-1 min-w-[200px]">
                    <select
                        value={filterByStatus}
                        onChange={(e) => handleFilterChange(e.target.value as GoodsStatus | 'ALL')}
                        className="block w-full py-2 px-3 bg-slate-50 border-0 rounded-lg text-sm text-slate-700 font-medium focus:ring-2 focus:ring-slate-800 cursor-pointer hover:bg-slate-100 transition-colors"
                    >
                        <option value="ALL">📦 Tutti gli stati</option>
                        {statusOptions.map(option => (
                            <option key={option.value} value={option.value}>• {option.label}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="space-y-6">
            {isLoadingFake ? (
                <Skeleton count={3} type="card" />
            ) : currentItems.length > 0 ? (
                currentItems.map(item => (
                    <HistoryItem 
                        key={item.id} 
                        item={item} 
                        onUpdateStatus={onUpdateStatus}
                        onPromoteToInventory={onPromoteToInventory} 
                        onUpdatePhotoQuickNotes={onUpdatePhotoQuickNotes} 
                        onEdit={editInList} 
                        itemLogs={logsByItemId.get(item.id) || EMPTY_LOGS}
                    />
                ))
            ) : (
                <div className="flex flex-col items-center justify-center py-16 px-6 bg-white rounded-2xl shadow-sm border border-slate-200 border-dashed">
                <div className="bg-slate-50 p-4 rounded-full mb-4">
                    <div className="text-slate-300">
                        {isIncoming ? <DownloadIcon className="w-8 h-8"/> : <UploadIcon className="w-8 h-8"/>}
                    </div>
                </div>
                <p className="text-slate-500 font-medium">Nessuna registrazione trovata.</p>
                <p className="text-sm text-slate-400 mt-1">Prova a cambiare i filtri di ricerca.</p>
                </div>
            )}
            </div>

            {!isLoadingFake && processedItems.length > ITEMS_PER_PAGE && (
                <div className="flex justify-center items-center gap-4 mt-10">
                    <button
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        className="flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                    >
                        <ArrowLeftIcon className="w-4 h-4" /> Precedente
                    </button>
                    <span className="text-sm text-slate-500 font-medium bg-white px-3 py-1 rounded-md border border-slate-100">
                        {currentPage} / {totalPages}
                    </span>
                    <button
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        disabled={currentPage === totalPages}
                        className="flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                    >
                        Successiva <ArrowRightIcon className="w-4 h-4" />
                    </button>
                </div>
            )}
        </div>
        </div>
    </PullToRefresh>
  );
};

export { HistoryList };
export default HistoryList;
