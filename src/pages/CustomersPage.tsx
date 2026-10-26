import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useActor } from '../hooks/useActor';
import type { Customer } from '../lib/types';
import { GoodsType, QuoteStatus } from '../lib/types';
import * as ops from '../lib/ops';
import Modal from '../components/Modal';
import { PlusIcon, SearchIcon, PencilIcon, TrashIcon, TruckIcon } from '../components/Icons';
import { QuoteIcon, ContactIcon } from '../components/NavIcons';
import { computeTotals, formatEuro, formatDate, quoteLabel, QUOTE_STATUS_LABELS, QUOTE_STATUS_STYLES } from '../utils/quotes';

const EMPTY: ops.CustomerDraft = { name: '', email: '', phone: '', address: '', zip: '', city: '', province: '', country: 'Italia', taxId: '', notes: '' };

const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <div className={className}>
    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{label}</label>
    {children}
  </div>
);

const CustomerForm: React.FC<{
  initial?: Customer | null;
  saving: boolean;
  onSave: (d: ops.CustomerDraft) => void;
  onCancel: () => void;
}> = ({ initial, saving, onSave, onCancel }) => {
  const [d, setD] = useState<ops.CustomerDraft>(() => (initial ? { ...EMPTY, ...initial } : EMPTY));
  const [error, setError] = useState('');
  const set = (k: keyof ops.CustomerDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD((x) => ({ ...x, [k]: e.target.value }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!d.name?.trim()) { setError('Il nome è obbligatorio.'); return; }
        const trimmed = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as ops.CustomerDraft;
        onSave(trimmed);
      }}
      className="space-y-4"
    >
      <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
        <Field label="Nome / Ragione sociale *" className="sm:col-span-6"><input className="input-modern" value={d.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Email" className="sm:col-span-3"><input type="email" inputMode="email" className="input-modern" value={d.email} onChange={set('email')} /></Field>
        <Field label="Telefono" className="sm:col-span-3"><input type="tel" inputMode="tel" className="input-modern" value={d.phone} onChange={set('phone')} /></Field>
        <Field label="Indirizzo" className="sm:col-span-6"><input className="input-modern" value={d.address} onChange={set('address')} placeholder="Via e numero civico" /></Field>
        <Field label="CAP" className="sm:col-span-1"><input inputMode="numeric" className="input-modern" value={d.zip} onChange={set('zip')} /></Field>
        <Field label="Città" className="sm:col-span-3"><input className="input-modern" value={d.city} onChange={set('city')} /></Field>
        <Field label="Prov." className="sm:col-span-1"><input className="input-modern uppercase" maxLength={2} value={d.province} onChange={set('province')} /></Field>
        <Field label="Paese" className="sm:col-span-1"><input className="input-modern" value={d.country} onChange={set('country')} /></Field>
        <Field label="P.IVA / Codice fiscale" className="sm:col-span-6"><input className="input-modern" value={d.taxId} onChange={set('taxId')} /></Field>
        <Field label="Note" className="sm:col-span-6"><textarea className="input-modern min-h-[70px]" value={d.notes} onChange={set('notes')} placeholder="Preferenze, orari consegna, misure bici…" /></Field>
      </div>
      {error && <p className="text-sm font-bold text-rose-600">{error}</p>}
      <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-secondary py-2.5">Annulla</button>
        <button type="submit" disabled={saving} className="btn-primary py-2.5 px-6">{saving ? 'Salvataggio…' : 'Salva cliente'}</button>
      </div>
    </form>
  );
};

const CustomersPage: React.FC = () => {
  const { customers, quotes, goods } = useData();
  const { can } = useAuth();
  const { showToast } = useToast();
  const actor = useActor();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Customer | null | undefined>(undefined);
  const [toDelete, setToDelete] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);
  const openId = params.get('id');
  const open = openId ? customers.find((c) => c.id === openId) : undefined;

  const filtered = useMemo(() => {
    const tokens = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!tokens.length) return customers;
    return customers.filter((c) => tokens.every((t) => (c.searchKey || c.name.toLowerCase()).includes(t)));
  }, [customers, q]);

  // Pratiche del cliente: collegate per id oppure con lo stesso nome (storico precedente all'anagrafica)
  const related = useMemo(() => {
    if (!open) return { quotes: [], goods: [] };
    const name = open.name.trim().toLowerCase();
    const match = (id?: string, n?: string) => id === open.id || (!!n && n.trim().toLowerCase() === name);
    return {
      quotes: quotes.filter((x) => match(x.customerId, x.customerName)),
      goods: goods.filter((g) => g.type === GoodsType.OUTGOING && match(g.customerId, g.party)),
    };
  }, [open, quotes, goods]);

  const save = async (d: ops.CustomerDraft) => {
    setSaving(true);
    try {
      const id = await ops.saveCustomer(actor, d, editing);
      showToast(editing ? 'Cliente aggiornato.' : 'Cliente creato.', 'success');
      setEditing(undefined);
      setParams({ id });
    } catch (e) {
      console.error(e);
      showToast('Errore salvataggio cliente.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="animate-fade-in pb-12 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-5">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tighter uppercase">Clienti</h1>
          <span className="text-xs font-black text-slate-400 bg-slate-100 px-3 py-1 rounded-full">{filtered.length}</span>
        </div>
        {can('customers.write') && (
          <button onClick={() => setEditing(null)} className="btn-primary w-full sm:w-auto flex items-center justify-center gap-2 py-2.5 px-6 text-xs font-black tracking-widest uppercase">
            <PlusIcon className="w-4 h-4" /> Nuovo cliente
          </button>
        )}
      </div>

      <div className="relative mb-5">
        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none"><SearchIcon className="h-4 w-4 text-slate-400" /></div>
        <input className="block w-full pl-11 pr-4 py-3 border border-slate-200 bg-white text-sm rounded-2xl shadow-sm focus:ring-1 focus:ring-slate-800 focus:outline-none"
          placeholder="Cerca per nome, email, telefono, città, P.IVA…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-slate-300">
          <ContactIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-500">{customers.length ? 'Nessun cliente trovato.' : 'Nessun cliente in anagrafica. I clienti dei preventivi vengono salvati qui automaticamente.'}</p>
        </div>
      ) : (
        <ul className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
          {filtered.map((c) => (
            <li key={c.id}>
              <button onClick={() => setParams({ id: c.id })} className="w-full text-left px-4 py-3 hover:bg-slate-50 flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-sm font-black text-slate-500 shrink-0">
                  {c.name.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-slate-900 truncate">{c.name}</span>
                  <span className="block text-xs text-slate-500 truncate">{[c.city, c.phone, c.email].filter(Boolean).join(' · ') || '—'}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && editing === undefined && (
        <Modal title={open.name} onClose={() => setParams({})}>
          <div className="p-5 space-y-5">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
              {[
                ['Email', open.email && <a className="text-blue-700 underline" href={`mailto:${open.email}`}>{open.email}</a>],
                ['Telefono', open.phone && <a className="text-blue-700 underline" href={`tel:${open.phone.replace(/\s+/g, '')}`}>{open.phone}</a>],
                ['Indirizzo', ops.customerAddressLine(open)],
                ['P.IVA / C.F.', open.taxId],
              ].map(([k, v]) => (
                <div key={k as string}>
                  <dt className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{k}</dt>
                  <dd className="font-semibold text-slate-800 break-words">{v || '—'}</dd>
                </div>
              ))}
              {open.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Note</dt>
                  <dd className="text-slate-700 whitespace-pre-wrap">{open.notes}</dd>
                </div>
              )}
            </dl>

            <div className="flex flex-wrap gap-2">
              {can('quotes.write') && (
                <button onClick={() => navigate(`/preventivi?apri=nuovo&cliente=${open.id}`)} className="btn-primary flex items-center gap-2 text-xs font-black uppercase tracking-wider">
                  <QuoteIcon className="w-4 h-4" /> Nuovo preventivo
                </button>
              )}
              {can('customers.write') && (
                <button onClick={() => setEditing(open)} className="btn-secondary flex items-center gap-2 text-xs font-black uppercase tracking-wider">
                  <PencilIcon className="w-4 h-4" /> Modifica
                </button>
              )}
              {can('customers.delete') && (
                <button onClick={() => setToDelete(open)} className="btn-secondary text-rose-600 flex items-center gap-2 text-xs font-black uppercase tracking-wider">
                  <TrashIcon className="w-4 h-4" /> Elimina
                </button>
              )}
            </div>

            <section>
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Preventivi ({related.quotes.length})</h3>
              {related.quotes.length === 0 ? <p className="text-sm text-slate-400">Nessuno.</p> : (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {related.quotes.map((x) => (
                    <li key={x.id}>
                      <Link to={x.status === QuoteStatus.CONVERTED && x.convertedGoodsId ? `/uscite?item=${x.convertedGoodsId}` : `/preventivi?apri=${x.id}`}
                        className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50 text-sm">
                        <span className="font-mono text-xs text-slate-500">{quoteLabel(x)}</span>
                        <span className={`text-[10px] font-black uppercase border rounded px-1.5 py-0.5 ${QUOTE_STATUS_STYLES[x.status]}`}>{QUOTE_STATUS_LABELS[x.status]}</span>
                        <span className="ml-auto font-bold">{formatEuro(computeTotals(x).total)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Spedizioni ({related.goods.length})</h3>
              {related.goods.length === 0 ? <p className="text-sm text-slate-400">Nessuna.</p> : (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {related.goods.slice(0, 20).map((g) => (
                    <li key={g.id}>
                      <Link to={`/uscite?item=${g.id}`} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 text-sm">
                        <TruckIcon className="w-4 h-4 text-slate-400" />
                        <span className="font-mono text-xs text-slate-500">N° {g.registrationNumber}</span>
                        <span className="text-slate-600">{formatDate(g.createdAt)}</span>
                        {g.trackingInfo && <span className="ml-auto text-xs font-bold text-emerald-700 truncate max-w-[40%]">{g.trackingInfo}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </Modal>
      )}

      {editing !== undefined && (
        <Modal title={editing ? `Modifica ${editing.name}` : 'Nuovo cliente'} onClose={() => setEditing(undefined)}>
          <div className="p-5"><CustomerForm initial={editing} saving={saving} onSave={save} onCancel={() => setEditing(undefined)} /></div>
        </Modal>
      )}

      {toDelete && (
        <Modal title="Eliminare il cliente?" onClose={() => setToDelete(null)}>
          <div className="p-5 space-y-4">
            <p className="text-sm text-slate-600"><strong>{toDelete.name}</strong> verrà rimosso dall'anagrafica. Preventivi e spedizioni già registrati restano invariati.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setToDelete(null)} className="btn-secondary">Annulla</button>
              <button
                onClick={async () => {
                  try { await ops.deleteCustomer(actor, toDelete); showToast('Cliente eliminato.', 'success'); setParams({}); }
                  catch { showToast('Errore eliminazione.', 'error'); }
                  setToDelete(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-bold"
              >Elimina</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default CustomersPage;
