import React, { useMemo, useState } from 'react';
import { Customer, InventoryItem, Quote, QuoteStatus } from '../lib/types';
import { PlusIcon, SearchIcon, PencilIcon, PrinterIcon, TrashIcon, TruckIcon, DocumentTextIcon, ExclamationTriangleIcon } from './Icons';
import Modal from './Modal';
import QuoteForm, { type QuoteDraft } from './QuoteForm';
import {
  QUOTE_STATUS_LABELS, QUOTE_STATUS_STYLES, quoteLabel, computeTotals, formatEuro, formatDate,
  printQuote, buildQuoteMailto, findStockShortages,
} from '../utils/quotes';
import { useToast } from '../contexts/ToastContext';

interface QuotesProps {
  quotes: Quote[];
  inventoryItems: InventoryItem[];
  isSaving: boolean;
  onSave: (draft: QuoteDraft, existing: Quote | null, opts: { saveCustomer: boolean }) => Promise<boolean>;
  customers: Customer[];
  canDelete: boolean;
  canConvert: boolean;
  canWrite: boolean;
  initialEditId?: string | null;
  presetCustomerId?: string | null;
  onDelete: (quote: Quote) => Promise<void>;
  onUpdateStatus: (quote: Quote, status: QuoteStatus) => Promise<void>;
  onConvert: (quote: Quote) => Promise<boolean>;
  onOpenGoods: (goodsId: string) => void;
}

const EDITABLE_STATUSES = [QuoteStatus.DRAFT, QuoteStatus.SENT, QuoteStatus.ACCEPTED, QuoteStatus.REJECTED];

const Quotes: React.FC<QuotesProps> = ({ quotes, inventoryItems, isSaving, onSave, onDelete, onUpdateStatus, onConvert, onOpenGoods, customers, canDelete, canConvert, canWrite, initialEditId, presetCustomerId }) => {
  const { showToast } = useToast();
  const [mode, setMode] = useState<'list' | 'edit'>('list');
  const [editing, setEditing] = useState<Quote | null>(null);
  const [queryText, setQueryText] = useState('');
  const [filterStatus, setFilterStatus] = useState<QuoteStatus | 'OPEN' | 'ALL'>('OPEN');
  const [toConvert, setToConvert] = useState<Quote | null>(null);
  const [toDelete, setToDelete] = useState<Quote | null>(null);
  const [isConverting, setIsConverting] = useState(false);

  const stock = useMemo(() => {
    const m: Record<string, number> = {};
    inventoryItems.forEach(i => { m[i.id] = Number(i.quantity) || 0; });
    return m;
  }, [inventoryItems]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return quotes.filter(item => {
      if (filterStatus === 'OPEN' && (item.status === QuoteStatus.CONVERTED || item.status === QuoteStatus.REJECTED)) return false;
      if (filterStatus !== 'OPEN' && filterStatus !== 'ALL' && item.status !== filterStatus) return false;
      if (!q) return true;
      const hay = [quoteLabel(item), item.customerName, item.customerEmail, item.customerPhone, ...item.lines.map(l => `${l.code || ''} ${l.description}`)].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [quotes, queryText, filterStatus]);

  const openNew = () => { setEditing(null); setMode('edit'); };
  const openEdit = (q: Quote) => { setEditing(q); setMode('edit'); };

  React.useEffect(() => {
    if (!initialEditId) return;
    if (initialEditId === 'nuovo') { setEditing(null); setMode('edit'); return; }
    const q = quotes.find((x) => x.id === initialEditId);
    if (q) { setEditing(q); setMode('edit'); }
  }, [initialEditId, quotes.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async (draft: QuoteDraft, opts: { saveCustomer: boolean }) => {
    const ok = await onSave(draft, editing, opts);
    if (ok) { setMode('list'); setEditing(null); }
  };

  const handlePrint = (q: Quote) => {
    if (!printQuote(q)) showToast('Il browser ha bloccato la finestra: consenti i popup per questo sito.', 'error');
  };

  const handleEmail = (q: Quote) => {
    window.location.href = buildQuoteMailto(q);
    if (q.status === QuoteStatus.DRAFT) onUpdateStatus(q, QuoteStatus.SENT);
  };

  const confirmConvert = async () => {
    if (!toConvert) return;
    setIsConverting(true);
    const ok = await onConvert(toConvert);
    setIsConverting(false);
    if (ok) setToConvert(null);
  };

  if (mode === 'edit') {
    return (
      <QuoteForm
        initial={editing}
        inventoryItems={inventoryItems}
        customers={customers}
        presetCustomer={!editing && presetCustomerId ? customers.find((c) => c.id === presetCustomerId) : null}
        isSaving={isSaving}
        onSave={handleSave}
        onCancel={() => { setMode('list'); setEditing(null); }}
      />
    );
  }

  const convertShortages = toConvert ? findStockShortages(toConvert.lines, stock) : [];
  const convertFreeLines = toConvert ? toConvert.lines.filter(l => !l.inventoryId) : [];
  const convertMissing = toConvert ? toConvert.lines.filter(l => l.inventoryId && stock[l.inventoryId] === undefined) : [];

  return (
    <div className="animate-fade-in pb-12 px-1 sm:px-4 max-w-7xl mx-auto">
      {toDelete && (
        <Modal title="Elimina preventivo" onClose={() => setToDelete(null)}>
          <div className="p-6 text-center">
            <p className="text-lg font-black text-slate-900 mb-2 tracking-tight">ELIMINARE IL PREVENTIVO {quoteLabel(toDelete)}?</p>
            <p className="text-sm text-slate-500 mb-8">Cliente: {toDelete.customerName}. L'azione è irreversibile.</p>
            <div className="flex flex-col sm:flex-row justify-center gap-3">
              <button onClick={() => setToDelete(null)} className="btn-secondary px-8 py-3 uppercase text-xs font-black tracking-widest">Annulla</button>
              <button
                onClick={async () => { await onDelete(toDelete); setToDelete(null); }}
                className="bg-red-600 text-white font-black uppercase text-xs tracking-widest px-8 py-3 rounded-xl shadow-lg hover:bg-red-700 transition-all active:scale-95"
              >Sì, elimina</button>
            </div>
          </div>
        </Modal>
      )}

      {toConvert && (
        <Modal title={`Preventivo ${quoteLabel(toConvert)} → Uscita merce`} onClose={() => !isConverting && setToConvert(null)}>
          <div className="p-6 space-y-4">
            <p className="text-sm text-slate-600">
              Verrà creata una registrazione di <strong>uscita merce</strong> per <strong>{toConvert.customerName}</strong> con le righe del preventivo,
              e le giacenze degli articoli collegati all'inventario verranno scalate.
            </p>
            {convertShortages.length > 0 && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-sm text-rose-800">
                <p className="font-black flex items-center gap-1.5 mb-1"><ExclamationTriangleIcon className="w-4 h-4" /> Giacenza insufficiente</p>
                <ul className="list-disc pl-5">
                  {convertShortages.map(s => (
                    <li key={s.line.inventoryId}>{s.line.description}: disponibili {s.available}. La giacenza verrà portata a 0.</li>
                  ))}
                </ul>
              </div>
            )}
            {(convertFreeLines.length > 0 || convertMissing.length > 0) && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-800">
                <p className="font-black mb-1">Righe che non scalano giacenza</p>
                <ul className="list-disc pl-5">
                  {[...convertFreeLines, ...convertMissing].map((l, i) => <li key={i}>{l.description}</li>)}
                </ul>
              </div>
            )}
            <div className="flex flex-col sm:flex-row justify-end gap-3 pt-2">
              <button disabled={isConverting} onClick={() => setToConvert(null)} className="btn-secondary px-6 py-3 uppercase text-xs font-black tracking-widest">Annulla</button>
              <button
                disabled={isConverting}
                onClick={confirmConvert}
                className="bg-[#073b4c] hover:bg-[#052d3a] text-white font-black uppercase text-xs tracking-widest px-6 py-3 rounded-xl shadow-lg transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <TruckIcon className="w-4 h-4" /> {isConverting ? 'Creazione…' : 'Crea uscita e scala giacenze'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div className="flex items-center gap-4">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tighter uppercase">Preventivi</h1>
          <span className="text-xs font-black text-slate-400 bg-slate-100 px-3 py-1 rounded-full">{filtered.length}</span>
        </div>
        {canWrite && <button onClick={openNew} className="btn-primary w-full sm:w-auto flex items-center justify-center gap-2 py-2.5 px-6 text-xs font-black tracking-widest">
          <PlusIcon className="w-4 h-4" /> NUOVO PREVENTIVO
        </button>}
      </div>

      <div className="bg-white p-3 rounded-2xl shadow-sm border border-slate-200 mb-6 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
        <div className="relative flex-grow">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
            <SearchIcon className="h-4 w-4 text-slate-400" />
          </div>
          <input
            type="text"
            className="block w-full pl-11 pr-4 py-2.5 border-slate-200 bg-slate-50 focus:bg-white focus:ring-1 focus:ring-slate-800 text-sm rounded-xl transition-all"
            placeholder="Cerca numero, cliente, articolo…"
            value={queryText}
            onChange={e => setQueryText(e.target.value)}
          />
        </div>
        <select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value as any)}
          className="w-full md:w-auto py-2.5 px-4 text-sm border-slate-200 bg-slate-50 focus:bg-white rounded-xl font-bold cursor-pointer"
        >
          <option value="OPEN">Aperti</option>
          <option value="ALL">Tutti</option>
          {Object.values(QuoteStatus).map(s => <option key={s} value={s}>{QUOTE_STATUS_LABELS[s]}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-slate-300">
          <DocumentTextIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-500">{quotes.length === 0 ? 'Nessun preventivo ancora.' : 'Nessun preventivo con questi filtri.'}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map(q => {
            const totals = computeTotals(q);
            const isConverted = q.status === QuoteStatus.CONVERTED;
            const expired = q.validUntil && !isConverted && q.status !== QuoteStatus.REJECTED && new Date(q.validUntil) < new Date(new Date().toDateString());
            const shortages = isConverted ? [] : findStockShortages(q.lines, stock);
            return (
              <li key={q.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-[11px] font-mono font-bold text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5">N° {quoteLabel(q)}</span>
                      <h3 className="text-base font-black text-slate-900 truncate">{q.customerName}</h3>
                      <span className={`text-[10px] font-black uppercase tracking-wider border rounded-md px-2 py-0.5 ${QUOTE_STATUS_STYLES[q.status]}`}>{QUOTE_STATUS_LABELS[q.status]}</span>
                      {expired && <span className="text-[10px] font-black uppercase tracking-wider border rounded-md px-2 py-0.5 bg-amber-50 text-amber-700 border-amber-200">Scaduto</span>}
                      {shortages.length > 0 && <span className="text-[10px] font-black uppercase tracking-wider border rounded-md px-2 py-0.5 bg-rose-50 text-rose-700 border-rose-200">Giacenza insufficiente</span>}
                    </div>
                    <p className="text-sm text-slate-500 truncate">
                      {q.lines.map(l => `${l.quantity}× ${l.description}`).join(' · ')}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {formatDate(q.createdAt)}{q.validUntil ? ` · valido fino al ${formatDate(q.validUntil)}` : ''} · inserito da {q.createdByName || q.createdBy?.split('@')[0]}
                    </p>
                  </div>

                  <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0">
                    <span className="text-lg font-black text-slate-900 lg:mr-2">{formatEuro(totals.total)}</span>
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => handlePrint(q)} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50" title="PDF / Stampa"><PrinterIcon className="w-4 h-4" /></button>
                      <button onClick={() => handleEmail(q)} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-black px-3" title="Prepara email al cliente">@</button>
                      {!isConverted && canWrite && (
                        <>
                          <button onClick={() => openEdit(q)} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50" title="Modifica"><PencilIcon className="w-4 h-4" /></button>
                          {canDelete && <button onClick={() => setToDelete(q)} className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-600" title="Elimina"><TrashIcon className="w-4 h-4" /></button>}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-100">
                  {isConverted ? (
                    <button
                      onClick={() => q.convertedGoodsId && onOpenGoods(q.convertedGoodsId)}
                      className="text-xs font-black text-[#073b4c] hover:underline flex items-center gap-1.5"
                    >
                      <TruckIcon className="w-4 h-4" /> Uscita merce N° {q.convertedRegistrationNumber} del {formatDate(q.convertedAt)} →
                    </button>
                  ) : (
                    <>
                      <select
                        value={q.status}
                        onChange={e => onUpdateStatus(q, e.target.value as QuoteStatus)}
                        disabled={!canWrite}
                        className="py-2 px-3 text-xs border-slate-200 bg-slate-50 rounded-xl font-bold cursor-pointer"
                      >
                        {EDITABLE_STATUSES.map(s => <option key={s} value={s}>{QUOTE_STATUS_LABELS[s]}</option>)}
                      </select>
                      {canConvert ? <button
                        onClick={() => setToConvert(q)}
                        className="bg-[#073b4c] hover:bg-[#052d3a] text-white text-xs font-black uppercase tracking-wider px-4 py-2.5 rounded-xl shadow-sm flex items-center justify-center gap-2 active:scale-95 transition-all"
                      >
                        <TruckIcon className="w-4 h-4" /> Converti in uscita
                      </button> : <span className="text-[11px] font-semibold text-slate-400">Il magazzino lo trasformerà in uscita</span>}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default Quotes;
