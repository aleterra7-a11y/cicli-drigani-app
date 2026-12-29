
import React, { useState, useRef, useEffect } from 'react';
import { GoodsItem, GoodsType, Photo, Document } from '../lib/types';
import { CameraIcon, UploadFileIcon, CloseIcon, TrashIcon, DocumentTextIcon, FilePdfIcon, FileWordIcon, CheckCircleIcon, ExclamationTriangleIcon, UserIcon } from './Icons';
import CameraCapture from './CameraCapture';
import Modal from './Modal';
import { fileToDataUrl, createThumbnail } from '../utils/file';
import { useToast } from '../contexts/ToastContext';
import { detectCarrier, CARRIERS, generateCarrierUrl } from '../utils/tracking';
import DocumentPreviewModal from './DocumentPreviewModal';

const parseDateSafe = (dateVal: any): Date | null => {
  if (!dateVal) return null;
  if (dateVal instanceof Date) return isNaN(dateVal.getTime()) ? null : dateVal;
  if (typeof dateVal.toDate === 'function') {
    const d = dateVal.toDate();
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof dateVal === 'object' && typeof dateVal.seconds === 'number') {
    const d = new Date(dateVal.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(dateVal);
  return isNaN(d.getTime()) ? null : d;
};

const toDateInputString = (dateVal: any): string => {
  const d = parseDateSafe(dateVal);
  return d ? d.toISOString().split('T')[0] : '';
};

interface GoodsItemEditorProps {
  item: GoodsItem;
  onSave: (
    itemId: string, 
    party: string,
    photos: Photo[], 
    notes: string, 
    quantity: number | undefined, 
    trackingInfo: string | undefined, 
    keptDocuments: Document[], 
    newDocumentFiles: File[],
    isComplete?: boolean,
    deliveryDeadline?: string,
    isBoxed?: boolean,
    isCustomsRequired?: boolean,
    customsDocStatus?: 'PENDING' | 'READY',
    isCourierBooked?: boolean,
    hasPedals?: boolean,
    after?: 'prev' | 'next'
  ) => void;
  onCancel: () => void;
  /** Per chi ospita l'editor: sapere se ci sono modifiche e poterle salvare (es. alla chiusura) */
  apiRef?: React.MutableRefObject<{ hasChanges: boolean; save: () => void } | null>;
  onDelete: (itemId: string) => void;
  isSaving: boolean;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  canNavigatePrev?: boolean;
  canNavigateNext?: boolean;
  prevLabel?: string;
  nextLabel?: string;
}

const GoodsItemEditor: React.FC<GoodsItemEditorProps> = ({
  item,
  onSave,
  onCancel,
  onDelete,
  isSaving,
  onNavigatePrev,
  onNavigateNext,
  canNavigatePrev = false,
  canNavigateNext = false,
  prevLabel,
  nextLabel,
  apiRef,
}) => {
  const [party, setParty] = useState<string>(item.party || '');
  const [photos, setPhotos] = useState<Photo[]>(item.photos || []);
  const [notes, setNotes] = useState<string>(item.notes || '');
  const [quantity, setQuantity] = useState<string>(item.quantity?.toString() ?? ''); 
  const [trackingInfo, setTrackingInfo] = useState<string>(item.trackingInfo || '');
  const [deliveryDeadline, setDeliveryDeadline] = useState<string>(() => toDateInputString(item.deliveryDeadline));
  const [isComplete, setIsComplete] = useState<boolean>(item.isComplete ?? true);
  const [isBoxed, setIsBoxed] = useState<boolean>(item.isBoxed ?? false);
  const [isCourierBooked, setIsCourierBooked] = useState<boolean>(item.isCourierBooked ?? false);
  const [hasPedals, setHasPedals] = useState<boolean>(item.hasPedals ?? false);
  const [isCustomsRequired, setIsCustomsRequired] = useState<boolean>(item.isCustomsRequired ?? false);
  const [customsDocStatus, setCustomsDocStatus] = useState<'PENDING' | 'READY'>(item.customsDocStatus || 'PENDING');
  const [hasUserToggledCustoms, setHasUserToggledCustoms] = useState(false);
  
  const [keptDocuments, setKeptDocuments] = useState<Document[]>(item.documents || []);
  const [newDocumentFiles, setNewDocumentFiles] = useState<File[]>([]);
  const [documentToPreview, setDocumentToPreview] = useState<{name: string, url: string, type: string} | null>(null);

  const [error, setError] = useState('');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [showConfirmDeleteModal, setShowConfirmDeleteModal] = useState(false);
  const [photoToDeleteIndex, setPhotoToDeleteIndex] = useState<number | null>(null);
  const [pendingNavDirection, setPendingNavDirection] = useState<'prev' | 'next' | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  // Auto-rilevamento spedizioni extra-UE / doganali in fase di modifica
  useEffect(() => {
    if (item.type === GoodsType.OUTGOING && !hasUserToggledCustoms) {
      const text = `${party} ${notes}`.toLowerCase();
      const hasSwiss = text.includes('svizzera') || text.includes('switzerland') || text.includes('swiss');
      if (hasSwiss && !isCustomsRequired) {
        setIsCustomsRequired(true);
        showToast("Rilevato potenziale controllo doganale: abilito documenti dogana.", "info");
      }
    }
  }, [party, notes, item.type, isCustomsRequired, hasUserToggledCustoms, showToast]);

  useEffect(() => {
    const currentPhotos = item.photos || [];
    const photosChanged =
      photos.length !== currentPhotos.length ||
      photos.some((p, i) => p.src !== currentPhotos[i].src || (p.quickNotes || '') !== (currentPhotos[i].quickNotes || ''));
    const currentNotes = item.notes || '';
    const notesChanged = notes !== currentNotes;
    const quantityChanged = (item.quantity?.toString() ?? '') !== quantity;
    const trackingChanged = trackingInfo !== (item.trackingInfo || '');
    const currentDocs = item.documents || [];
    const documentsChanged =
      newDocumentFiles.length > 0 ||
      keptDocuments.length !== currentDocs.length ||
      keptDocuments.some((d, i) => d.name !== currentDocs[i].name || d.url !== currentDocs[i].url || d.type !== currentDocs[i].type);
    const partyChanged = party.trim() !== item.party;
    const completionChanged = isComplete !== (item.isComplete ?? true);
    
    const initialDeadline = toDateInputString(item.deliveryDeadline);
    const deadlineChanged = deliveryDeadline !== initialDeadline;
    const boxedChanged = isBoxed !== (item.isBoxed ?? false);
    const courierBookedChanged = isCourierBooked !== (item.isCourierBooked ?? false);
    const pedalsChanged = hasPedals !== (item.hasPedals ?? false);
    
    const customsRequiredChanged = isCustomsRequired !== (item.isCustomsRequired ?? false);
    const customsStatusChanged = customsDocStatus !== (item.customsDocStatus || 'PENDING');

    setHasChanges(photosChanged || notesChanged || documentsChanged || (item.type === GoodsType.INCOMING && quantityChanged) || (item.type === GoodsType.OUTGOING && trackingChanged) || partyChanged || completionChanged || deadlineChanged || boxedChanged || courierBookedChanged || pedalsChanged || customsRequiredChanged || customsStatusChanged);
  }, [photos, notes, quantity, trackingInfo, item, keptDocuments, newDocumentFiles, party, isComplete, deliveryDeadline, isBoxed, isCourierBooked, hasPedals, isCustomsRequired, customsDocStatus]);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
        setIsProcessing(true);
        try {
            const dataUrlPromises = Array.from(files).map(fileToDataUrl);
            const newPhotoDataUrls = await Promise.all(dataUrlPromises);
            const newPhotosPromises = newPhotoDataUrls.map(async src => {
                const thumbnailSrc = await createThumbnail(src, 400, 400);
                return { src, thumbnailSrc, quickNotes: '' };
            });
            const newPhotos = await Promise.all(newPhotosPromises);
            setPhotos(prev => [...prev, ...newPhotos]);
        } catch (err) {
            setError("Errore durante l'elaborazione dell'immagine.");
        } finally {
            setIsProcessing(false);
        }
        event.target.value = '';
    }
  };

  const handlePdfChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files) {
        setNewDocumentFiles(prev => [...prev, ...Array.from(files)]);
    }
    event.target.value = '';
  };

  const handlePhotosConfirmed = async (newPhotoSrcs: string[]) => {
    setIsCameraOpen(false);
    const newPhotosPromises = newPhotoSrcs.map(async src => {
        const thumbnailSrc = await createThumbnail(src, 400, 400);
        return { src, thumbnailSrc, quickNotes: '' };
    });
    const newPhotos = await Promise.all(newPhotosPromises);
    setPhotos(prev => [...prev, ...newPhotos]);
  };

  const confirmPhotoDeletion = () => {
    if (photoToDeleteIndex !== null) {
      setPhotos(prev => prev.filter((_, index) => index !== photoToDeleteIndex));
      setPhotoToDeleteIndex(null);
    }
  };
  
  const removeKeptDocument = (indexToRemove: number) => {
    setKeptDocuments(prev => prev.filter((_, index) => index !== indexToRemove));
  };
  
  const removeNewDocumentFile = (indexToRemove: number) => {
    setNewDocumentFiles(prev => prev.filter((_, index) => index !== indexToRemove));
  };

  const handlePreviewNewFile = (file: File) => {
      const url = URL.createObjectURL(file);
      setDocumentToPreview({ name: file.name, url, type: file.type });
  };

  const handleSave = (after?: 'prev' | 'next') => {
    if (!party.trim()) {
        setError('Il nome è obbligatorio.');
        return;
    }
    const parsedQuantity = parseInt(quantity, 10);
    const finalDeadline = deliveryDeadline ? new Date(deliveryDeadline).toISOString() : '';
    onSave(
      item.id, 
      party.trim(), 
      photos, 
      notes, 
      !isNaN(parsedQuantity) ? parsedQuantity : undefined, 
      trackingInfo, 
      keptDocuments, 
      newDocumentFiles, 
      isComplete, 
      finalDeadline, 
      isBoxed,
      isCustomsRequired,
      isCustomsRequired ? customsDocStatus : undefined,
      isCourierBooked,
      hasPedals,
      after
    );
  };
  if (apiRef) apiRef.current = { hasChanges, save: () => handleSave() };
  
  const handleDeleteClick = () => setShowConfirmDeleteModal(true);
  const confirmDeletion = () => {
    onDelete(item.id);
    setShowConfirmDeleteModal(false);
  };

  const triggerFileUpload = () => fileInputRef.current?.click();
  const triggerPdfUpload = () => pdfInputRef.current?.click();

  const getFileIcon = (file: File | Document) => {
    const type = 'type' in file ? file.type : '';
    const name = file.name;
    if (type === 'application/pdf' || name.endsWith('.pdf')) return <FilePdfIcon className="w-6 h-6 text-red-600 flex-shrink-0" />;
    if (type.includes('wordprocessingml') || name.endsWith('.docx')) return <FileWordIcon className="w-6 h-6 text-blue-600 flex-shrink-0" />;
    return <DocumentTextIcon className="w-6 h-6 text-slate-500 flex-shrink-0" />;
  };

  const handleRequestNavigate = (direction: 'prev' | 'next') => {
    if (direction === 'prev' && (!canNavigatePrev || !onNavigatePrev)) return;
    if (direction === 'next' && (!canNavigateNext || !onNavigateNext)) return;
    if (hasChanges) {
      setPendingNavDirection(direction);
      return;
    }
    if (direction === 'prev') onNavigatePrev?.();
    else onNavigateNext?.();
  };

  const saveAndNavigate = () => {
    const dir = pendingNavDirection;
    setPendingNavDirection(null);
    if (dir) handleSave(dir);
  };

  const confirmDiscardAndNavigate = () => {
    const dir = pendingNavDirection;
    setPendingNavDirection(null);
    if (dir === 'prev') onNavigatePrev?.();
    else if (dir === 'next') onNavigateNext?.();
  };

  const hasNavigationControls = Boolean(onNavigatePrev || onNavigateNext);

  return (
    <>
      {isCameraOpen && <CameraCapture onConfirm={handlePhotosConfirmed} onClose={() => setIsCameraOpen(false)} />}
      
      {documentToPreview && (
          <DocumentPreviewModal 
            document={documentToPreview} 
            onClose={() => {
                if (documentToPreview.url.startsWith('blob:')) URL.revokeObjectURL(documentToPreview.url);
                setDocumentToPreview(null);
            }} 
          />
      )}

      {showConfirmDeleteModal && (
        <Modal title="Conferma Eliminazione" onClose={() => setShowConfirmDeleteModal(false)}>
          <div className="p-6 text-center">
            <p className="text-lg text-slate-800 mb-6">Sei sicuro di voler eliminare questa registrazione?</p>
            <div className="flex justify-center gap-4">
              <button onClick={() => setShowConfirmDeleteModal(false)} className="btn-secondary">Annulla</button>
              <button onClick={confirmDeletion} disabled={isSaving} className="px-6 py-2 rounded-lg text-white bg-red-600 hover:bg-red-700 disabled:bg-red-300">
                {isSaving ? 'Eliminazione...' : 'Elimina'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {photoToDeleteIndex !== null && (
        <Modal title="Conferma Eliminazione Foto" onClose={() => setPhotoToDeleteIndex(null)} zIndex={60}>
          <div className="p-6 text-center">
            <p className="text-slate-700 mb-6 font-medium">Sei sicuro di voler rimuovere questa foto dalla registrazione?</p>
            <div className="flex justify-center gap-4">
              <button onClick={() => setPhotoToDeleteIndex(null)} className="btn-secondary">Annulla</button>
              <button onClick={confirmPhotoDeletion} className="px-6 py-2 rounded-lg text-white bg-red-600 hover:bg-red-700 font-bold shadow-sm">
                Elimina
              </button>
            </div>
          </div>
        </Modal>
      )}

      {pendingNavDirection !== null && (
        <Modal title="Modifiche non salvate" onClose={() => setPendingNavDirection(null)} zIndex={60}>
          <div className="p-6 text-center">
            <p className="text-slate-700 mb-6 font-medium">Hai modificato questa registrazione. Vuoi salvare prima di passare all'altra?</p>
            <div className="flex flex-col gap-2">
              <button onClick={saveAndNavigate} disabled={isSaving} className="btn-primary w-full py-3">Salva e vai</button>
              <button onClick={confirmDiscardAndNavigate} className="w-full py-2.5 rounded-xl text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100">Non salvare e vai</button>
              <button onClick={() => setPendingNavDirection(null)} className="btn-secondary w-full">Rimani qui</button>
            </div>
          </div>
        </Modal>
      )}

      <div className="p-6 space-y-6">
        {(item.registrationNumber !== undefined || hasNavigationControls) && (
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 bg-slate-100/80 border border-slate-200/80 px-3 py-1.5 rounded-xl">
            <span className="font-medium text-slate-500 truncate">
              N° Registrazione:
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {hasNavigationControls && (
                <button
                  type="button"
                  onClick={() => handleRequestNavigate('prev')}
                  disabled={!canNavigatePrev || isSaving}
                  className="w-8 h-8 flex items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
                  title={prevLabel ? `Precedente (${prevLabel})` : 'Registrazione precedente'}
                  aria-label="Registrazione precedente"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
              )}
              <span className="font-mono font-bold text-slate-700 bg-white px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] min-w-[64px] text-center">
                {item.registrationNumber !== undefined ? `N° ${item.registrationNumber}` : `#${item.id.slice(-4).toUpperCase()}`}
              </span>
              {hasNavigationControls && (
                <button
                  type="button"
                  onClick={() => handleRequestNavigate('next')}
                  disabled={!canNavigateNext || isSaving}
                  className="w-8 h-8 flex items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
                  title={nextLabel ? `Successiva (${nextLabel})` : 'Registrazione successiva'}
                  aria-label="Registrazione successiva"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        )}

        <div>
          <label htmlFor="party-editor" className="block text-sm font-bold text-slate-700 mb-1">
            {item.type === GoodsType.INCOMING ? 'Fornitore' : 'Vettore/Cliente'}
          </label>
           <input
              id="party-editor"
              type="text"
              value={party}
              onChange={(e) => setParty(e.target.value)}
              className="mt-1 block w-full px-3 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg shadow-sm focus:ring-2 focus:ring-slate-400 sm:text-base font-semibold"
            />
          <p className="text-xs text-slate-500 mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span>Registrato il: {parseDateSafe(item.createdAt)?.toLocaleString('it-IT') || 'N/D'}</span>
            {(item.createdByName || item.createdBy) && (
              <>
                <span className="text-slate-300">•</span>
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                  <span>{item.createdByName || item.createdBy.split('@')[0]}</span>
                </span>
              </>
            )}
          </p>
        </div>

        {item.type === GoodsType.OUTGOING && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <label className="block text-sm font-bold text-slate-800">
                    Stato Registrazione
                </label>
                <div className="grid grid-cols-2 gap-3">
                    <button
                        type="button"
                        onClick={() => setIsComplete(true)}
                        className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold transition-all border ${isComplete === true ? 'bg-slate-900 text-white border-slate-900 shadow-md' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                    >
                        <CheckCircleIcon className="w-4 h-4" />
                        Completa
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsComplete(false)}
                        className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold transition-all border ${isComplete === false ? 'bg-amber-600 text-white border-amber-600 shadow-md' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                    >
                        <ExclamationTriangleIcon className="w-4 h-4" />
                        Incompleta
                    </button>
                </div>
            </div>
        )}
        {item.type === GoodsType.OUTGOING && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3">
              <div>
                <label htmlFor="delivery-deadline-editor" className="block text-sm font-bold text-slate-700 mb-1">Data di Evasione Prevista</label>
                <input 
                  id="delivery-deadline-editor"
                  type="date" 
                  value={deliveryDeadline} 
                  onChange={e => setDeliveryDeadline(e.target.value)} 
                  className="input-modern" 
                />
                {deliveryDeadline && (
                  <div className="mt-1.5 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setDeliveryDeadline('')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200/60 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer shadow-2xs"
                      title="Rimuovi data di evasione prevista"
                    >
                      <CloseIcon className="w-3.5 h-3.5" />
                      <span>Rimuovi data</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 pb-1">
                <label className="flex items-center gap-2.5 cursor-pointer bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl hover:bg-slate-100 transition-colors w-full">
                  <input
                    type="checkbox"
                    checked={isBoxed}
                    onChange={(e) => setIsBoxed(e.target.checked)}
                    className="w-4 h-4 text-slate-800 border-slate-300 rounded focus:ring-slate-400 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-700 select-none">Prodotto Inscatolato</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl hover:bg-slate-100 transition-colors w-full">
                  <input
                    type="checkbox"
                    checked={isCustomsRequired}
                    onChange={(e) => {
                      setIsCustomsRequired(e.target.checked);
                      setHasUserToggledCustoms(true);
                    }}
                    className="w-4 h-4 text-indigo-600 border-indigo-300 rounded focus:ring-indigo-400 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-700 select-none flex items-center gap-1">
                    Documenti Dogana
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl hover:bg-slate-100 transition-colors w-full">
                  <input
                    type="checkbox"
                    checked={isCourierBooked}
                    onChange={(e) => setIsCourierBooked(e.target.checked)}
                    className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-400 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-700 select-none">Presa Corriere Fatta</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl hover:bg-slate-100 transition-colors w-full">
                  <input
                    type="checkbox"
                    checked={hasPedals}
                    onChange={(e) => setHasPedals(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 border-slate-300 rounded focus:ring-emerald-400 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-700 select-none">Pedali Aggiunti</span>
                </label>
              </div>
            </div>

            {isCustomsRequired && (
              <div className="flex items-center gap-4 bg-indigo-50/50 border border-indigo-100 px-3.5 py-2 rounded-xl mt-1 animate-fade-in w-full">
                <span className="text-[10px] text-indigo-800 font-extrabold uppercase tracking-wider">Documenti Dogana:</span>
                <div className="flex items-center gap-5">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="customsDocStatusEdit"
                      value="PENDING"
                      checked={customsDocStatus === 'PENDING'}
                      onChange={() => setCustomsDocStatus('PENDING')}
                      className="text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                    />
                    <span>Da Preparare</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="customsDocStatusEdit"
                      value="READY"
                      checked={customsDocStatus === 'READY'}
                      onChange={() => setCustomsDocStatus('READY')}
                      className="text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                    />
                    <span className="text-emerald-700 font-extrabold">Pronti!</span>
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">Foto</label>
          <div className="flex gap-3">
             <input type="file" accept="image/*" ref={fileInputRef} onChange={handleFileChange} className="hidden" multiple />
            <button onClick={triggerFileUpload} disabled={isProcessing} className="btn-secondary flex items-center gap-2 text-xs"><UploadFileIcon /> Carica</button>
             <button onClick={() => setIsCameraOpen(true)} disabled={isProcessing} className="btn-secondary flex items-center gap-2 text-xs"><CameraIcon /> Scatta</button>
          </div>
          {photos.length > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-3">
              {photos.map((photo, index) => (
                <div key={index} className="relative group">
                  <img 
                    src={photo.thumbnailSrc || photo.src} 
                    alt={`Foto ${index + 1}`} 
                    className="w-full h-20 object-cover rounded-lg border border-slate-200 cursor-zoom-in hover:brightness-90 transition-all" 
                    onClick={() => setDocumentToPreview({ name: `Foto ${index + 1}`, url: photo.src, type: 'image/jpeg' })}
                  />
                  <button 
                    onClick={(e) => {
                        e.stopPropagation();
                        setPhotoToDeleteIndex(index);
                    }} 
                    className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 shadow-md opacity-0 group-hover:opacity-100 transition-opacity z-10"
                  >
                    <CloseIcon className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">Documenti</label>
            <div className="space-y-2">
                {keptDocuments.map((doc, index) => (
                    <div key={index} className="flex items-center justify-between p-2 bg-slate-50 rounded-lg border border-slate-200">
                        <button 
                            type="button" 
                            onClick={() => setDocumentToPreview(doc)}
                            className="flex items-center gap-2 min-w-0 flex-grow text-left hover:bg-slate-100 p-1 rounded transition-colors"
                        >
                            {getFileIcon(doc)}
                            <span className="text-xs font-medium truncate">{doc.name}</span>
                        </button>
                        <button onClick={() => removeKeptDocument(index)} className="text-slate-400 hover:text-red-500 ml-2"><CloseIcon className="w-4 h-4"/></button>
                    </div>
                ))}
                {newDocumentFiles.map((file, index) => (
                    <div key={index} className="flex items-center justify-between p-2 bg-sky-50 rounded-lg border border-sky-200">
                        <button 
                            type="button"
                            onClick={() => handlePreviewNewFile(file)}
                            className="flex items-center gap-2 min-w-0 flex-grow text-left hover:bg-sky-100 p-1 rounded transition-colors"
                        >
                            {getFileIcon(file)}
                            <span className="text-xs font-medium text-sky-800 truncate">{file.name}</span>
                        </button>
                        <button onClick={() => removeNewDocumentFile(index)} className="text-sky-400 hover:text-red-500 ml-2"><CloseIcon className="w-4 h-4"/></button>
                    </div>
                ))}
                <input type="file" accept=".pdf,.doc,.docx" ref={pdfInputRef} onChange={handlePdfChange} className="hidden" multiple/>
                <button onClick={triggerPdfUpload} className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1.5 mt-2">+ Aggiungi Documento</button>
            </div>
        </div>

        {item.type === GoodsType.OUTGOING && (
            <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Tracking Spedizione</label>
                <input type="text" value={trackingInfo} onChange={e => setTrackingInfo(e.target.value)} className="input-modern" placeholder="Es. Link BRT, GLS..." />
                {trackingInfo.trim() && (() => {
                  const detected = detectCarrier(trackingInfo);
                  return (
                    <div className="mt-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 font-medium">Corriere Rilevato:</span>
                        <span className="font-bold text-slate-900 bg-slate-200/60 px-2 py-0.5 rounded-full uppercase tracking-wider scale-90 origin-right">
                          {detected.name}
                        </span>
                      </div>
                      {detected.url && (
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/65">
                          <div className="flex items-center gap-3">
                            <a 
                              href={detected.url} 
                              target="_blank" 
                              rel="noopener noreferrer" 
                              className="text-xs font-bold text-slate-800 hover:text-slate-600 underline flex items-center gap-1"
                            >
                              Apri sito ufficiale ↗
                            </a>
                            {detected.fallbackUrl && (
                              <a 
                                href={detected.fallbackUrl} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="text-xs font-bold text-slate-500 hover:text-slate-700 underline flex items-center gap-1 border-l border-slate-300 pl-3"
                              >
                                Alternativa 17track 🔍
                              </a>
                            )}
                          </div>
                          {!detected.isUrl && detected.detectedCode && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              Codice: {detected.detectedCode}
                            </span>
                          )}
                        </div>
                      )}
                      {!detected.isUrl && detected.detectedCode && (
                        <div className="pt-2 text-[10px]">
                          <span className="text-slate-500 block mb-1.5 font-bold uppercase tracking-wider text-[9px]">Converti in link corriere specifico:</span>
                          <div className="flex flex-wrap gap-1">
                            {CARRIERS.map(c => (
                              <button
                                key={c.key}
                                type="button"
                                onClick={() => {
                                  const customUrl = generateCarrierUrl(detected.detectedCode!, c.key);
                                  setTrackingInfo(customUrl);
                                  showToast(`Generato link per ${c.name}`, 'success');
                                }}
                                className={`px-2 py-1 rounded border border-slate-200 text-[10px] font-black transition-colors ${detected.carrierKey === c.key ? 'bg-slate-800 text-white border-slate-900' : 'bg-white text-slate-600 hover:bg-slate-100 hover:border-slate-300'}`}
                              >
                                {c.name.split(' ')[0]}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
            </div>
        )}
        
        {item.type === GoodsType.INCOMING && (
            <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Quantità</label>
                <input type="number" value={quantity} onChange={e => setQuantity(e.target.value)} className="input-modern" placeholder="Numero colli" />
            </div>
        )}

        <div>
          <label className="block text-sm font-bold text-slate-700 mb-1">Note</label>
          <textarea rows={12} value={notes} onChange={e => setNotes(e.target.value)} className="input-modern" placeholder="Dettagli aggiuntivi..." />
        </div>
        {error && <p className="text-xs text-red-600 font-bold">{error}</p>}
      </div>

      <div className="flex justify-between items-center p-4 border-t border-slate-200 bg-slate-50 rounded-b-xl">
        <button onClick={handleDeleteClick} className="flex items-center gap-1.5 text-xs font-bold text-red-600 hover:bg-red-50 px-3 py-2 rounded-lg transition-colors"><TrashIcon className="w-4 h-4"/> Elimina</button>
        <div className="flex gap-3">
          <button onClick={onCancel} className="btn-secondary">Annulla</button>
          <button onClick={() => handleSave()} disabled={isSaving || isProcessing || !hasChanges} className="btn-primary">
            {isSaving ? 'Salvataggio...' : 'Salva'}
          </button>
        </div>
      </div>
    </>
  );
};

export default GoodsItemEditor;
