import React, { useMemo, useState } from 'react';
import { Customer, InventoryItem, Quote, QuoteLine } from '../lib/types';
import CustomerPicker from './CustomerPicker';
import { customerAddressLine } from '../lib/ops';
import { ArrowLeftIcon, PlusIcon, SearchIcon, TrashIcon, BoxIcon } from './Icons';
import { computeTotals, formatEuro, lineTotal, quoteLabel } from '../utils/quotes';

export type QuoteDraft = Omit<Quote, 'id' | 'year' | 'number' | 'status' | 'createdAt' | 'updatedAt' | 'createdBy' | 'createdByName'>;

interface QuoteFormProps {
  initial?: Quote | null;
  inventoryItems: InventoryItem[];
  isSaving: boolean;
  onSave: (draft: QuoteDraft, opts: { saveCustomer: boolean }) => void;
  onCancel: () => void;
  customers?: Customer[];
  presetCustomer?: Customer | null;
}

const addDays = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{children}</label>
);

const QuoteForm: React.FC<QuoteFormProps> = ({ initial, inventoryItems, isSaving, onSave, onCancel, customers = [], presetCustomer }) => {
  const [customerId, setCustomerId] = useState<string | undefined>(initial?.customerId ?? presetCustomer?.id);
  const [saveCustomer, setSaveCustomer] = useState<boolean>(!initial);
  const [customerName, setCustomerName] = useState(initial?.customerName || presetCustomer?.name || '');
  const [customerEmail, setCustomerEmail] = useState(initial?.customerEmail || presetCustomer?.email || '');
  const [customerPhone, setCustomerPhone] = useState(initial?.customerPhone || presetCustomer?.phone || '');
  const [customerAddress, setCustomerAddress] = useState(initial?.customerAddress || (presetCustomer ? customerAddressLine(presetCustomer) : ''));
  const [customerTaxId, setCustomerTaxId] = useState(initial?.customerTaxId || presetCustomer?.taxId || '');
  const [lines, setLines] = useState<QuoteLine[]>(initial?.lines?.length ? initial.lines : []);
  const [shippingCost, setShippingCost] = useState<string>(initial?.shippingCost ? String(initial.shippingCost) : '');
  const [vatRate, setVatRate] = useState<string>(String(initial?.vatRate ?? 22));
  const [pricesIncludeVat, setPricesIncludeVat] = useState<boolean>(initial?.pricesIncludeVat ?? true);
  const [validUntil, setValidUntil] = useState<string>(initial?.validUntil ? initial.validUntil.slice(0, 10) : addDays(30));
  const [notes, setNotes] = useState(initial?.notes || '');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const stockById = useMemo(() => {
    const m: Record<string, InventoryItem> = {};
    inventoryItems.forEach(i => { m[i.id] = i; });
    return m;
  }, [inventoryItems]);

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    return inventoryItems
      .filter(i => `${i.code} ${i.description} ${i.supplier}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [search, inventoryItems]);

  const totals = computeTotals({
    lines,
    shippingCost: Number(shippingCost) || 0,
    vatRate: Number(vatRate) || 0,
    pricesIncludeVat,
  });

  const addInventoryLine = (item: InventoryItem) => {
    setLines(prev => {
      const existing = prev.findIndex(l => l.inventoryId === item.id);
      if (existing >= 0) {
        return prev.map((l, i) => i === existing ? { ...l, quantity: (Number(l.quantity) || 0) + 1 } : l);
      }
      return [...prev, {
        inventoryId: item.id,
        code: item.code,
        description: item.description,
        quantity: 1,
        unitPrice: item.sellingPrice || 0,
        discountPct: 0,
      }];
    });
    setSearch('');
  };

  const addFreeLine = () => {
    setLines(prev => [...prev, { description: search.trim(), quantity: 1, unitPrice: 0, discountPct: 0 }]);
    setSearch('');
  };

  const updateLine = (index: number, patch: Partial<QuoteLine>) =>
    setLines(prev => prev.map((l, i) => i === index ? { ...l, ...patch } : l));

  const removeLine = (index: number) => setLines(prev => prev.filter((_, i) => i !== index));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLines = lines
      .filter(l => l.description.trim())
      .map(l => {
        const line: QuoteLine = {
          description: l.description.trim(),
          quantity: Math.max(0, Number(l.quantity) || 0),
          unitPrice: Number(l.unitPrice) || 0,
          discountPct: Number(l.discountPct) || 0,
        };
        // Firestore non accetta undefined: aggiungo i campi opzionali solo se presenti
        if (l.inventoryId) line.inventoryId = l.inventoryId;
        if (l.code) line.code = l.code;
        return line;
      });
    if (!customerName.trim()) { setError('Inserisci il nome del cliente.'); return; }
    if (cleanLines.length === 0) { setError('Aggiungi almeno una riga al preventivo.'); return; }
    setError('');
    onSave({
      customerId,
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim(),
      customerPhone: customerPhone.trim(),
      customerAddress: customerAddress.trim(),
      customerTaxId: customerTaxId.trim(),
      lines: cleanLines,
      shippingCost: Number(shippingCost) || 0,
      vatRate: Number(vatRate) || 0,
      pricesIncludeVat,
      validUntil: validUntil ? new Date(validUntil).toISOString() : '',
      notes: notes.trim(),
    }, { saveCustomer: !customerId && saveCustomer });
  };

  return (
    <div className="max-w-4xl mx-auto animate-fade-in pb-12">
      <div className="flex items-center gap-3 mb-5">
        <button type="button" onClick={onCancel} className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50" title="Torna ai preventivi">
          <ArrowLeftIcon className="w-5 h-5" />
        </button>
        <h1 className="text-2xl font-black text-slate-900 tracking-tighter uppercase">
          {initial ? `Preventivo ${quoteLabel(initial)}` : 'Nuovo preventivo'}
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* CLIENTE */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Cliente</h2>
          <div className="mb-4">
            <CustomerPicker
              customers={customers}
              selectedId={customerId}
              onSelect={(c) => {
                setCustomerId(c?.id);
                if (c) {
                  setCustomerName(c.name);
                  setCustomerEmail(c.email || '');
                  setCustomerPhone(c.phone || '');
                  setCustomerAddress(customerAddressLine(c));
                  setCustomerTaxId(c.taxId || '');
                }
              }}
            />
            {!customerId && (
              <label className="flex items-center gap-2 mt-2 text-xs font-semibold text-slate-600 cursor-pointer select-none">
                <input type="checkbox" checked={saveCustomer} onChange={(e) => setSaveCustomer(e.target.checked)} className="rounded border-slate-300" />
                Salva questo cliente in anagrafica
              </label>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Label>Nome / Ragione sociale *</Label>
              <input className="input-modern" value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Mario Rossi" />
            </div>
            <div>
              <Label>Email</Label>
              <input type="email" className="input-modern" value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} placeholder="cliente@email.it" />
            </div>
            <div>
              <Label>Telefono</Label>
              <input type="tel" className="input-modern" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Label>Indirizzo di spedizione</Label>
              <input className="input-modern" value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} placeholder="Via, CAP, Città (Prov)" />
            </div>
            <div>
              <Label>P.IVA / Codice fiscale</Label>
              <input className="input-modern" value={customerTaxId} onChange={e => setCustomerTaxId(e.target.value)} />
            </div>
            <div>
              <Label>Valido fino al</Label>
              <input type="date" className="input-modern" value={validUntil} onChange={e => setValidUntil(e.target.value)} />
            </div>
          </div>
        </section>

        {/* RIGHE */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Articoli</h2>

          <div className="relative mb-4">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <SearchIcon className="w-4 h-4 text-slate-400" />
            </div>
            <input
              className="input-modern"
              style={{ paddingLeft: '2.25rem' }}
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (suggestions[0]) addInventoryLine(suggestions[0]);
                  else if (search.trim()) addFreeLine();
                }
              }}
              placeholder="Cerca in inventario per codice o descrizione…"
            />
            {search.trim().length >= 2 && (
              <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                {suggestions.map(item => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => addInventoryLine(item)}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-3 border-b border-slate-100 last:border-0"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-900 truncate">{item.description}</span>
                      <span className="block text-[11px] text-slate-500 font-mono">{item.code} · {item.supplier}</span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className="block text-sm font-bold">{item.sellingPrice ? formatEuro(item.sellingPrice) : '—'}</span>
                      <span className={`block text-[11px] font-bold ${item.quantity > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>Giacenza {item.quantity}</span>
                    </span>
                  </button>
                ))}
                <button type="button" onClick={addFreeLine} className="w-full text-left px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2">
                  <PlusIcon className="w-4 h-4" /> Aggiungi “{search.trim()}” come riga libera (non scala giacenza)
                </button>
              </div>
            )}
          </div>

          {lines.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">Cerca un articolo dell'inventario o aggiungi una riga libera.</p>
          ) : (
            <ul className="space-y-3">
              {lines.map((l, i) => {
                const inv = l.inventoryId ? stockById[l.inventoryId] : undefined;
                const short = inv && (Number(l.quantity) || 0) > inv.quantity;
                return (
                  <li key={i} className="border border-slate-200 rounded-xl p-3">
                    <div className="flex items-start gap-2 mb-2">
                      <div className="flex-1 min-w-0">
                        <input
                          className="input-modern font-semibold"
                          value={l.description}
                          onChange={e => updateLine(i, { description: e.target.value })}
                          placeholder="Descrizione"
                        />
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px]">
                          {inv ? (
                            <span className={`inline-flex items-center gap-1 font-bold ${short ? 'text-rose-600' : 'text-emerald-700'}`}>
                              <BoxIcon className="w-3 h-3" /> {l.code} · giacenza {inv.quantity}{short ? ' — insufficiente' : ''}
                            </span>
                          ) : l.inventoryId ? (
                            <span className="font-bold text-amber-600">Articolo non più in inventario</span>
                          ) : (
                            <span className="text-slate-400">Riga libera</span>
                          )}
                        </div>
                      </div>
                      <button type="button" onClick={() => removeLine(i)} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Rimuovi riga">
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-2 items-end">
                      <div>
                        <Label>Q.tà</Label>
                        <input type="number" min="0" step="1" inputMode="numeric" className="input-modern" value={l.quantity} onChange={e => updateLine(i, { quantity: e.target.value as any })} />
                      </div>
                      <div>
                        <Label>Prezzo €</Label>
                        <input type="number" min="0" step="0.01" inputMode="decimal" className="input-modern" value={l.unitPrice} onChange={e => updateLine(i, { unitPrice: e.target.value as any })} />
                      </div>
                      <div>
                        <Label>Sconto %</Label>
                        <input type="number" min="0" max="100" step="0.5" inputMode="decimal" className="input-modern" value={l.discountPct ?? 0} onChange={e => updateLine(i, { discountPct: e.target.value as any })} />
                      </div>
                      <div className="text-right pb-2">
                        <span className="block text-[10px] font-bold text-slate-400 uppercase">Totale</span>
                        <span className="text-sm font-black text-slate-900">{formatEuro(lineTotal(l))}</span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* TOTALI */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Spedizione €</Label>
                <input type="number" min="0" step="0.01" inputMode="decimal" className="input-modern" value={shippingCost} onChange={e => setShippingCost(e.target.value)} placeholder="0,00" />
              </div>
              <div>
                <Label>IVA %</Label>
                <input type="number" min="0" step="1" className="input-modern" value={vatRate} onChange={e => setVatRate(e.target.value)} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer select-none">
              <input type="checkbox" checked={pricesIncludeVat} onChange={e => setPricesIncludeVat(e.target.checked)} className="rounded border-slate-300" />
              Prezzi inseriti IVA inclusa
            </label>
            <div>
              <Label>Note per il cliente</Label>
              <textarea className="input-modern min-h-[80px]" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Tempi di consegna, condizioni, montaggio incluso…" />
            </div>
          </div>
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 self-start">
            <dl className="space-y-1.5 text-sm">
              {totals.shipping > 0 && (
                <div className="flex justify-between"><dt className="text-slate-500">Spedizione</dt><dd>{formatEuro(totals.shipping)}</dd></div>
              )}
              <div className="flex justify-between"><dt className="text-slate-500">Imponibile</dt><dd>{formatEuro(totals.taxable)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">IVA {vatRate}%</dt><dd>{formatEuro(totals.vat)}</dd></div>
              <div className="flex justify-between border-t border-slate-300 pt-2 mt-2 text-lg font-black"><dt>Totale</dt><dd>{formatEuro(totals.total)}</dd></div>
            </dl>
          </div>
        </section>

        {error && <p className="text-sm font-bold text-rose-600 text-center">{error}</p>}

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-3">
          <button type="button" onClick={onCancel} className="btn-secondary py-3 px-6 uppercase text-xs font-black tracking-widest">Annulla</button>
          <button type="submit" disabled={isSaving} className="btn-primary py-3 px-8 uppercase text-xs font-black tracking-widest">
            {isSaving ? 'Salvataggio…' : 'Salva preventivo'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default QuoteForm;
