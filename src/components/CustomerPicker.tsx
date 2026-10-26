import React, { useMemo, useState } from 'react';
import type { Customer } from '../lib/types';
import { SearchIcon, CloseIcon } from './Icons';
import { customerAddressLine } from '../lib/ops';

interface Props {
  customers: Customer[];
  selectedId?: string;
  onSelect: (c: Customer | null) => void;
  placeholder?: string;
}

/** Ricerca cliente in anagrafica con suggerimenti mentre scrivi. */
const CustomerPicker: React.FC<Props> = ({ customers, selectedId, onSelect, placeholder = 'Cerca cliente per nome, email, telefono…' }) => {
  const [q, setQ] = useState('');
  const selected = selectedId ? customers.find((c) => c.id === selectedId) : undefined;

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const tokens = s.split(/\s+/);
    return customers.filter((c) => tokens.every((t) => (c.searchKey || c.name.toLowerCase()).includes(t))).slice(0, 8);
  }, [q, customers]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm font-black text-emerald-900 truncate">{selected.name}</p>
          <p className="text-[11px] text-emerald-800/80 truncate">
            {[customerAddressLine(selected), selected.email, selected.phone].filter(Boolean).join(' · ') || 'Cliente in anagrafica'}
          </p>
        </div>
        <button type="button" onClick={() => onSelect(null)} className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-100" title="Scollega cliente">
          <CloseIcon className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
        <SearchIcon className="w-4 h-4 text-slate-400" />
      </div>
      <input className="input-modern" style={{ paddingLeft: '2.25rem' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {results.length > 0 && (
        <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          {results.map((c) => (
            <button type="button" key={c.id} onClick={() => { onSelect(c); setQ(''); }}
              className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b border-slate-100 last:border-0">
              <span className="block text-sm font-semibold text-slate-900">{c.name}</span>
              <span className="block text-[11px] text-slate-500 truncate">{[c.city, c.email, c.phone].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default CustomerPicker;
