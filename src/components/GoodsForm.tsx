
import React, { useState, useRef, useEffect, lazy, Suspense } from 'react';
import { GoodsType, GoodsItem, GoodsStatus, Photo } from '../lib/types';
import { CameraIcon, UploadFileIcon, CloseIcon, DocumentTextIcon, FilePdfIcon, FileWordIcon, CheckCircleIcon, ExclamationTriangleIcon, BarcodeIcon } from './Icons';
import CameraCapture from './CameraCapture';
import { fileToDataUrl, createThumbnail, dataURLtoFile } from '../utils/file';

const BarcodeScannerModal = lazy(() => import('./BarcodeScannerModal'));
import { useToast } from '../contexts/ToastContext';
import { detectCarrier, CARRIERS, generateCarrierUrl } from '../utils/tracking';
// Fix: Use named import for extractTextFromDocument as it is not a default export in utils/gemini.ts
import { extractTextFromDocument } from '../utils/gemini';
import DocumentPreviewModal from './DocumentPreviewModal';
import Modal from './Modal';

interface GoodsFormProps {
  type: GoodsType;
  onSave: (item: Omit<GoodsItem, 'id' | 'createdAt' | 'status' | 'documents'>, documentFiles: File[]) => void;
  onCancel: () => void;
  isSaving: boolean;
  quickAction: 'camera' | 'upload' | null;
  initialData?: { party?: string; notes?: string }; // Nuova prop per pre-compilazione
  nextRegistrationNumber?: number;
  existingItems?: GoodsItem[];
}

interface DuplicateMatchResult {
  item: GoodsItem;
  reasons: string[];
}

// Lista di parole comuni/generiche da non considerare come duplicato isolato
const GENERIC_STOP_WORDS = new Set([
  'cicli', 'srl', 'spa', 'snc', 'sas', 'dhl', 'gls', 'brt', 'sda', 'ups', 'tnt',
  'corriere', 'vettore', 'fornitore', 'colli', 'collo', 'pacco', 'pacchi', 'ddt',
  'doc', 'bici', 'bike', 'magazzino', 'scatola', 'reso', 'invio', 'spedizione'
]);

function cleanString(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function extractNumberTokens(str: string): string[] {
  // Estrai numeri significativi (almeno 3 cifre per evitare falsi positivi come date, giorni o quantità)
  const matches = str.match(/\d+/g);
  return matches ? matches.filter(n => n.length >= 3) : [];
}

function findDuplicateMatches(
  inputParty: string,
  nextRegNum: number | undefined,
  existingList: GoodsItem[]
): DuplicateMatchResult[] {
  const partyTrimmed = inputParty.trim();
  const partyLower = partyTrimmed.toLowerCase();
  const partyClean = cleanString(partyTrimmed);
  const partyNums = extractNumberTokens(partyTrimmed);
  const isInputPureNumber = /^\d{3,}$/.test(partyTrimmed);

  if (!partyClean && nextRegNum === undefined) return [];

  const results: DuplicateMatchResult[] = [];

  for (const item of existingList) {
    const reasons: string[] = [];
    const itemParty = item.party ? item.party.trim() : '';
    const itemLower = itemParty.toLowerCase();
    const itemClean = cleanString(itemParty);
    const itemNums = extractNumberTokens(itemParty);

    // 1. Controllo stesso numero progressivo di registrazione
    if (nextRegNum !== undefined && item.registrationNumber !== undefined && item.registrationNumber === nextRegNum) {
      reasons.push(`Stesso N° di registrazione (N° ${nextRegNum})`);
    }

    // 2. Controllo Nome identico (confronto standard o senza spazi/punteggiatura)
    if (partyClean && itemClean) {
      if (partyLower === itemLower || partyClean === itemClean) {
        reasons.push('Nome identico');
      } else {
        // 3. Controllo solo parte numerica (es. l'utente scrive solo '12345' al posto di 'DDT 12345', o viceversa)
        let matchedCode: string | null = null;

        if (isInputPureNumber) {
          // L'utente ha scritto solo un numero (>= 3 cifre)
          if (itemNums.includes(partyTrimmed) || itemClean.includes(partyTrimmed)) {
            matchedCode = partyTrimmed;
          }
        } else {
          // Controlla se condividono un codice numerico identico di almeno 3 cifre (es. 'DDT 55430' vs 'BRT 55430')
          for (const num of partyNums) {
            if (itemNums.includes(num)) {
              matchedCode = num;
              break;
            }
          }
        }

        if (matchedCode) {
          reasons.push(`Stesso codice numerico (#${matchedCode})`);
        }

        // 4. Inclusione nome (es. "Pinarello" vs "Pinarello SRL"), escludendo parole troppo corte o generiche
        if (!matchedCode) {
          const isGeneric = GENERIC_STOP_WORDS.has(partyLower) || GENERIC_STOP_WORDS.has(itemLower);
          if (!isGeneric) {
            if (
              (partyLower.length >= 4 && itemLower.startsWith(partyLower + ' ')) ||
              (itemLower.length >= 4 && partyLower.startsWith(itemLower + ' ')) ||
              (partyLower.length >= 4 && itemLower.endsWith(' ' + partyLower)) ||
              (itemLower.length >= 4 && partyLower.endsWith(' ' + itemLower))
            ) {
              reasons.push('Nome corrispondente con diversa estensione');
            }
          }
        }
      }
    }

    if (reasons.length > 0) {
      results.push({ item, reasons });
    }
  }

  return results;
}

const GoodsForm: React.FC<GoodsFormProps> = ({ type, onSave, onCancel, isSaving, quickAction, initialData, nextRegistrationNumber, existingItems }) => {
  const [party, setParty] = useState(initialData?.party || '');
  const [notes, setNotes] = useState(initialData?.notes || '');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [documentFiles, setDocumentFiles] = useState<File[]>([]);
  const [quantity, setQuantity] = useState(''); 
  const [trackingInfo, setTrackingInfo] = useState('');
  const [deliveryDeadline, setDeliveryDeadline] = useState('');
  const [isBoxed, setIsBoxed] = useState(false);
  const [isCourierBooked, setIsCourierBooked] = useState(false);
  const [hasPedals, setHasPedals] = useState(false);
  const [isComplete, setIsComplete] = useState<boolean | null>(initialData ? false : null); // Se viene dai montaggi, spesso è incompleta (manca tracking)
  const [isCustomsRequired, setIsCustomsRequired] = useState(false);
  const [customsDocStatus, setCustomsDocStatus] = useState<'PENDING' | 'READY'>('PENDING');
  const [hasUserToggledCustoms, setHasUserToggledCustoms] = useState(false);
  const [error, setError] = useState('');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleBarcodeScanned = (code: string) => {
    setNotes(prev => {
      const barcodeLine = `Codice a barre: ${code}`;
      if (!prev) return barcodeLine;
      if (prev.includes(code)) return prev;
      return `${prev}\n${barcodeLine}`;
    });

    if (!isIncoming && !trackingInfo) {
      setTrackingInfo(code);
    }

    showToast(`Codice letto: ${code}`, "success");
  };
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [documentToPreview, setDocumentToPreview] = useState<{name: string, url: string, type: string} | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<{
    matches: DuplicateMatchResult[];
    itemData: any;
    documentFiles: File[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  const isIncoming = type === GoodsType.INCOMING;

  // Sincronizza lo stato se le initialData cambiano (caso raro ma utile)
  useEffect(() => {
    if (initialData) {
      if (initialData.party) setParty(initialData.party);
      if (initialData.notes) setNotes(initialData.notes);
    }
  }, [initialData]);

  // Auto-rilevamento spedizioni extra-UE / doganali
  useEffect(() => {
    if (!isIncoming && !hasUserToggledCustoms) {
      const text = `${party} ${notes}`.toLowerCase();
      const hasSwiss = text.includes('svizzera') || text.includes('switzerland') || text.includes('swiss');
      if (hasSwiss && !isCustomsRequired) {
        setIsCustomsRequired(true);
        showToast("Rilevato potenziale controllo doganale: abilito documenti dogana.", "info");
      }
    }
  }, [party, notes, isIncoming, isCustomsRequired, hasUserToggledCustoms, showToast]);

  const handleDocumentAnalysis = async (file: File) => {
    if (!isIncoming) return;
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      return;
    }

    setIsAnalyzing(true);
    showToast("Analisi del documento in corso...", 'info');
    try {
      const extractedText = await extractTextFromDocument(file);
      if (extractedText && !extractedText.startsWith("Errore")) {
          setNotes(prev => {
              const header = '\n\n--- Articoli da Documento ---';
              if (prev.includes(header)) {
                  const beforeAnalysis = prev.split(header)[0];
                  return `${beforeAnalysis.trim()}${header}\n${extractedText}`;
              }
              return prev ? `${prev}${header}\n${extractedText}` : `${header.trim()}\n${extractedText}`;
          });
          showToast("Articoli estratti e aggiunti alle note!", 'success');
      } else if (extractedText.startsWith("Errore")) {
          showToast(extractedText, 'error');
      } else {
          showToast("Nessun articolo rilevabile trovato nel documento.", 'info');
      }
    } catch (e) {
      console.error("Analysis failed", e);
      showToast("Si è verificato un errore durante l'analisi del documento.", 'error');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const triggerFileUpload = () => {
    if (fileInputRef.current) {
        fileInputRef.current.click();
    }
  };

  const triggerPdfUpload = () => {
    if (pdfInputRef.current) {
        pdfInputRef.current.click();
    }
  };


  useEffect(() => {
    if (quickAction === 'camera') {
      setIsCameraOpen(true);
    } else if (quickAction === 'upload') {
      triggerFileUpload();
    }
  }, [quickAction]);

  
  const config = {
    title: isIncoming ? 'Registra Merce in Entrata' : 'Registra Merce in Uscita',
    partyLabel: isIncoming ? 'Fornitore' : 'Vettore o Cliente',
    partyPlaceholder: isIncoming ? 'Es. Rossi S.R.L.' : 'Es. Corriere Espresso',
  };

  const commonSuppliers = ['Specialized', 'Bianchi', 'Pinarello', 'Shimano', 'Ciclopromo', 'Accentry', 'RMS'];
  const commonCarriers = ['BRT', 'DHL', 'GLS', 'TNT', 'UPS', 'Bikeroom S', 'Shopify #', 'Buycycle'];

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      setIsProcessing(true);
      setError('');
      try {
        const fileArray: File[] = Array.from(files);
        const dataUrlPromises = fileArray.map(fileToDataUrl);
        const newPhotoDataUrls = await Promise.all(dataUrlPromises);
        
        const newPhotosPromises = newPhotoDataUrls.map(async src => {
            const thumbnailSrc = await createThumbnail(src, 400, 400);
            return { src, thumbnailSrc, quickNotes: '' as string };
        });
        const newPhotos = await Promise.all(newPhotosPromises);

        setPhotos(prev => [...prev, ...newPhotos]);

        if (isIncoming && fileArray.length > 0) {
            if (fileArray.length <= 5) {
                handleDocumentAnalysis(fileArray[0]);
            } else {
                showToast("Analisi automatica saltata: caricate più di 5 foto.", 'info');
            }
        }
      } catch (err) {
        console.error("Error processing image", err);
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
        const fileArray: File[] = Array.from(files);
        setDocumentFiles(prev => [...prev, ...fileArray]);
        if (isIncoming && fileArray.length > 0) {
            handleDocumentAnalysis(fileArray[0]);
        }
    }
    event.target.value = '';
  };
  
  const handlePhotosConfirmed = async (newPhotoSrcs: string[]) => {
    setIsCameraOpen(false);

    const newPhotosPromises = newPhotoSrcs.map(async src => {
        const thumbnailSrc = await createThumbnail(src, 400, 400);
        return { src, thumbnailSrc, quickNotes: '' as string };
    });
    const newPhotos = await Promise.all(newPhotosPromises);
    setPhotos(prev => [...prev, ...newPhotos]);

    if (isIncoming && newPhotoSrcs.length > 0) {
        if (newPhotoSrcs.length <= 3) {
            const firstPhotoFile = dataURLtoFile(newPhotoSrcs[0], `capture-${Date.now()}.jpg`);
            if (firstPhotoFile) {
                handleDocumentAnalysis(firstPhotoFile);
            }
        } else {
            showToast("Analisi automatica saltata: scattate più di 3 foto.", 'info');
        }
    }
  };

  const removePhoto = (indexToRemove: number) => {
    setPhotos(prev => prev.filter((_, index) => index !== indexToRemove));
  };

  const removeDocument = (indexToRemove: number) => {
    setDocumentFiles(prev => prev.filter((_, index) => index !== indexToRemove));
  };
  
  const handlePreviewFile = (file: File) => {
      const url = URL.createObjectURL(file);
      setDocumentToPreview({ name: file.name, url, type: file.type });
  };

  const getStatusLabel = (status: GoodsStatus) => {
    switch (status) {
      case GoodsStatus.PENDING_LOAD: return 'In attesa di carico';
      case GoodsStatus.WAREHOUSED: return 'Caricato a magazzino';
      case GoodsStatus.IN_PREPARATION: return 'In preparazione';
      case GoodsStatus.PENDING_PICKUP: return 'Pronto per il ritiro';
      case GoodsStatus.PICKED_UP: return 'Ritirato dal corriere';
      default: return status;
    }
  };

  const executeSave = (finalItemData: any, finalDocs: File[]) => {
    onSave(finalItemData, finalDocs);
  };

  const handleSave = () => {
    if (!party.trim()) {
      setError('Il nome del Fornitore/Vettore è obbligatorio.');
      return;
    }
    
    if (!isIncoming && isComplete === null) {
      setError('Devi specificare se la registrazione è completa o incompleta.');
      return;
    }

    setError('');
    
    const itemData: any = {
      type,
      party: party.trim(),
      photos,
      notes,
    };

    if (!isIncoming) {
      itemData.isComplete = isComplete;
      itemData.isBoxed = isBoxed;
      itemData.isCourierBooked = isCourierBooked;
      itemData.hasPedals = hasPedals;
      itemData.trackingInfo = trackingInfo;
      itemData.isCustomsRequired = isCustomsRequired;
      if (isCustomsRequired) {
        itemData.customsDocStatus = customsDocStatus;
      }
      if (deliveryDeadline) {
        itemData.deliveryDeadline = new Date(deliveryDeadline).toISOString();
      }
    }
    
    if (isIncoming) {
      itemData.isComplete = true; 
      if (quantity) {
          const parsedQuantity = parseInt(quantity, 10);
          if (!isNaN(parsedQuantity)) {
              itemData.quantity = parsedQuantity;
          }
      }
    }

    // Controllo duplicati avanzato: verifica nome, codice numerico, parti parziali o numero progressivo
    if (existingItems && existingItems.length > 0) {
      const matched = findDuplicateMatches(party, nextRegistrationNumber, existingItems);

      if (matched.length > 0) {
        setDuplicateWarning({
          matches: matched,
          itemData,
          documentFiles
        });
        return;
      }
    }
    
    executeSave(itemData, documentFiles);
  };

  const anyLoading = isSaving || isProcessing || isAnalyzing;

  const getFileIcon = (file: File) => {
    if (file.type === 'application/pdf') {
        return <FilePdfIcon className="w-6 h-6 text-red-600 flex-shrink-0" />;
    }
    if (file.type.includes('wordprocessingml')) {
        return <FileWordIcon className="w-6 h-6 text-blue-600 flex-shrink-0" />;
    }
    return <DocumentTextIcon className="w-6 h-6 text-slate-500 flex-shrink-0" />;
  };

  return (
    <>
      {isCameraOpen && (
        <CameraCapture 
          onConfirm={handlePhotosConfirmed}
          onClose={() => setIsCameraOpen(false)}
          onBarcodeDetected={handleBarcodeScanned}
        />
      )}

      {isBarcodeScannerOpen && (
        <Suspense fallback={null}>
          <BarcodeScannerModal
            isOpen={isBarcodeScannerOpen}
            onClose={() => setIsBarcodeScannerOpen(false)}
            onScan={handleBarcodeScanned}
            title={isIncoming ? "Scansiona Codice a Barre in Entrata" : "Scansiona Codice a Barre"}
            subtitle="Inquadra il codice a barre o QR code dell'articolo/collo"
          />
        </Suspense>
      )}

      {documentToPreview && (
          <DocumentPreviewModal 
            document={documentToPreview} 
            onClose={() => {
                if (documentToPreview.url.startsWith('blob:')) URL.revokeObjectURL(documentToPreview.url);
                setDocumentToPreview(null);
            }} 
          />
      )}

      {duplicateWarning && (
        <Modal 
          title="Attenzione: Possibile Doppione" 
          onClose={() => setDuplicateWarning(null)}
        >
          <div className="p-5 font-sans">
            <div className="flex items-start gap-3 p-3.5 bg-amber-50 border border-amber-200 rounded-xl mb-4 text-amber-900">
              <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center shrink-0 text-amber-700">
                <ExclamationTriangleIcon className="w-6 h-6" />
              </div>
              <div className="text-xs">
                <p className="font-bold text-amber-900 text-sm mb-0.5">
                  Rilevata possibile registrazione duplicata
                </p>
                <p className="text-amber-800 leading-relaxed">
                  È stata rilevata una corrispondenza con registrazioni già esistenti per <strong>"{party.trim()}"</strong>
                  {nextRegistrationNumber !== undefined && <> (N° {nextRegistrationNumber})</>}.
                </p>
              </div>
            </div>

            <p className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Registrazioni con corrispondenza ({duplicateWarning.matches.length}):
            </p>

            <div className="max-h-56 overflow-y-auto space-y-2 mb-5 divide-y divide-slate-100 pr-1">
              {duplicateWarning.matches.map(({ item: match, reasons }) => (
                <div key={match.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {match.registrationNumber !== undefined && (
                        <span className="font-mono font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded text-[10px]">
                          N° {match.registrationNumber}
                        </span>
                      )}
                      <span className="font-bold text-slate-900 text-sm truncate max-w-[180px]">
                        {match.party}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tight ${
                        match.type === GoodsType.INCOMING ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-blue-100 text-blue-800 border border-blue-200'
                      }`}>
                        {match.type === GoodsType.INCOMING ? 'Entrata' : 'Uscita'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-200 text-slate-700">
                        {getStatusLabel(match.status)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {reasons.map((reason, idx) => (
                      <span key={idx} className="bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-md text-[10px] font-semibold flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                        {reason}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5 border-t border-slate-200/60">
                    <span>Data: {new Date(match.createdAt).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                    {match.createdBy && (
                      <span className="truncate max-w-[140px] italic">da {match.createdByName || match.createdBy.split('@')[0]}</span>
                    )}
                  </div>

                  {match.notes && (
                    <p className="text-[11px] text-slate-600 bg-white p-1.5 rounded border border-slate-200/70 italic line-clamp-2">
                      "{match.notes}"
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="p-3 bg-slate-100 rounded-xl mb-5 text-center">
              <p className="text-xs font-semibold text-slate-800">
                Vuoi proseguire comunque con la registrazione o annullare per verificare?
              </p>
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDuplicateWarning(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 shadow-sm transition-colors"
              >
                Annulla e Controlla
              </button>
              <button
                type="button"
                onClick={() => {
                  const dataToSave = duplicateWarning.itemData;
                  const docsToSave = duplicateWarning.documentFiles;
                  setDuplicateWarning(null);
                  executeSave(dataToSave, docsToSave);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-md transition-colors"
              >
                Sì, Prosegui e Salva
              </button>
            </div>
          </div>
        </Modal>
      )}

      <div className="p-6 space-y-6">
        {nextRegistrationNumber && (
          <div className="flex items-center justify-between text-xs text-slate-500 bg-slate-100/80 border border-slate-200/80 px-3 py-1.5 rounded-lg">
            <span className="font-medium text-slate-500">
              N° Registrazione Automatico
            </span>
            <span className="font-mono font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px]">
              N° {nextRegistrationNumber}
            </span>
          </div>
        )}

        <div>
          <label htmlFor="party" className="block text-sm font-medium text-slate-700">
            {config.partyLabel} <span className="text-red-500">*</span>
          </label>
          {isIncoming && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {commonSuppliers.map((supplier) => (
                <button
                  key={supplier}
                  type="button"
                  onClick={() => setParty(supplier)}
                  className="px-3 py-1 text-xs font-semibold text-slate-700 bg-slate-100 rounded-full hover:bg-slate-200 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-slate-400"
                >
                  {supplier}
                </button>
              ))}
            </div>
          )}
           {!isIncoming && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {commonCarriers.map((carrier) => (
                <button
                  key={carrier}
                  type="button"
                  onClick={() => setParty(carrier)}
                  className="px-3 py-1 text-xs font-semibold text-slate-700 bg-slate-100 rounded-full hover:bg-slate-200 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-slate-400"
                >
                  {carrier}
                </button>
              ))}
            </div>
          )}
          <input
            type="text"
            id="party"
            value={party}
            onChange={(e) => setParty(e.target.value)}
            className="mt-2 block w-full px-3 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-slate-400 sm:text-sm"
            placeholder={config.partyPlaceholder}
          />
        </div>

        {!isIncoming && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <label className="block text-sm font-bold text-slate-800">
                    La registrazione è completa? <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                    <button
                        type="button"
                        onClick={() => setIsComplete(true)}
                        className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold transition-all border ${isComplete === true ? 'bg-slate-900 text-white border-slate-900 shadow-md' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                    >
                        <CheckCircleIcon className="w-5 h-5" />
                        Sì, completa
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsComplete(false)}
                        className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold transition-all border ${isComplete === false ? 'bg-amber-600 text-white border-amber-600 shadow-md' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                    >
                        <ExclamationTriangleIcon className="w-5 h-5" />
                        No, incompleta
                    </button>
                </div>
            </div>
        )}

        {!isIncoming && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3">
              <div>
                <label htmlFor="deliveryDeadline" className="block text-sm font-medium text-slate-700">
                  Data di Evasione Prevista
                </label>
                <input
                  type="date"
                  id="deliveryDeadline"
                  value={deliveryDeadline}
                  onChange={(e) => setDeliveryDeadline(e.target.value)}
                  className="mt-1 block w-full px-3 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-slate-400 sm:text-sm"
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
                <label className="flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl hover:bg-slate-100 transition-colors">
                  <input
                    type="checkbox"
                    id="isBoxed"
                    checked={isBoxed}
                    onChange={(e) => setIsBoxed(e.target.checked)}
                    className="w-4 h-4 text-slate-800 border-slate-300 rounded focus:ring-slate-400 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-700 select-none">
                    Prodotto Inscatolato
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl hover:bg-slate-100 transition-colors">
                  <input
                    type="checkbox"
                    id="isCustomsRequired"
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

                <label className="flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl hover:bg-slate-100 transition-colors">
                  <input
                    type="checkbox"
                    id="isCourierBooked"
                    checked={isCourierBooked}
                    onChange={(e) => setIsCourierBooked(e.target.checked)}
                    className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-400 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-700 select-none">
                    Presa Corriere Fatta
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl hover:bg-slate-100 transition-colors">
                  <input
                    type="checkbox"
                    id="hasPedals"
                    checked={hasPedals}
                    onChange={(e) => setHasPedals(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 border-slate-300 rounded focus:ring-emerald-400 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-700 select-none">
                    Pedali Aggiunti
                  </span>
                </label>
              </div>
            </div>

            {isCustomsRequired && (
              <div className="flex items-center gap-4 bg-indigo-50/50 border border-indigo-100 px-3.5 py-2 rounded-xl mt-1 animate-fade-in">
                <span className="text-[10px] text-indigo-800 font-extrabold uppercase tracking-wider">Documenti Dogana:</span>
                <div className="flex items-center gap-5">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="radio"
                      name="customsDocStatus"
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
                      name="customsDocStatus"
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
          <label className="block text-sm font-medium text-slate-700">
            Foto
          </label>
          <div className="mt-2 flex flex-wrap gap-3">
             <input type="file" accept="image/*" ref={fileInputRef} onChange={handleFileChange} className="hidden" multiple />
            <button onClick={triggerFileUpload} disabled={anyLoading} className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-400 disabled:opacity-50">
              <UploadFileIcon /> Carica
            </button>
             <button onClick={() => setIsCameraOpen(true)} disabled={anyLoading} className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-400 disabled:opacity-50">
              <CameraIcon /> Scatta
            </button>
            <button
              type="button"
              onClick={() => setIsBarcodeScannerOpen(true)}
              disabled={anyLoading}
              className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-400 disabled:opacity-50 cursor-pointer"
              title="Scansiona codice a barre o QR code"
            >
              <BarcodeIcon className="w-5 h-5 text-slate-700" />
              <span>Barcode</span>
            </button>
          </div>
          {photos.length > 0 && (
            <div className="mt-4 grid grid-cols-3 sm:grid-cols-4 gap-4">
              {photos.map((photo, index) => (
                <div key={index} className="relative group">
                  <img src={photo.thumbnailSrc || photo.src} alt={`preview ${index}`} className="w-full h-24 object-cover rounded-lg" />
                  <button onClick={() => removePhoto(index)} className="absolute top-1 right-1 bg-black/50 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <CloseIcon className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
            <label className="block text-sm font-medium text-slate-700">
                Documenti
            </label>
            <div className="mt-2">
                <input type="file" accept=".pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" ref={pdfInputRef} onChange={handlePdfChange} className="hidden" multiple />
                <button onClick={triggerPdfUpload} disabled={anyLoading} className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-400 disabled:opacity-50">
                    <DocumentTextIcon /> Allega Documenti
                </button>
                {isIncoming && isAnalyzing && (
                    <div className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                        <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        <span>Analisi del documento in corso...</span>
                    </div>
                )}
                {documentFiles.length > 0 && (
                    <div className="mt-4 space-y-2">
                        {documentFiles.map((file, index) => (
                            <div key={index} className="flex items-center justify-between p-2.5 bg-slate-100 border border-slate-200 rounded-lg">
                                <button 
                                    type="button"
                                    onClick={() => handlePreviewFile(file)}
                                    className="flex items-center gap-3 flex-grow text-left hover:bg-slate-200 p-1 rounded transition-colors"
                                >
                                   {getFileIcon(file)}
                                   <span className="text-sm text-slate-800 truncate">{file.name}</span>
                                </button>
                                <button onClick={() => removeDocument(index)} disabled={anyLoading}>
                                    <CloseIcon className="w-5 h-5 text-slate-500 hover:text-red-600"/>
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>

        {isIncoming && (
          <div>
            <label htmlFor="quantity" className="block text-sm font-medium text-slate-700">
              Quantità
            </label>
            <input
              type="number"
              id="quantity"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="mt-1 block w-full px-3 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-slate-400 sm:text-sm"
              placeholder="Es. 10"
              min="0"
            />
          </div>
        )}

        {!isIncoming && (
          <div>
            <label htmlFor="trackingInfo" className="block text-sm font-medium text-slate-700">
              Tracciamento Spedizione (Link o Numero)
            </label>
            <input
              type="text"
              id="trackingInfo"
              value={trackingInfo}
              onChange={(e) => setTrackingInfo(e.target.value)}
              className="mt-1 block w-full px-3 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-slate-400 sm:text-sm"
              placeholder="Es. Link corriere..."
            />
            {trackingInfo.trim() && (() => {
              const detected = detectCarrier(trackingInfo);
              return (
                <div className="mt-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 animate-slide-in-up">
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

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="notes" className="block text-sm font-medium text-slate-700">
              Note Aggiuntive
            </label>
            <button
              type="button"
              onClick={() => setIsBarcodeScannerOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
              title="Scansiona codice a barre del collo o articolo"
            >
              <BarcodeIcon className="w-3.5 h-3.5 text-slate-600" />
              <span>Scansiona Barcode</span>
            </button>
          </div>
          <textarea
            id="notes"
            rows={12}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="block w-full px-3 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg shadow-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-slate-400 text-sm"
            placeholder="Dettagli aggiuntivi o articoli estratti..."
          />
        </div>
        {error && <p className="text-sm text-red-600 font-bold">{error}</p>}
      </div>
      <div className="flex justify-end items-center p-4 border-t border-slate-200 bg-slate-50 rounded-b-xl">
        <button
          onClick={onCancel}
          disabled={anyLoading}
          className="px-4 py-2 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-400 disabled:opacity-50"
        >
          Annulla
        </button>
        <button
          onClick={handleSave}
          disabled={anyLoading}
          className="ml-3 w-32 text-center px-4 py-2 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-slate-800 hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-800 disabled:bg-slate-400"
        >
          {isSaving ? 'Salvataggio...' : 'Salva'}
        </button>
      </div>
    </>
  );
};

export default GoodsForm;
