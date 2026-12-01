
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { InventoryItem, ActionType, HistoryLog } from '../lib/types';
import { SearchIcon, UploadIcon, PlusIcon, ArrowLeftIcon, CameraIcon, CloseIcon, CheckCircleIcon, TrashIcon, PencilIcon, ChevronDownIcon, TruckIcon, SparklesIcon, CurrencyEuroIcon, BellIcon } from './Icons';
import { useToast } from '../contexts/ToastContext';
import CameraCapture from './CameraCapture';
import Modal from './Modal';
import { analyzeProductLabel, estimateMarketPrice, aiFilterInventory } from '../utils/gemini';
import { dataURLtoFile } from '../utils/file';
import { humanizeDetails } from '../utils/actions';
import PullToRefresh from './PullToRefresh';
import Skeleton from './Skeleton';

// --- Helper Functions (moved outside component for better performance) ---

const tokenize = (text: string): string[] => {
    if (!text) return [];
    return text.toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(t => t.length >= 2); 
};

const normalize = (str: string) => str.toLowerCase().replace(/[^a-z0-9]/g, '');


interface InventoryProps {
  items: InventoryItem[];
  allSuppliers: string[];
  onUpdateQuantity: (itemId: string, newQuantity: number) => Promise<void>;
  onImportCSV: (csvText: string, supplierName: string) => Promise<void>;
  onAddItem: (item: Omit<InventoryItem, 'id' | 'lastUpdated'>) => Promise<void>;
  onAddSupplier: (supplierName: string) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onUpdateItem: (id: string, data: Omit<InventoryItem, 'id' | 'lastUpdated'>) => Promise<void>;
  onDeleteSupplier: (supplierName: string) => Promise<void>;
  onRenameSupplier: (oldName: string, newName: string) => Promise<void>;
  priceAlerts?: HistoryLog[]; // Nuova prop per lo storico prezzi
  onAiPriceUpdate: (item: InventoryItem, newPrice: number) => Promise<void>;
  canWrite?: boolean;
}

const Inventory: React.FC<InventoryProps> = ({ items, allSuppliers, onUpdateQuantity, onImportCSV, onAddItem, onAddSupplier, onDeleteItem, onUpdateItem, onDeleteSupplier, onRenameSupplier, priceAlerts = [], onAiPriceUpdate, canWrite = true }) => {
  const [query, setQuery] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importingSupplier, setImportingSupplier] = useState<string | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isBatchAnalyzing, setIsBatchAnalyzing] = useState(false);
  
  const [showMarketAnalyzer, setShowMarketAnalyzer] = useState(false);
  const [analyzerCode, setAnalyzerCode] = useState('');
  const [isAiFiltering, setIsAiFiltering] = useState(false);
  const [aiFilterQuery, setAiFilterQuery] = useState('');
  const [showAiFilter, setShowAiFilter] = useState(false);
  const [aiFilteredIds, setAiFilteredIds] = useState<Set<string> | null>(null);
  const [analyzerResult, setAnalyzerResult] = useState<{ price: number, confidence: string, source?: string } | null>(null);
  const [isAnalyzingMarket, setIsAnalyzingMarket] = useState(false);
  const [isAnalyzerCameraOpen, setIsAnalyzerCameraOpen] = useState(false);

  const [showPriceAlerts, setShowPriceAlerts] = useState(false); // Toggle per il pannello avvisi
  const [viewedAlertsCount, setViewedAlertsCount] = useState(0); // Stato per tracciare le notifiche viste
  
  const [isItemFormOpen, setIsItemFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null); 
  
  const [formCode, setFormCode] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formSupplier, setFormSupplier] = useState('');
  const [formQuantityInput, setFormQuantityInput] = useState(''); 
  const [formPurchasePrice, setFormPurchasePrice] = useState('');
  const [formSellingPrice, setFormSellingPrice] = useState('');
  const [isEstimatingPrice, setIsEstimatingPrice] = useState(false);
  
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [supplierToDelete, setSupplierToDelete] = useState<string | null>(null);
  
  const [supplierToRename, setSupplierToRename] = useState<string | null>(null);
  const [renameSupplierName, setRenameSupplierName] = useState('');

  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState('');
  
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  const handleAiFilter = async () => {
    if (!aiFilterQuery.trim()) return;
    
    setIsAiFiltering(true);
    try {
        const itemContext = items.map(i => ({
            id: String(i.id),
            desc: String(i.description || ''),
            code: String(i.code || ''),
            supplier: String(i.supplier || ''),
            qty: Number(i.quantity || 0)
        }));

        const ids = await aiFilterInventory(aiFilterQuery, itemContext);
        if (ids.length > 0) {
          setAiFilteredIds(new Set(ids));
          showToast(`Trovati ${ids.length} articoli con AI`, "success");
        } else {
          showToast("Nessun articolo corrispondente trovato.", "info");
        }
    } catch (e) {
        console.warn("AI Filter notice:", e);
        showToast("Ricerca standard attiva.", "info");
    } finally {
        setIsAiFiltering(false);
    }
  };

  const filteredItems = useMemo(() => {
    let result = items;
    
    if (aiFilteredIds) {
        result = result.filter(item => aiFilteredIds.has(item.id));
    }

    if (query.trim()) {
        const q = query.toLowerCase();
        result = result.filter(item => {
            const searchStr = `${item.code} ${item.description} ${item.supplier}`.toLowerCase();
            return searchStr.includes(q);
        });
    }
    return result;
  }, [items, query, aiFilteredIds]);

  const groupedItems = useMemo(() => {
    const groups: Record<string, InventoryItem[]> = {};
    if (!query.trim()) {
        allSuppliers.forEach(s => {
            groups[s] = [];
        });
        if (!groups['Nessun Fornitore']) {
            groups['Nessun Fornitore'] = [];
        }
    }
    filteredItems.forEach(item => {
      const supplierName = item.supplier?.trim() ? item.supplier.trim() : 'Nessun Fornitore';
      if (!groups[supplierName]) {
        groups[supplierName] = [];
      }
      groups[supplierName].push(item);
    });
    return groups;
  }, [filteredItems, allSuppliers, query]);

  const sortedSuppliers = useMemo(() => {
    return Object.keys(groupedItems).sort((a, b) => {
        if (a === 'Nessun Fornitore') return 1;
        if (b === 'Nessun Fornitore') return -1;
        return a.toLowerCase().localeCompare(b.toLowerCase());
    });
  }, [groupedItems]);

  useEffect(() => {
      if (query.trim()) {
          setExpandedGroups(new Set(Object.keys(groupedItems)));
      } else {
          setExpandedGroups(new Set());
      }
  }, [query, groupedItems]);

  useEffect(() => {
      if (highlightedItemId) {
          const item = items.find(i => i.id === highlightedItemId);
          if (item) {
              setTimeout(() => {
                  const element = document.getElementById(`inv-item-${highlightedItemId}`);
                  if (element) {
                      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }
              }, 100);
              const timer = setTimeout(() => {
                  setHighlightedItemId(null);
              }, 3000);
              return () => clearTimeout(timer);
          }
      }
  }, [highlightedItemId, items]);

  useEffect(() => {
      if (!query.trim()) return;
      const exactMatch = items.find(i => i.code.toLowerCase() === query.toLowerCase().trim());
      if (exactMatch && highlightedItemId !== exactMatch.id) {
          setHighlightedItemId(exactMatch.id);
      }
  }, [query, items, highlightedItemId]);

  const existingSuppliers = useMemo(() => {
      const suppliers = new Set<string>(allSuppliers);
      items.forEach(item => {
          if (item.supplier?.trim()) {
              suppliers.add(item.supplier.trim());
          }
      });
      return Array.from(suppliers).sort((a, b) => a.localeCompare(b));
  }, [items, allSuppliers]);

  const toggleGroup = (supplier: string) => {
    setExpandedGroups(prev => {
        const next = new Set(prev);
        if (next.has(supplier)) {
            next.delete(supplier);
        } else {
            next.clear(); 
            next.add(supplier);
        }
        return next;
    });
  };

  const triggerImportForSupplier = (supplier: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setImportingSupplier(supplier);
      if (fileInputRef.current) {
          fileInputRef.current.click();
      }
  };

  const handleRefresh = async () => {
      setIsRefreshing(true);
      await new Promise(resolve => setTimeout(resolve, 1500)); // Simulate fetch
      setIsRefreshing(false);
  };

  // --- BATCH PRICE ANALYSIS ---
  const handleBatchPriceAnalysis = async () => {
      const candidates = items.filter(i => i.description && i.sellingPrice && i.sellingPrice > 0);
      if (candidates.length === 0) {
          showToast("Nessun articolo con prezzo di vendita da analizzare.", "info");
          return;
      }

      setIsBatchAnalyzing(true);
      showToast("Avvio analisi mercato (Italia)...", "info");

      try {
          // Select 3 random items (or sort by lastUpdated if available) to check
          const sampleSize = Math.min(3, candidates.length);
          const shuffled = [...candidates].sort(() => 0.5 - Math.random());
          const selected = shuffled.slice(0, sampleSize);
          
          let updatesCount = 0;

          for (const item of selected) {
              const queryText = item.supplier ? `${item.supplier} ${item.description}` : item.description;
              // Pass item.code to improve search accuracy
              const result = await estimateMarketPrice(queryText, item.code);
              
              if (result && result.price) {
                  const oldPrice = item.sellingPrice || 0;
                  const newPrice = result.price;
                  const diffPercent = Math.abs((newPrice - oldPrice) / oldPrice);

                  // If difference > 5%, update and notify
                  if (diffPercent > 0.05) {
                      await onAiPriceUpdate(item, newPrice);
                      
                      updatesCount++;
                  }
              }
          }

          if (updatesCount > 0) {
              showToast(`${updatesCount} prezzi aggiornati e notificati!`, "success");
          } else {
              showToast("Analisi completata: prezzi in linea con il mercato.", "success");
          }

      } catch (e) {
          console.error("Batch Analysis Error", e);
          showToast("Errore durante l'analisi di mercato.", "error");
      } finally {
          setIsBatchAnalyzing(false);
      }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !importingSupplier) return;
    const isExcel = /\.(xlsx|xls)$/i.test(file.name);
    const reader = new FileReader();
    reader.onload = async (e) => {
      const data = e.target?.result;
      if (data) {
        setIsImporting(true);
        try {
            let csvText = '';
            if (isExcel && data instanceof ArrayBuffer) {
                const XLSX = await import('xlsx');
                const workbook = XLSX.read(data, { type: 'array' });
                const firstSheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[firstSheetName];
                csvText = XLSX.utils.sheet_to_csv(worksheet);
            } else if (typeof data === 'string') {
                csvText = data;
            }

            if (csvText) {
                await onImportCSV(csvText, importingSupplier);
                showToast(`Importazione completata per ${importingSupplier}!`, 'success');
            } else {
                throw new Error("File vuoto o non valido");
            }
        } catch (error) {
            console.error(error);
            showToast("Errore durante l'importazione del file.", 'error');
        } finally {
            setIsImporting(false);
            setImportingSupplier(null);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
      }
    };
    if (isExcel) reader.readAsArrayBuffer(file);
    else reader.readAsText(file);
  };


  const handleCameraConfirm = async (photos: string[]) => {
      setIsCameraOpen(false);
      if (photos.length === 0) return;

      const photoFile = dataURLtoFile(photos[0], 'scan.jpg');
      if (!photoFile) return;

      setIsAnalyzing(true);
      showToast("Analisi immagine in corso...", "info");

      try {
          const data = await analyzeProductLabel(photoFile);
          
          if (!data || !data.code) {
              showToast("Impossibile rilevare i dati del prodotto.", "error");
              return;
          }

          const cleanCode = data.code.trim();
          const scannedNorm = normalize(cleanCode);

          let matchedItem = items.find(i => {
              const itemCodeNorm = normalize(i.code);
              if (itemCodeNorm === scannedNorm) return true;
              if (scannedNorm.length >= 6 && itemCodeNorm.length >= 6) {
                  if (itemCodeNorm.endsWith(scannedNorm) || scannedNorm.endsWith(itemCodeNorm)) return true;
                  const suffixLen = 10;
                  if (scannedNorm.length >= suffixLen && itemCodeNorm.length >= suffixLen) {
                      if (scannedNorm.slice(-suffixLen) === itemCodeNorm.slice(-suffixLen)) return true;
                  }
              }
              return false;
          });

          if (!matchedItem) {
              const scannedTokens = new Set([
                  ...tokenize(cleanCode),
                  ...tokenize(data.description),
                  ...tokenize(data.supplier)
              ]);
              let bestScore = 0;
              let bestCandidate: InventoryItem | null = null;
              items.forEach(item => {
                  const itemTokens = new Set([
                      ...tokenize(item.code),
                      ...tokenize(item.description),
                      ...tokenize(item.supplier)
                  ]);
                  let matches = 0;
                  scannedTokens.forEach(token => {
                      if (itemTokens.has(token)) {
                          const hasNumber = /\d/.test(token);
                          matches += hasNumber ? 3 : 1; 
                      }
                  });
                  if (scannedNorm.length > 3 && normalize(item.description).includes(scannedNorm)) matches += 5;
                  const itemCodeNorm = normalize(item.code);
                  if (itemCodeNorm.length > 3 && normalize(data.description).includes(itemCodeNorm)) matches += 5;

                  if (matches > bestScore) {
                      bestScore = matches;
                      bestCandidate = item;
                  }
              });

              if (bestCandidate && bestScore >= 3) {
                  matchedItem = bestCandidate;
                  showToast(`Corrispondenza intelligente trovata!`, "success");
              }
          }

          if (matchedItem) {
              showToast(`Prodotto trovato: ${matchedItem.description}`, "success");
              setQuery(matchedItem.code);
              setHighlightedItemId(matchedItem.id);
              openForm(matchedItem);
              return;
          }

          const partialMatch = items.some(i => {
              const searchStr = `${i.code} ${i.description} ${i.supplier}`.toLowerCase();
              return searchStr.includes(cleanCode.toLowerCase());
          });

          if (partialMatch) {
               showToast(`Trovate corrispondenze parziali per: ${cleanCode}`, "info");
               setQuery(cleanCode); 
               return;
          }

          showToast(`Nuovo prodotto rilevato.`, "success");
          let codeForForm = cleanCode;
          if (/^[\d\s]+$/.test(cleanCode) && cleanCode.replace(/\s/g, '').length >= 8) {
             codeForForm = cleanCode.replace(/\s/g, '');
          }
          setQuery(codeForForm); 
          openForm(null, codeForForm, data.supplier || '', data.description || '');

      } catch (e) {
          console.error(e);
          showToast("Errore durante l'analisi.", "error");
      } finally {
          setIsAnalyzing(false);
      }
  };

  const openForm = (itemToEdit: InventoryItem | null, prefillCode: string = '', prefillSupplier: string = '', prefillDescription: string = '') => {
      if (itemToEdit) {
          setEditingItem(itemToEdit);
          setFormCode(itemToEdit.code);
          setFormDescription(itemToEdit.description);
          setFormSupplier(itemToEdit.supplier);
          setFormQuantityInput(''); 
          setFormPurchasePrice(itemToEdit.purchasePrice?.toString() || '');
          setFormSellingPrice(itemToEdit.sellingPrice?.toString() || '');
      } else {
          setEditingItem(null);
          setFormCode(prefillCode);
          setFormDescription(prefillDescription);
          setFormSupplier(prefillSupplier);
          setFormQuantityInput('');
          setFormPurchasePrice('');
          setFormSellingPrice('');
      }
      setIsItemFormOpen(true);
  };

  const handleEstimatePrice = async () => {
      if (!formDescription) {
          showToast("Inserisci una descrizione per stimare il prezzo.", "error");
          return;
      }
      setIsEstimatingPrice(true);
      try {
          // Add brand to description for better context if available
          const queryText = formSupplier ? `${formSupplier} ${formDescription}` : formDescription;
          // Pass formCode to the estimation function
          const result = await estimateMarketPrice(queryText, formCode);
          if (result && result.price) {
              setFormSellingPrice(result.price.toString());
              const sourceInfo = result.source ? ` da ${result.source}` : '';
              showToast(`Prezzo stimato (Italia): €${result.price}${sourceInfo} (${result.confidence})`, "success");
          } else {
              showToast("Non sono riuscito a stimare il prezzo.", "info");
          }
      } catch (e) {
          showToast("Errore durante la stima del prezzo.", "error");
      } finally {
          setIsEstimatingPrice(false);
      }
  };

  const handleAnalyzerMarketAnalysis = async () => {
      if (!analyzerCode.trim()) {
          showToast("Inserisci un codice o scannerizza un prodotto.", "error");
          return;
      }
      setIsAnalyzingMarket(true);
      setAnalyzerResult(null);
      try {
          // First, try to find the item in inventory to get a better description
          const matchedItem = items.find(i => normalize(i.code) === normalize(analyzerCode));
          
          let queryText = analyzerCode;
          let codeToPass: string | undefined = analyzerCode;

          if (matchedItem) {
              // If we have a match, use the full description for better search results
              queryText = matchedItem.supplier ? `${matchedItem.supplier} ${matchedItem.description}` : matchedItem.description;
              codeToPass = matchedItem.code;
          } else {
              // If no match, we pass the raw input. 
              // If it's a long string with spaces, it's likely a name, so we don't need to treat it as a 'code' specifically
              if (analyzerCode.trim().includes(' ')) {
                  codeToPass = undefined;
              }
          }

          const result = await estimateMarketPrice(queryText, codeToPass);
          if (result && result.price) {
              setAnalyzerResult(result);
              showToast("Analisi completata!", "success");
          } else {
              // Check if it's likely a quota issue or just no results
              showToast("Nessun dato trovato o limite API raggiunto. Riprova tra poco.", "info");
          }
      } catch (e) {
          console.error(e);
          showToast("Errore tecnico durante l'analisi. Controlla la console.", "error");
      } finally {
          setIsAnalyzingMarket(false);
      }
  };

  const handleAnalyzerCameraConfirm = async (photos: string[]) => {
      setIsAnalyzerCameraOpen(false);
      if (photos.length === 0) return;

      const photoFile = dataURLtoFile(photos[0], 'analyzer_scan.jpg');
      if (!photoFile) return;

      setIsAnalyzingMarket(true);
      showToast("Analisi immagine in corso...", "info");

      try {
          const data = await analyzeProductLabel(photoFile);
          if (data && data.code) {
              setAnalyzerCode(data.code);
              showToast(`Codice rilevato: ${data.code}`, "success");
              // Automatically trigger analysis if we have a code
              const queryText = data.supplier ? `${data.supplier} ${data.description}` : data.description;
              const result = await estimateMarketPrice(queryText, data.code);
              if (result && result.price) {
                  setAnalyzerResult(result);
              }
          } else {
              showToast("Impossibile rilevare un codice valido.", "error");
          }
      } catch (e) {
          console.error(e);
          showToast("Errore durante la scansione.", "error");
      } finally {
          setIsAnalyzingMarket(false);
      }
  };

  const handleSaveForm = async () => {
      if (!formCode.trim() || !formDescription.trim()) {
          showToast("Codice e Descrizione sono obbligatori.", "error");
          return;
      }
      setIsSavingForm(true);
      try {
          const qtyInput = parseInt(formQuantityInput, 10);
          const validQtyInput = isNaN(qtyInput) ? 0 : qtyInput;
          let finalQuantity = validQtyInput;
          if (editingItem) finalQuantity = Math.max(0, editingItem.quantity + validQtyInput);

          const purchasePrice = formPurchasePrice ? parseFloat(formPurchasePrice) : undefined;
          const sellingPrice = formSellingPrice ? parseFloat(formSellingPrice) : undefined;

          const itemData = {
              code: formCode.trim(),
              description: formDescription.trim(),
              supplier: formSupplier.trim(),
              quantity: finalQuantity,
              purchasePrice,
              sellingPrice
          };

          if (editingItem) {
              await onUpdateItem(editingItem.id, itemData);
              showToast(`Articolo aggiornato. Nuova giacenza: ${finalQuantity}`, "success");
          } else {
              await onAddItem(itemData);
          }
          setIsItemFormOpen(false);
      } catch (e) {
          console.error("Errore durante il salvataggio dell'articolo:", e);
          showToast("Errore durante il salvataggio.", "error");
      } finally { setIsSavingForm(false); }
  };

  const handleDeleteClick = () => { setShowDeleteConfirm(true); };
  const confirmDelete = async () => {
      if (editingItem) {
          await onDeleteItem(editingItem.id);
          setShowDeleteConfirm(false);
          setIsItemFormOpen(false);
      }
  };
  const confirmDeleteSupplier = async () => {
    if (supplierToDelete) {
        await onDeleteSupplier(supplierToDelete);
        setSupplierToDelete(null);
    }
  };
  const handleRenameClick = (supplier: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSupplierToRename(supplier);
    setRenameSupplierName(supplier);
  };
  const confirmRenameSupplier = async () => {
    if (supplierToRename && renameSupplierName.trim()) {
        await onRenameSupplier(supplierToRename, renameSupplierName.trim());
        setSupplierToRename(null);
    }
  };
  const handleAddSupplier = async () => {
      if (!newSupplierName.trim()) {
          showToast("Inserisci un nome.", "error");
          return;
      }
      try {
          await onAddSupplier(newSupplierName.trim());
          setIsSupplierModalOpen(false);
          setNewSupplierName('');
      } catch (e) { console.error(e); }
  };

  // Calcola il numero di notifiche NON viste
  const unreadAlertsCount = Math.max(0, priceAlerts.length - viewedAlertsCount);

  return (
    <PullToRefresh onRefresh={handleRefresh}>
    <div className="animate-fade-in pb-12">
      <input type="file" accept=".csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel" ref={fileInputRef} onChange={handleFileChange} className="hidden" />
      {isCameraOpen && (
          <CameraCapture 
              onConfirm={handleCameraConfirm} 
              onClose={() => setIsCameraOpen(false)} 
              title="Scansiona Prodotto"
          />
      )}

      {isAnalyzerCameraOpen && (
          <CameraCapture 
              onConfirm={handleAnalyzerCameraConfirm} 
              onClose={() => setIsAnalyzerCameraOpen(false)} 
              title="Scansiona per Analisi"
          />
      )}
      
      {isSupplierModalOpen && (
        <Modal title="Nuovo Fornitore" onClose={() => setIsSupplierModalOpen(false)}>
            <div className="p-6 space-y-4">
                <div>
                    <label htmlFor="new-supplier" className="block text-sm font-medium text-slate-700">Nome Fornitore</label>
                    <input type="text" id="new-supplier" value={newSupplierName} onChange={e => setNewSupplierName(e.target.value)} className="input-modern" placeholder="Es. Pirelli..." autoFocus onKeyDown={(e) => { if (e.key === 'Enter') handleAddSupplier(); }} />
                </div>
            </div>
             <div className="flex justify-end items-center p-4 border-t border-slate-200 bg-slate-50 rounded-b-xl gap-2">
                <button onClick={() => setIsSupplierModalOpen(false)} className="btn-secondary">Annulla</button>
                <button onClick={handleAddSupplier} className="btn-primary">Salva</button>
              </div>
        </Modal>
      )}

      {isItemFormOpen && (
          <Modal title={editingItem ? "Modifica Prodotto" : "Aggiungi Prodotto"} onClose={() => setIsItemFormOpen(false)}>
              <div className="p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row gap-4">
                    <div className="w-full sm:w-1/2">
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Codice</label>
                        <input type="text" value={formCode} onChange={e => setFormCode(e.target.value)} className="input-modern font-mono font-semibold" placeholder="123456..." />
                    </div>
                    <div className="w-full sm:w-1/2">
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Fornitore</label>
                        <input type="text" list="suppliers-options" value={formSupplier} onChange={e => setFormSupplier(e.target.value)} className="input-modern" />
                         <datalist id="suppliers-options">{existingSuppliers.map(s => <option key={s} value={s} />)}</datalist>
                    </div>
                  </div>
                  <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Descrizione</label>
                      <input type="text" value={formDescription} onChange={e => setFormDescription(e.target.value)} className="input-modern font-medium" placeholder="Nome del prodotto" />
                  </div>

                  {/* Prezzi */}
                  <div className="grid grid-cols-2 gap-4 bg-slate-50/50 p-3 rounded-xl border border-slate-100">
                      <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Prezzo Acquisto (€)</label>
                          <input type="number" step="0.01" value={formPurchasePrice} onChange={e => setFormPurchasePrice(e.target.value)} className="input-modern" placeholder="0.00" />
                      </div>
                      <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Vendita Consigliato (€)</label>
                          <div className="flex gap-2">
                              <input type="number" step="0.01" value={formSellingPrice} onChange={e => setFormSellingPrice(e.target.value)} className="input-modern w-full" placeholder="0.00" />
                              <button 
                                type="button" 
                                onClick={handleEstimatePrice} 
                                disabled={isEstimatingPrice || !formDescription}
                                className="px-2.5 bg-indigo-600 text-white rounded-lg shadow-sm hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition-all"
                                title="Stima prezzo medio Italia con AI"
                              >
                                  {isEstimatingPrice ? <div className="animate-spin h-4 w-4 border-2 border-white rounded-full border-t-transparent"></div> : <SparklesIcon className="w-4 h-4" />}
                              </button>
                          </div>
                      </div>
                  </div>
                  
                  <div className="bg-slate-50 rounded-xl p-5 border border-slate-200">
                      {editingItem ? (
                        <div className="flex items-center justify-between gap-6">
                            <div className="flex flex-col">
                                <span className="text-xs font-bold text-slate-500 uppercase mb-1">Giacenza</span>
                                <span className="text-4xl font-bold text-slate-900 tracking-tight">{editingItem.quantity}</span>
                            </div>
                            <div className="flex-grow max-w-[180px]">
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1 text-center">Modifica (+/-)</label>
                                <input type="number" autoFocus value={formQuantityInput} onChange={e => setFormQuantityInput(e.target.value)} className="input-modern text-lg text-center" placeholder="0" />
                            </div>
                        </div>
                      ) : (
                         <div>
                             <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Quantità Iniziale</label>
                             <input type="number" min="0" value={formQuantityInput} onChange={e => setFormQuantityInput(e.target.value)} className="input-modern" placeholder="0" />
                        </div>
                      )}
                  </div>
              </div>
              
              <div className="flex justify-between items-center p-4 border-t border-slate-200 bg-slate-50 rounded-b-xl gap-3">
                 {editingItem && (
                     <button onClick={handleDeleteClick} className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Elimina prodotto">
                        <TrashIcon className="w-5 h-5" />
                     </button>
                 )}
                 <div className="flex gap-3 ml-auto">
                    <button onClick={() => setIsItemFormOpen(false)} className="btn-secondary">Annulla</button>
                    <button onClick={handleSaveForm} disabled={isSavingForm} className="btn-primary">{isSavingForm ? 'Salvataggio...' : 'Salva'}</button>
                 </div>
              </div>
          </Modal>
      )}

      {showDeleteConfirm && (
        <Modal title="Conferma Eliminazione" onClose={() => setShowDeleteConfirm(false)}>
            <div className="p-6 text-center">
                <p className="text-lg text-slate-800 mb-6">Vuoi eliminare <span className="font-bold">{editingItem?.description}</span>?</p>
                <div className="flex justify-center gap-4">
                    <button onClick={() => setShowDeleteConfirm(false)} className="btn-secondary">Annulla</button>
                    <button onClick={confirmDelete} className="px-6 py-2 rounded-lg font-medium text-white bg-red-600 hover:bg-red-700 transition-colors">Elimina</button>
                </div>
            </div>
        </Modal>
      )}

      {supplierToDelete && (
          <Modal title="Elimina Fornitore" onClose={() => setSupplierToDelete(null)}>
              <div className="p-6 text-center">
                  <p className="text-lg text-slate-800 mb-2">Eliminare <span className="font-bold">{supplierToDelete}</span>?</p>
                  <p className="text-sm text-red-600 mb-6">Verranno eliminati {groupedItems[supplierToDelete]?.length} articoli. Irreversibile.</p>
                  <div className="flex justify-center gap-4">
                      <button onClick={() => setSupplierToDelete(null)} className="btn-secondary">Annulla</button>
                      <button onClick={confirmDeleteSupplier} className="px-6 py-2 rounded-lg font-medium text-white bg-red-600 hover:bg-red-700 transition-colors">Elimina Tutto</button>
                  </div>
              </div>
          </Modal>
      )}

      {supplierToRename && (
        <Modal title="Rinomina Fornitore" onClose={() => setSupplierToRename(null)}>
            <div className="p-6">
                <label className="block text-sm font-medium text-slate-700 mb-2">Nuovo nome</label>
                <input type="text" value={renameSupplierName} onChange={e => setRenameSupplierName(e.target.value)} className="input-modern" autoFocus onKeyDown={(e) => { if (e.key === 'Enter') confirmRenameSupplier(); }} />
            </div>
             <div className="flex justify-end items-center p-4 border-t border-slate-200 bg-slate-50 rounded-b-xl gap-2">
                <button onClick={() => setSupplierToRename(null)} className="btn-secondary">Annulla</button>
                <button onClick={confirmRenameSupplier} className="btn-primary">Salva</button>
              </div>
        </Modal>
      )}

      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
            <div>
                <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Inventario</h1>
                <p className="text-slate-500 mt-1">Gestisci le giacenze e controlla i prezzi di mercato.</p>
            </div>
            <div className="bg-white px-4 py-2 rounded-2xl border border-slate-200 shadow-sm flex flex-col items-end">
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Valore Totale Magazzino</span>
                <span className="text-lg font-black text-emerald-600">
                    €{items.reduce((acc, item) => acc + (item.quantity || 0) * (item.purchasePrice || 0), 0).toLocaleString('it-IT', { minimumFractionDigits: 2 })}
                </span>
            </div>
        </div>

        {/* Modern Toolbar */}
        <div className="bg-white p-3 rounded-2xl shadow-sm border border-slate-200 mb-6 flex flex-col md:flex-row gap-3">
            <div className="relative flex-grow">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <SearchIcon className="h-5 w-5 text-slate-400" />
                </div>
                <input
                    type="text"
                    className="block w-full pl-10 pr-10 py-2.5 border border-slate-200 rounded-xl bg-slate-50 text-slate-900 focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800 focus:bg-white transition-all sm:text-sm"
                    placeholder="Cerca per codice, nome o fornitore..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
                 {query && (
                    <button onClick={() => setQuery('')} className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600">
                        <CloseIcon className="h-4 w-4" />
                    </button>
                )}
            </div>
            
            <div className="flex gap-2 overflow-x-auto pb-1 md:pb-0 scrollbar-hide">
                <button 
                    onClick={() => {
                        // Se apro il pannello, considero tutte le notifiche attuali come "viste"
                        if (!showPriceAlerts) {
                            setViewedAlertsCount(priceAlerts.length);
                        }
                        setShowPriceAlerts(!showPriceAlerts);
                    }} 
                    className="flex-shrink-0 flex items-center gap-2 px-3 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-sm font-semibold transition-colors shadow-sm relative"
                    title="Centro Notifiche Prezzi"
                >
                    <BellIcon className="w-5 h-5 text-slate-500" />
                    {unreadAlertsCount > 0 && (
                        <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold ring-2 ring-white">
                            {unreadAlertsCount}
                        </span>
                    )}
                </button>
                <button 
                    onClick={() => {
                        setShowAiFilter(!showAiFilter);
                        if (aiFilteredIds) setAiFilteredIds(null);
                    }} 
                    className={`flex-shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-sm border ${showAiFilter || aiFilteredIds ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                    title="Filtro Intelligente AI"
                >
                    <SparklesIcon className={`w-5 h-5 ${showAiFilter || aiFilteredIds ? 'text-white' : 'text-indigo-500'}`} />
                    <span className="hidden sm:inline">{aiFilteredIds ? 'Filtro Attivo' : 'Filtro AI'}</span>
                </button>
                <button onClick={handleBatchPriceAnalysis} disabled={isBatchAnalyzing} className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 shadow-sm" title="Controlla prezzi online (Italia)">
                    {isBatchAnalyzing ? <div className="animate-spin h-4 w-4 border-2 border-indigo-700 rounded-full border-t-transparent"></div> : <SparklesIcon className="w-5 h-5" />} 
                    <span className="hidden sm:inline">Analisi Batch</span>
                </button>
                <button 
                    onClick={() => setShowMarketAnalyzer(!showMarketAnalyzer)} 
                    className={`flex-shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-sm border ${showMarketAnalyzer ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                    title="Analizzatore Singolo Prodotto"
                >
                    <SearchIcon className={`w-5 h-5 ${showMarketAnalyzer ? 'text-white' : 'text-slate-500'}`} />
                    <span className="hidden sm:inline">Analizzatore</span>
                </button>
                <button onClick={() => setIsCameraOpen(true)} disabled={isAnalyzing} className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold transition-colors disabled:bg-slate-400 shadow-sm">
                    <CameraIcon className="w-5 h-5" /> {isAnalyzing ? '...' : 'Scan'}
                </button>
                <button onClick={() => openForm(null)} className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-sm font-semibold transition-colors shadow-sm">
                    <PlusIcon className="w-5 h-5" /> Prodotto
                </button>
                <button onClick={() => setIsSupplierModalOpen(true)} className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-sm font-semibold transition-colors shadow-sm">
                    <TruckIcon className="w-5 h-5" /> Fornitore
                </button>
            </div>
        </div>

        {/* AI Smart Filter Section */}
        {showAiFilter && (
            <div className="bg-white rounded-2xl shadow-lg border-2 border-indigo-100 mb-6 overflow-hidden animate-slide-in-up">
                <div className="px-5 py-4 border-b border-indigo-50 bg-indigo-50/30 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                        <div className="bg-indigo-100 p-2 rounded-lg">
                            <SparklesIcon className="w-5 h-5 text-indigo-600" />
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800">Filtro Intelligente</h3>
                            <p className="text-xs text-slate-500">Usa il linguaggio naturale per trovare articoli (es. "tutte le bici Specialized")</p>
                        </div>
                    </div>
                    <button onClick={() => setShowAiFilter(false)} className="text-slate-400 hover:text-slate-600 p-1 hover:bg-slate-100 rounded-full transition-colors">
                        <CloseIcon className="w-5 h-5" />
                    </button>
                </div>
                
                <div className="p-5">
                    <div className="flex gap-3">
                        <input 
                            type="text" 
                            placeholder="Cosa stai cercando? (es. 'prodotti Shimano con meno di 5 pezzi')" 
                            value={aiFilterQuery} 
                            onChange={e => setAiFilterQuery(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleAiFilter()}
                            className="flex-grow px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                        />
                        <button 
                            onClick={handleAiFilter}
                            disabled={isAiFiltering || !aiFilterQuery.trim()}
                            className="px-6 py-3 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 transition-all disabled:opacity-50 flex items-center gap-2 shadow-md"
                        >
                            {isAiFiltering ? <div className="animate-spin h-4 w-4 border-2 border-white rounded-full border-t-transparent"></div> : <SparklesIcon className="w-4 h-4" />}
                            Applica
                        </button>
                    </div>
                    {aiFilteredIds && (
                        <div className="mt-4 flex items-center justify-between bg-emerald-50 p-3 rounded-xl border border-emerald-100">
                            <p className="text-xs font-bold text-emerald-700 flex items-center gap-2">
                                <CheckCircleIcon className="w-4 h-4" />
                                Filtro AI applicato: {aiFilteredIds.size} risultati trovati.
                            </p>
                            <button 
                                onClick={() => {
                                    setAiFilteredIds(null);
                                    setAiFilterQuery('');
                                }} 
                                className="text-[10px] font-black text-emerald-600 hover:text-emerald-800 uppercase tracking-widest"
                            >
                                Rimuovi Filtro
                            </button>
                        </div>
                    )}
                </div>
            </div>
        )}

        {/* Market Analyzer Section */}
        {showMarketAnalyzer && (
            <div className="bg-white rounded-2xl shadow-lg border-2 border-emerald-100 mb-6 overflow-hidden animate-slide-in-up">
                <div className="px-5 py-4 border-b border-emerald-50 bg-emerald-50/30 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                        <div className="bg-emerald-100 p-2 rounded-lg">
                            <SparklesIcon className="w-5 h-5 text-emerald-600" />
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800">Analizzatore di Mercato</h3>
                            <p className="text-xs text-slate-500">Trova il miglior prezzo online per un prodotto</p>
                        </div>
                    </div>
                    <button onClick={() => setShowMarketAnalyzer(false)} className="text-slate-400 hover:text-slate-600 p-1 hover:bg-slate-100 rounded-full transition-colors">
                        <CloseIcon className="w-5 h-5" />
                    </button>
                </div>
                
                <div className="p-5">
                    <div className="flex flex-col sm:flex-row gap-3 mb-6">
                        <div className="relative flex-grow">
                            <input 
                                type="text" 
                                value={analyzerCode} 
                                onChange={e => setAnalyzerCode(e.target.value)}
                                className="block w-full pl-4 pr-10 py-3 border border-slate-200 rounded-xl bg-slate-50 text-slate-900 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                                placeholder="Inserisci SKU, EAN o nome prodotto..."
                            />
                            <button 
                                onClick={() => setIsAnalyzerCameraOpen(true)}
                                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-emerald-600 transition-colors"
                                title="Scansiona codice"
                            >
                                <CameraIcon className="w-5 h-5" />
                            </button>
                        </div>
                        <button 
                            onClick={handleAnalyzerMarketAnalysis}
                            disabled={isAnalyzingMarket || !analyzerCode.trim()}
                            className="btn-primary bg-emerald-600 hover:bg-emerald-700 border-emerald-600 py-3 px-6 flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                            {isAnalyzingMarket ? (
                                <div className="animate-spin h-5 w-5 border-2 border-white rounded-full border-t-transparent"></div>
                            ) : (
                                <SparklesIcon className="w-5 h-5" />
                            )}
                            Analizza Mercato
                        </button>
                    </div>

                    {analyzerResult && (
                        <div className="bg-slate-50 rounded-xl border border-slate-200 p-5 animate-fade-in">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Prezzo Medio Stimato</span>
                                    <div className="flex items-baseline gap-2">
                                        <span className="text-4xl font-black text-slate-900">€{analyzerResult.price}</span>
                                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                                            analyzerResult.confidence === 'high' ? 'bg-emerald-100 text-emerald-700' :
                                            analyzerResult.confidence === 'medium' ? 'bg-amber-100 text-amber-700' :
                                            'bg-slate-200 text-slate-600'
                                        }`}>
                                            Affidabilità: {analyzerResult.confidence === 'high' ? 'Alta' : analyzerResult.confidence === 'medium' ? 'Media' : 'Bassa'}
                                        </span>
                                    </div>
                                    {analyzerResult.source && (
                                        <p className="text-sm text-slate-500 mt-1">
                                            Fonte principale: <span className="font-semibold text-slate-700">{analyzerResult.source}</span>
                                        </p>
                                    )}
                                </div>
                                
                                <div className="flex flex-wrap gap-2">
                                    {items.find(i => normalize(i.code) === normalize(analyzerCode)) ? (
                                        <button 
                                            onClick={() => {
                                                const item = items.find(i => normalize(i.code) === normalize(analyzerCode));
                                                if (item) openForm(item);
                                            }}
                                            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-bold hover:bg-slate-50 transition-colors"
                                        >
                                            <SearchIcon className="w-4 h-4" /> Vedi in Inventario
                                        </button>
                                    ) : (
                                        <button 
                                            onClick={() => openForm(null, analyzerCode)}
                                            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-bold hover:bg-slate-50 transition-colors"
                                        >
                                            <PlusIcon className="w-4 h-4" /> Aggiungi a Inventario
                                        </button>
                                    )}
                                    <button 
                                        onClick={() => {
                                            const query = analyzerCode;
                                            window.open(`https://www.google.com/search?q=${encodeURIComponent(query + ' prezzo italia')}`, '_blank');
                                        }}
                                        className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-600 rounded-lg text-sm font-bold hover:bg-slate-200 transition-colors"
                                    >
                                        <TruckIcon className="w-4 h-4" /> Confronta Online
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                    
                    {!analyzerResult && !isAnalyzingMarket && (
                        <div className="py-10 text-center border-2 border-dashed border-slate-100 rounded-xl">
                            <SparklesIcon className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                            <p className="text-slate-400 text-sm">Inserisci un codice o scansiona un'etichetta per iniziare l'analisi.</p>
                        </div>
                    )}
                </div>
            </div>
        )}

        {/* Price Alerts Panel */}
        {showPriceAlerts && (
            <div className="bg-white rounded-2xl shadow-lg border border-slate-200 mb-6 overflow-hidden animate-slide-in-up">
                <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2">
                        <BellIcon className="w-4 h-4 text-slate-500" />
                        Centro Notifiche Prezzi
                    </h3>
                    <button onClick={() => setShowPriceAlerts(false)} className="text-slate-400 hover:text-slate-600">
                        <CloseIcon className="w-5 h-5" />
                    </button>
                </div>
                <div className="max-h-60 overflow-y-auto">
                    {priceAlerts.length > 0 ? (
                        <ul className="divide-y divide-slate-100">
                            {priceAlerts.map(log => (
                                <li key={log.id} className="p-4 hover:bg-slate-50 transition-colors flex items-start gap-3">
                                    <div className="bg-indigo-100 text-indigo-600 p-1.5 rounded-full mt-0.5 flex-shrink-0">
                                        <SparklesIcon className="w-3.5 h-3.5" />
                                    </div>
                                    <div className="flex-grow">
                                        <p className="text-sm text-slate-800 leading-snug">{humanizeDetails(log.details)}</p>
                                        <p className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-wider">
                                            {new Date(log.timestamp).toLocaleString('it-IT')}
                                        </p>
                                    </div>
                                    <button 
                                        onClick={() => {
                                            const item = items.find(i => i.id === log.itemId);
                                            if (item) {
                                                setHighlightedItemId(item.id);
                                                openForm(item);
                                            }
                                        }}
                                        className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 px-2 py-1 rounded border border-indigo-100"
                                    >
                                        Vedi
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="p-8 text-center text-slate-400 text-sm">
                            Nessun aggiornamento prezzi recente.
                        </div>
                    )}
                </div>
            </div>
        )}

        <div className="space-y-4">
            {isRefreshing ? (
               <Skeleton count={5} type="list" />
            ) : sortedSuppliers.length > 0 ? (
                sortedSuppliers.map(supplier => (
                    <div key={supplier} className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                        <div 
                            className="bg-slate-50/50 px-5 py-3 border-b border-slate-100 flex items-center justify-between cursor-pointer hover:bg-slate-100 transition-colors select-none group"
                            onClick={() => toggleGroup(supplier)}
                        >
                             <div className="flex items-center gap-3">
                                 <ChevronDownIcon className={`w-5 h-5 text-slate-400 group-hover:text-slate-600 transition-transform duration-300 ${expandedGroups.has(supplier) ? 'rotate-0' : '-rotate-90'}`} />
                                 <h3 className="font-bold text-slate-700 text-lg">{supplier}</h3>
                                 <div className="opacity-0 group-hover:opacity-100 transition-opacity flex gap-1 ml-2">
                                     <button onClick={(e) => handleRenameClick(supplier, e)} className="p-1.5 hover:bg-slate-200 text-slate-400 hover:text-slate-700 rounded-lg"><PencilIcon className="w-4 h-4"/></button>
                                     <button onClick={(e) => { e.stopPropagation(); setSupplierToDelete(supplier); }} className="p-1.5 hover:bg-red-100 text-slate-400 hover:text-red-600 rounded-lg"><TrashIcon className="w-4 h-4"/></button>
                                 </div>
                             </div>
                             <div className="flex items-center gap-3">
                                 <button 
                                    onClick={(e) => triggerImportForSupplier(supplier, e)}
                                    disabled={isImporting}
                                    className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-all disabled:opacity-50"
                                 >
                                     <UploadIcon className="w-4 h-4" /> Importa
                                 </button>
                                 <span className="bg-white text-xs font-bold text-slate-600 px-2.5 py-1 rounded-full border border-slate-200 shadow-sm min-w-[2rem] text-center">
                                    {groupedItems[supplier].length}
                                 </span>
                             </div>
                        </div>
                        
                        {/* Animated Height Container could be added here, currently just conditional rendering */}
                        {expandedGroups.has(supplier) && (
                            <div className="divide-y divide-slate-100 animate-slide-in-up origin-top">
                                {groupedItems[supplier].length > 0 ? (
                                    groupedItems[supplier].map((item) => (
                                        <div 
                                            key={item.id} 
                                            id={`inv-item-${item.id}`}
                                            className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors cursor-pointer group ${highlightedItemId === item.id ? 'highlight-focus ring-inset ring-1 ring-slate-800 bg-slate-50' : ''}`}
                                            onClick={() => openForm(item)}
                                        >
                                            <div className="flex-grow">
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className="text-xs font-mono font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded border border-slate-200 group-hover:border-slate-300 group-hover:bg-white group-hover:text-slate-800 transition-colors">
                                                        {item.code}
                                                    </span>
                                                    {item.sellingPrice && (
                                                        <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100 flex items-center gap-0.5">
                                                            <CurrencyEuroIcon className="w-3 h-3" /> {item.sellingPrice}
                                                        </span>
                                                    )}
                                                </div>
                                                <h3 className="text-base font-semibold text-slate-800 group-hover:text-slate-900 transition-colors">{item.description}</h3>
                                                <p className="text-xs text-slate-400 mt-1">Aggiornato: {new Date(item.lastUpdated).toLocaleDateString('it-IT')}</p>
                                            </div>
                                            
                                            <div className="bg-slate-50 group-hover:bg-white border border-slate-100 group-hover:border-slate-200 px-5 py-2 rounded-xl self-start sm:self-center text-center min-w-[80px] shadow-sm transition-all">
                                                <span className="block text-2xl font-bold text-slate-800 group-hover:text-slate-900">{item.quantity}</span>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="p-8 text-center">
                                        <p className="text-slate-400 text-sm mb-4">Nessun articolo.</p>
                                        <button 
                                            onClick={() => openForm(null, '', supplier)}
                                            className="inline-flex items-center gap-2 px-4 py-2 border border-dashed border-slate-300 rounded-xl text-sm font-medium text-slate-600 hover:border-slate-400 hover:text-slate-800 hover:bg-slate-50 transition-all"
                                        >
                                            <PlusIcon className="w-4 h-4" /> Aggiungi Articolo
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                ))
            ) : (
                <div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed border-slate-200 rounded-2xl bg-white">
                    <TruckIcon className="w-12 h-12 text-slate-300 mb-4" />
                    <p className="text-lg font-medium text-slate-600">Inventario vuoto</p>
                    <p className="text-slate-400 text-sm mt-1 mb-6">Inizia aggiungendo il primo fornitore.</p>
                    <button onClick={() => setIsSupplierModalOpen(true)} className="btn-primary">
                        <PlusIcon className="w-5 h-5 mr-2" /> Crea Fornitore
                    </button>
                </div>
            )}
        </div>
      </div>
    </div>
    </PullToRefresh>
  );
};

export default Inventory;
