
import React, { useState, useMemo, useEffect } from 'react';
import { InventoryItem, GoodsItem } from '../lib/types';
import { CloseIcon, PlusIcon, CheckCircleIcon, TrashIcon } from './Icons';

interface NewInventoryItemDraft {
    description: string;
    quantity: number;
    code: string;
}

interface InventoryReceivingModalProps {
    item: GoodsItem;
    allSuppliers: string[];
    inventoryItems: InventoryItem[];
    onConfirm: (supplierName: string, updates: Record<string, number>, newItems: NewInventoryItemDraft[], createSupplier?: boolean) => void;
    onCancel: () => void;
}

const InventoryReceivingModal: React.FC<InventoryReceivingModalProps> = ({ item, allSuppliers, inventoryItems, onConfirm, onCancel }) => {
    const [selectedSupplier, setSelectedSupplier] = useState<string>(() => {
        const normalize = (str: string) => str.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
        const match = allSuppliers.find(s => normalize(s) === normalize(item.party));
        return match || '';
    });
    const [isCreatingSupplier, setIsCreatingSupplier] = useState(false);
    const [newSupplierName, setNewSupplierName] = useState(item.party);
    
    // Mappa per tenere traccia delle quantità da aggiungere agli esistenti: itemId -> quantityToAdd
    const [quantities, setQuantities] = useState<Record<string, number>>({});

    // Lista per i nuovi articoli trovati nelle note che non esistono in inventario
    const [itemsToCreate, setItemsToCreate] = useState<NewInventoryItemDraft[]>([]);

    useEffect(() => {
        const normalize = (str: string) => str.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
        const match = allSuppliers.find(s => normalize(s) === normalize(item.party));
        if (match) {
            setTimeout(() => setSelectedSupplier(match), 0);
        } else {
            setTimeout(() => setSelectedSupplier(''), 0);
        }
    }, [item.party, allSuppliers]);

    // Filtra prodotti in base al fornitore selezionato
    const supplierItems = useMemo(() => {
        const currentSupplier = isCreatingSupplier ? newSupplierName : selectedSupplier;
        if (!currentSupplier) return [];
        // Filtra inventario esistente per questo fornitore
        return inventoryItems.filter(i => (i.supplier || 'Nessun Fornitore') === currentSupplier);
    }, [selectedSupplier, isCreatingSupplier, newSupplierName, inventoryItems]);

    useEffect(() => {
        if (!item.notes) return;

        const normalize = (str: string) => str.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
        const currentSupplierItems = supplierItems;
        const newQuantities: Record<string, number> = {};
        const newDrafts: NewInventoryItemDraft[] = [];

        // Regex per trovare pattern tipo: "- Nome Articolo: 10 pz" o "* Nome: 5"
        // Supporta separatori come ':', '-' e suffissi come 'pz', 'pezzi'
        const regex = /(?:^|\n)[-*]\s*(.+?)(?::|\s-|\s)\s*(\d+)\s*(?:pz|pezzi|colli|q\.?t\.?à\.?)?/gim;
        
        let match;
        while ((match = regex.exec(item.notes)) !== null) {
            const description = match[1].trim();
            const quantity = parseInt(match[2], 10);

            if (description && !isNaN(quantity) && quantity > 0) {
                // Cerca se esiste già in inventario (Fuzzy match semplice sul nome o codice)
                const normalizedDesc = normalize(description);
                
                const existingItem = currentSupplierItems.find(i => 
                    normalize(i.description).includes(normalizedDesc) || 
                    normalize(i.code) === normalizedDesc
                );

                if (existingItem) {
                    // Trovato esistente -> Prepara aggiornamento quantità
                    newQuantities[existingItem.id] = quantity;
                } else {
                    // Non trovato -> Proponi creazione
                    newDrafts.push({
                        description: description,
                        quantity: quantity,
                        code: '' // Codice vuoto di default, utente può compilarlo
                    });
                }
            }
        }

        // Imposta stati iniziali
        setTimeout(() => {
            setQuantities(prev => {
                // Se abbiamo già quantità, non sovrascrivere tutto ma aggiungi se nuovi
                if (Object.keys(prev).length > 0) return prev;
                return { ...prev, ...newQuantities };
            });
            
            setItemsToCreate(prev => prev.length === 0 ? newDrafts : prev);
        }, 0);

    }, [item.notes, supplierItems]); // Ricalcola quando cambiano gli item disponibili (cambio fornitore)


    const handleQuantityChange = (itemId: string, val: string) => {
        const num = parseInt(val, 10);
        setQuantities(prev => ({
            ...prev,
            [itemId]: isNaN(num) ? 0 : num
        }));
    };

    const handleDraftChange = (index: number, field: keyof NewInventoryItemDraft, value: string | number) => {
        setItemsToCreate(prev => {
            const updated = [...prev];
            updated[index] = { ...updated[index], [field]: value };
            return updated;
        });
    };

    const removeDraft = (index: number) => {
        setItemsToCreate(prev => prev.filter((_, i) => i !== index));
    };
    
    const addEmptyDraft = () => {
        setItemsToCreate(prev => [...prev, { description: '', quantity: 1, code: '' }]);
    };

    const handleConfirm = () => {
        const finalSupplier = isCreatingSupplier ? newSupplierName.trim() : selectedSupplier;
        if (!finalSupplier) return;
        
        // Filtra draft validi
        const validDrafts = itemsToCreate.filter(d => d.description.trim() !== '');

        onConfirm(finalSupplier, quantities, validDrafts, isCreatingSupplier);
    };

    return (
        <div className="fixed inset-0 bg-black/60 z-50 flex justify-center items-center p-4 safe-overlay" onClick={onCancel}>
            <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[95vh] flex flex-col" onClick={e => e.stopPropagation()}>
                
                {/* Header */}
                <div className="flex justify-between items-center p-5 border-b border-slate-200 flex-shrink-0">
                    <div>
                        <h2 className="text-xl font-bold text-slate-900">Carico Inventario da Documento</h2>
                        <p className="text-sm text-slate-500">Merce da: <span className="font-semibold">{item.party}</span> ({item.quantity || 0} colli)</p>
                    </div>
                    <button onClick={onCancel} className="text-slate-400 hover:text-slate-600">
                        <CloseIcon />
                    </button>
                </div>

                {/* Content */}
                <div className="overflow-y-auto p-6 space-y-8">
                    
                    {/* 1. Selezione Fornitore */}
                    <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                        <h3 className="text-xs font-bold text-slate-500 uppercase mb-2 tracking-wide">
                            Identificazione Fornitore
                        </h3>
                        
                        {!selectedSupplier && !isCreatingSupplier ? (
                            <div className="space-y-4">
                                <p className="text-sm text-amber-700 bg-amber-50 p-2 rounded border border-amber-200">
                                    Il fornitore "<strong>{item.party}</strong>" non è in anagrafica. Seleziona un'azione:
                                </p>
                                <div className="flex flex-col sm:flex-row gap-4">
                                    <div className="flex-1">
                                        <select 
                                            className="block w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white text-slate-900"
                                            onChange={(e) => {
                                                setSelectedSupplier(e.target.value);
                                                setIsCreatingSupplier(false);
                                            }}
                                            value={selectedSupplier}
                                        >
                                            <option value="">-- Collega a Esistente --</option>
                                            {allSuppliers.map(s => <option key={s} value={s}>{s}</option>)}
                                        </select>
                                    </div>
                                    <div className="flex items-center justify-center text-slate-400 text-xs font-bold">O</div>
                                    <div className="flex-1">
                                         <button 
                                            onClick={() => {
                                                setIsCreatingSupplier(true);
                                                setSelectedSupplier('');
                                            }}
                                            className="w-full flex justify-center items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm font-medium text-slate-700 bg-white hover:bg-slate-50"
                                         >
                                             <PlusIcon className="w-4 h-4" />
                                             Crea nuovo "{item.party}"
                                         </button>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="flex items-center justify-between">
                                {isCreatingSupplier ? (
                                     <div className="flex items-center gap-2 w-full">
                                         <span className="text-sm font-semibold text-slate-600">Nuovo:</span>
                                         <input 
                                            type="text" 
                                            value={newSupplierName}
                                            onChange={e => setNewSupplierName(e.target.value)}
                                            className="flex-grow px-2 py-1 border border-blue-300 rounded-md text-sm bg-white text-slate-900"
                                            autoFocus
                                         />
                                          <button onClick={() => setIsCreatingSupplier(false)} className="text-slate-400 hover:text-slate-600">
                                             <CloseIcon />
                                         </button>
                                     </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <CheckCircleIcon className="w-5 h-5 text-emerald-500"/>
                                        <span className="text-lg font-bold text-slate-800">{selectedSupplier}</span>
                                    </div>
                                )}
                                {!isCreatingSupplier && (
                                    <button onClick={() => setSelectedSupplier('')} className="text-xs text-blue-600 hover:underline font-medium">
                                        Cambia
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {(selectedSupplier || isCreatingSupplier) && (
                        <>
                            {/* 2. Nuovi Articoli Rilevati (Da creare) */}
                            {itemsToCreate.length > 0 && (
                                <div className="border border-blue-100 bg-blue-50 rounded-lg p-4">
                                    <div className="flex justify-between items-center mb-3">
                                        <h3 className="text-sm font-bold text-blue-800 uppercase flex items-center gap-2">
                                            <PlusIcon className="w-4 h-4" />
                                            Nuovi Articoli Rilevati dalle Note
                                        </h3>
                                        <span className="text-xs text-blue-600 bg-blue-100 px-2 py-1 rounded-full">Saranno creati in anagrafica</span>
                                    </div>
                                    <div className="space-y-2">
                                        {itemsToCreate.map((draft, idx) => (
                                            <div key={idx} className="flex flex-col sm:flex-row gap-2 items-start sm:items-center bg-white p-2 rounded border border-blue-200 shadow-sm">
                                                <input 
                                                    type="text" 
                                                    placeholder="Codice (opz.)"
                                                    value={draft.code}
                                                    onChange={e => handleDraftChange(idx, 'code', e.target.value)}
                                                    className="w-full sm:w-24 px-2 py-1 border border-slate-300 rounded text-sm bg-white text-slate-900"
                                                />
                                                <input 
                                                    type="text" 
                                                    placeholder="Descrizione"
                                                    value={draft.description}
                                                    onChange={e => handleDraftChange(idx, 'description', e.target.value)}
                                                    className="flex-grow w-full px-2 py-1 border border-slate-300 rounded text-sm font-medium bg-white text-slate-900"
                                                />
                                                <div className="flex items-center gap-2 w-full sm:w-auto">
                                                    <input 
                                                        type="number" 
                                                        min="1"
                                                        value={draft.quantity}
                                                        onChange={e => handleDraftChange(idx, 'quantity', parseInt(e.target.value) || 0)}
                                                        className="w-20 px-2 py-1 border border-slate-300 rounded text-sm text-center bg-white text-slate-900"
                                                    />
                                                    <span className="text-xs text-slate-500">pz</span>
                                                    <button onClick={() => removeDraft(idx)} className="ml-2 text-slate-400 hover:text-red-500">
                                                        <TrashIcon className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <button onClick={addEmptyDraft} className="mt-3 text-xs font-medium text-blue-600 hover:text-blue-800 flex items-center gap-1">
                                        <PlusIcon className="w-3 h-3"/> Aggiungi riga manuale
                                    </button>
                                </div>
                            )}

                            {/* 3. Aggiornamento Esistenti */}
                            <div>
                                <h3 className="text-xs font-bold text-slate-500 uppercase mb-3 tracking-wide">
                                    Aggiorna Giacenze Esistenti
                                </h3>
                                
                                {supplierItems.length > 0 ? (
                                    <div className="border border-slate-200 rounded-lg overflow-hidden max-h-[40vh] overflow-y-auto">
                                        <table className="min-w-full divide-y divide-slate-200">
                                            <thead className="bg-slate-50 sticky top-0 z-10">
                                                <tr>
                                                    <th className="px-4 py-2 text-left text-xs font-medium text-slate-500 uppercase">Prodotto</th>
                                                    <th className="px-4 py-2 text-center text-xs font-medium text-slate-500 uppercase w-24">Attuale</th>
                                                    <th className="px-4 py-2 text-center text-xs font-medium text-slate-500 uppercase w-32 bg-emerald-50 text-emerald-700">Da Aggiungere</th>
                                                </tr>
                                            </thead>
                                            <tbody className="bg-white divide-y divide-slate-200">
                                                {supplierItems.map(invItem => {
                                                    const val = quantities[invItem.id];
                                                    const hasAutoVal = val !== undefined && val !== 0;
                                                    return (
                                                        <tr key={invItem.id} className={`hover:bg-slate-50 ${hasAutoVal ? 'bg-emerald-50/30' : ''}`}>
                                                            <td className="px-4 py-2">
                                                                <div className="text-sm font-medium text-slate-900">{invItem.description}</div>
                                                                <div className="text-xs text-slate-500 font-mono">{invItem.code}</div>
                                                            </td>
                                                            <td className="px-4 py-2 text-center text-sm text-slate-500">
                                                                {invItem.quantity}
                                                            </td>
                                                            <td className="px-4 py-2">
                                                                <input 
                                                                    type="number"
                                                                    min="0"
                                                                    placeholder="0"
                                                                    value={quantities[invItem.id] || ''}
                                                                    className={`w-full text-center border rounded-md py-1 px-2 focus:ring-blue-500 focus:border-blue-500 sm:text-sm bg-white text-slate-900 ${hasAutoVal ? 'border-emerald-300 ring-1 ring-emerald-200 font-bold text-emerald-700' : 'border-slate-300'}`}
                                                                    onChange={(e) => handleQuantityChange(invItem.id, e.target.value)}
                                                                />
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <div className="text-center p-6 border-2 border-dashed border-slate-200 rounded-lg bg-slate-50">
                                        <p className="text-slate-500 text-sm">Nessun prodotto in anagrafica per questo fornitore.</p>
                                        <p className="text-xs text-slate-400 mt-1">Usa la sezione sopra per creare nuovi articoli o vai in Inventario.</p>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="flex justify-end items-center p-5 border-t border-slate-200 bg-slate-50 rounded-b-xl gap-3 flex-shrink-0">
                    <button onClick={onCancel} className="px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium text-slate-700 bg-white hover:bg-slate-50">
                        Annulla
                    </button>
                    <button 
                        onClick={handleConfirm}
                        disabled={!selectedSupplier && !isCreatingSupplier}
                        className="px-6 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-slate-800 hover:bg-slate-700 disabled:bg-slate-400"
                    >
                        Conferma e Carica
                    </button>
                </div>
            </div>
        </div>
    );
};

export default InventoryReceivingModal;
