
import React, { useState, useRef, useMemo } from 'react';
import { AssemblyItem, AssemblyStatus, AssemblyDeliveryMethod, Photo, Document } from '../lib/types';
import { TruckIcon, UserIcon, TrashIcon, CameraIcon, UploadFileIcon, CloseIcon, DocumentTextIcon, FilePdfIcon, FileWordIcon } from './Icons';
import Modal from './Modal';
import CameraCapture from './CameraCapture';
import { fileToDataUrl, createThumbnail } from '../utils/file';

interface AssemblyFormProps {
  item?: AssemblyItem;
  onSave: (data: Omit<AssemblyItem, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>, documentFiles: File[]) => void;
  onCancel: () => void;
  onDelete?: (id: string) => void;
  isSaving: boolean;
}

const addWorkingDays = (startDate: Date, days: number): Date => {
  const date = new Date(startDate);
  let count = 0;
  while (count < days) {
    date.setDate(date.getDate() + 1);
    const day = date.getDay();
    if (day !== 0 && day !== 6) { // Escludi Domenica (0) e Sabato (6)
      count++;
    }
  }
  return date;
};

const AssemblyForm: React.FC<AssemblyFormProps> = ({ item, onSave, onCancel, onDelete, isSaving }) => {
  const [customerOrOrder, setCustomerOrOrder] = useState(item?.customerOrOrder || '');
  const [contact, setContact] = useState(item?.contact || '');
  const [bikeBrandModel, setBikeBrandModel] = useState(item?.bikeBrandModel || '');
  const [size, setSize] = useState(item?.size || '');
  const [operator, setOperator] = useState(item?.operator || '');
  const [retuilService, setRetuilService] = useState(item?.retuilService || false);
  const [retulDate, setRetulDate] = useState(item?.retulDate || '');
  const [deliveryMethod, setDeliveryMethod] = useState<AssemblyDeliveryMethod>(item?.deliveryMethod || AssemblyDeliveryMethod.PICKUP);
  const [seller, setSeller] = useState(item?.seller || '');
  const [location, setLocation] = useState(item?.location || '');
  const [status, setStatus] = useState<AssemblyStatus>(item?.status || AssemblyStatus.READY);
  const [notes, setNotes] = useState(item?.notes || '');
  
  const [photos, setPhotos] = useState<Photo[]>(item?.photos || []);
  const [keptDocuments, setKeptDocuments] = useState<Document[]>(item?.documents || []);
  const [newDocumentFiles, setNewDocumentFiles] = useState<File[]>([]);
  
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const calculatedDeadline = useMemo(() => {
    // Se stiamo modificando un item, usiamo la sua data di creazione, altrimenti quella attuale
    const start = (item && item.createdAt) ? new Date(item.createdAt) : new Date();
    return addWorkingDays(start, 10);
  }, [item]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerOrOrder || !bikeBrandModel) return;

    // CRITICAL: Firestore does not support 'undefined' values. 
    // We must use 'null' or omit the fields.
    const submissionData: any = {
      customerOrOrder,
      contact: contact || '',
      bikeBrandModel,
      size: size || '',
      operator: operator || '',
      retuilService,
      retulDate: (retuilService && retulDate) ? retulDate : null,
      deliveryMethod,
      shippingDeadline: deliveryMethod === AssemblyDeliveryMethod.SHIPPING ? calculatedDeadline.toISOString() : null,
      seller: seller || '',
      location: location || '',
      status,
      notes: notes || '',
      photos: photos || [],
      documents: keptDocuments || []
    };

    onSave(submissionData, newDocumentFiles);
  };

  const handleDelete = () => {
    if (item && onDelete) {
      onDelete(item.id);
    }
  };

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
            console.error("Errore caricamento foto", err);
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

  const removePhoto = (indexToRemove: number) => {
    setPhotos(prev => prev.filter((_, index) => index !== indexToRemove));
  };

  const getFileIcon = (file: File | Document) => {
    const type = 'type' in file ? file.type : '';
    const name = file.name;
    if (type === 'application/pdf' || name.toLowerCase().endsWith('.pdf')) return <FilePdfIcon className="w-5 h-5 text-red-600 flex-shrink-0" />;
    if (type.includes('wordprocessingml') || name.toLowerCase().endsWith('.docx')) return <FileWordIcon className="w-5 h-5 text-blue-600 flex-shrink-0" />;
    return <DocumentTextIcon className="w-5 h-5 text-slate-500 flex-shrink-0" />;
  };

  const sellers = ['Alex', 'Andrea D.', 'Andrea P.', 'Cristina', 'Livio', 'Lorenzo', 'Luca'];
  const operators = ['Diego G.', 'Diego N.', 'Enrico', 'Marco', 'Matteo', 'Niccolò', 'Stefano', 'Umberto'];

  return (
    <>
      {isCameraOpen && <CameraCapture onConfirm={handlePhotosConfirmed} onClose={() => setIsCameraOpen(false)} />}
      {showDeleteConfirm && (
        <Modal title="Conferma Eliminazione" onClose={() => setShowDeleteConfirm(false)} zIndex={60}>
            <div className="p-6 text-center">
                <p className="text-lg text-slate-800 mb-6">Vuoi eliminare definitivamente questo montaggio?</p>
                <div className="flex justify-center gap-4">
                    <button onClick={() => setShowDeleteConfirm(false)} className="btn-secondary">Annulla</button>
                    <button onClick={handleDelete} disabled={isSaving} className="px-6 py-2 rounded-lg font-medium text-white bg-red-600 hover:bg-red-700 transition-colors">Elimina</button>
                </div>
            </div>
        </Modal>
      )}

      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Cliente / N. Ordine *</label>
            <input 
              type="text" 
              required 
              value={customerOrOrder} 
              onChange={e => setCustomerOrOrder(e.target.value)} 
              className="input-modern" 
              placeholder="Nome cliente o ordine..."
              disabled={isSaving}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Contatto</label>
            <input 
              type="text" 
              value={contact} 
              onChange={e => setContact(e.target.value)} 
              className="input-modern" 
              placeholder="Telefono o email..."
              disabled={isSaving}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Marca e Modello Bici *</label>
            <input 
              type="text" 
              required 
              value={bikeBrandModel} 
              onChange={e => setBikeBrandModel(e.target.value)} 
              className="input-modern" 
              placeholder="Es. Specialized Tarmac SL8"
              disabled={isSaving}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Misura / Taglia</label>
            <input 
              type="text" 
              value={size} 
              onChange={e => setSize(e.target.value)} 
              className="input-modern" 
              placeholder="Es. 54, M, L..."
              disabled={isSaving}
            />
          </div>
        </div>

        {/* Allegati Sezione */}
        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-3">
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest">Documentazione e Foto</label>
            <div className="flex gap-2">
                <input type="file" accept="image/*" ref={fileInputRef} onChange={handleFileChange} className="hidden" multiple />
                <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isSaving || isProcessing} className="btn-secondary flex items-center gap-1.5 py-1 px-3 text-[10px]"><UploadFileIcon className="w-3.5 h-3.5" /> CARICA FOTO</button>
                <button type="button" onClick={() => setIsCameraOpen(true)} disabled={isSaving || isProcessing} className="btn-secondary flex items-center gap-1.5 py-1 px-3 text-[10px]"><CameraIcon className="w-3.5 h-3.5" /> SCATTA</button>
                <input type="file" accept=".pdf,.doc,.docx" ref={pdfInputRef} onChange={handlePdfChange} className="hidden" multiple />
                <button type="button" onClick={() => pdfInputRef.current?.click()} disabled={isSaving || isProcessing} className="btn-secondary flex items-center gap-1.5 py-1 px-3 text-[10px]"><DocumentTextIcon className="w-3.5 h-3.5" /> ALLEGATI</button>
            </div>

            {photos.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                    {photos.map((photo, idx) => (
                        <div key={idx} className="relative w-12 h-12 rounded-lg overflow-hidden border border-slate-300 shadow-sm">
                            <img src={photo.thumbnailSrc || photo.src} className="w-full h-full object-cover" />
                            <button type="button" onClick={() => removePhoto(idx)} className="absolute top-0 right-0 bg-red-500 text-white p-0.5"><CloseIcon className="w-2.5 h-2.5" /></button>
                        </div>
                    ))}
                </div>
            )}

            {(keptDocuments.length > 0 || newDocumentFiles.length > 0) && (
                <div className="space-y-1.5">
                    {keptDocuments.map((doc, idx) => (
                        <div key={idx} className="flex items-center justify-between p-1.5 bg-white border border-slate-200 rounded text-[10px] font-medium">
                            <div className="flex items-center gap-2 truncate">
                                {getFileIcon(doc)} <span className="truncate">{doc.name}</span>
                            </div>
                            <button type="button" onClick={() => setKeptDocuments(prev => prev.filter((_, i) => i !== idx))}><CloseIcon className="w-3 h-3 text-slate-400" /></button>
                        </div>
                    ))}
                    {newDocumentFiles.map((file, idx) => (
                        <div key={idx} className="flex items-center justify-between p-1.5 bg-blue-50 border border-blue-100 rounded text-[10px] font-medium">
                            <div className="flex items-center gap-2 truncate">
                                {getFileIcon(file)} <span className="truncate text-blue-700">{file.name}</span>
                            </div>
                            <button type="button" onClick={() => setNewDocumentFiles(prev => prev.filter((_, i) => i !== idx))}><CloseIcon className="w-3 h-3 text-blue-400" /></button>
                        </div>
                    ))}
                </div>
            )}
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Metodo di Consegna</label>
          <div className="grid grid-cols-2 gap-3">
              <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setDeliveryMethod(AssemblyDeliveryMethod.PICKUP)}
                  className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold border transition-all ${deliveryMethod === AssemblyDeliveryMethod.PICKUP ? 'bg-slate-900 text-white border-slate-900 shadow-md' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
              >
                  <UserIcon className="w-4 h-4" /> Ritiro in Negozio
              </button>
              <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setDeliveryMethod(AssemblyDeliveryMethod.SHIPPING)}
                  className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold border transition-all ${deliveryMethod === AssemblyDeliveryMethod.SHIPPING ? 'bg-slate-900 text-white border-slate-900 shadow-md' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
              >
                  <TruckIcon className="w-4 h-4" /> Spedizione
              </button>
          </div>
          {deliveryMethod === AssemblyDeliveryMethod.SHIPPING && (
              <div className="mt-2 p-2 bg-indigo-50 border border-indigo-100 rounded-lg animate-pulse-slow">
                  <p className="text-[10px] font-black text-indigo-700 uppercase tracking-tight flex items-center gap-2">
                      📅 Scadenza spedizione prevista entro il {calculatedDeadline.toLocaleDateString('it-IT')}
                  </p>
                  <p className="text-[8px] text-indigo-500 uppercase font-bold mt-0.5">La bici deve essere affidata al corriere entro 10 giorni lavorativi.</p>
              </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Venditore</label>
            <input 
              type="text" 
              list="seller-list"
              value={seller} 
              onChange={e => setSeller(e.target.value)} 
              className="input-modern" 
              disabled={isSaving}
            />
            <datalist id="seller-list">{sellers.map(s => <option key={s} value={s} />)}</datalist>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Operatore Assegnato</label>
            <input 
              type="text" 
              list="operator-list"
              value={operator} 
              onChange={e => setOperator(e.target.value)} 
              className="input-modern" 
              disabled={isSaving}
            />
            <datalist id="operator-list">{operators.map(o => <option key={o} value={o} />)}</datalist>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Ubicazione Bici</label>
            <input 
              type="text" 
              value={location} 
              onChange={e => setLocation(e.target.value)} 
              className="input-modern font-bold text-slate-900" 
              placeholder="Es. Settore A, Scaffale 3..."
              disabled={isSaving}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Stato Iniziale</label>
            <select 
              value={status} 
              onChange={e => setStatus(e.target.value as any)} 
              className="input-modern"
              disabled={isSaving}
            >
              <option value={AssemblyStatus.READY}>In coda montaggio</option>
              <option value={AssemblyStatus.WAITING_PARTS}>Attesa componenti</option>
              <option value={AssemblyStatus.IN_PROGRESS}>In montaggio</option>
              <option value={AssemblyStatus.COMPLETED}>Pronta vendita</option>
              <option value={AssemblyStatus.DELIVERED}>Consegnata (Archiviata)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-3 bg-purple-50 p-3 rounded-xl border border-purple-100">
            <div className="flex items-center gap-3">
              <input 
                id="retuil" 
                type="checkbox" 
                checked={retuilService} 
                onChange={e => setRetuilService(e.target.checked)}
                className="w-5 h-5 rounded border-purple-300 text-purple-600 focus:ring-purple-500"
                disabled={isSaving}
              />
              <label htmlFor="retuil" className="text-sm font-bold text-purple-700 cursor-pointer select-none">
                Servizio Retül richiesto
              </label>
            </div>
            {retuilService && (
              <div className="animate-slide-in-up pl-8 space-y-1">
                <label className="block text-[10px] font-black text-purple-400 uppercase tracking-widest">Data Appuntamento</label>
                <input 
                  type="date" 
                  value={retulDate} 
                  onChange={e => setRetulDate(e.target.value)}
                  className="block w-full px-3 py-2 bg-white border border-purple-200 text-purple-900 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 sm:text-sm rounded-lg"
                  disabled={isSaving}
                />
              </div>
            )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Note</label>
          <textarea 
            rows={3} 
            value={notes} 
            onChange={e => setNotes(e.target.value)} 
            className="input-modern" 
            placeholder="Istruzioni specifiche, componenti mancanti..."
            disabled={isSaving}
          />
        </div>

        <div className="flex justify-between items-center pt-4 border-t border-slate-100">
            {item ? (
                <button 
                  type="button" 
                  onClick={() => setShowDeleteConfirm(true)}
                  disabled={isSaving}
                  className="flex items-center gap-1.5 text-xs font-bold text-red-600 hover:bg-red-50 px-3 py-2 rounded-lg transition-colors"
                >
                    <TrashIcon className="w-4 h-4" /> Elimina
                </button>
            ) : <div></div>}
            <div className="flex gap-3">
                <button type="button" onClick={onCancel} disabled={isSaving} className="btn-secondary">Annulla</button>
                <button type="submit" disabled={isSaving || isProcessing} className="btn-primary min-w-[120px]">
                    {isSaving ? 'Salvataggio...' : 'Salva'}
                </button>
            </div>
        </div>
      </form>
    </>
  );
};

export default AssemblyForm;
