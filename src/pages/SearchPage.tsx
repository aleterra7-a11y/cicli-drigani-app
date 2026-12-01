import React, { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import SearchResults from '../components/SearchResults';
import { useData } from '../contexts/DataContext';
import { GoodsType } from '../lib/types';
import { quoteLabel, QUOTE_STATUS_LABELS } from '../utils/quotes';

const norm = (s: string) => s.toLowerCase().replace('#', '').replace('n°', '').trim();

const Section: React.FC<{ title: string; count: number; children: React.ReactNode }> = ({ title, count, children }) =>
  count === 0 ? null : (
    <section className="mb-6">
      <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{title} ({count})</h2>
      <ul className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">{children}</ul>
    </section>
  );

/** Ricerca unica su spedizioni, preventivi, clienti, montaggi e inventario. */
const SearchPage: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { goods, quotes, customers, assemblies, inventory, logs } = useData();
  const q = norm(params.get('q') || '');

  const r = useMemo(() => {
    if (!q) return { goods: [], quotes: [], customers: [], assemblies: [], inventory: [] };
    const has = (...xs: (string | number | undefined)[]) => xs.some((x) => x !== undefined && String(x).toLowerCase().includes(q));
    return {
      goods: goods.filter((g) => has(g.party, g.notes, g.trackingInfo, g.registrationNumber, g.quoteLabel)),
      quotes: quotes.filter((x) => has(quoteLabel(x), x.customerName, x.customerEmail, x.customerPhone, ...x.lines.map((l) => l.description))),
      customers: customers.filter((c) => has(c.searchKey, c.name)),
      assemblies: assemblies.filter((a) => has(a.customerOrOrder, a.bikeBrandModel, a.contact, a.notes)),
      inventory: inventory.filter((i) => has(i.code, i.description, i.supplier)).slice(0, 30),
    };
  }, [q, goods, quotes, customers, assemblies, inventory]);

  const total = r.goods.length + r.quotes.length + r.customers.length + r.assemblies.length + r.inventory.length;

  return (
    <div className="max-w-4xl mx-auto pb-12 animate-fade-in">
      {r.goods.length === 0 && (
        <>
          <h1 className="text-2xl font-black tracking-tighter uppercase mb-1">Ricerca</h1>
          <p className="text-sm text-slate-500 mb-6">“{params.get('q')}” · {total} risultati</p>
        </>
      )}

      {r.goods.length > 0 && (
        <div className="mb-6">
          <SearchResults results={r.goods} query={params.get('q') || ''} logs={logs} onClearSearch={() => navigate('/')}
            onSearch={(q) => navigate(`/cerca?q=${encodeURIComponent(q)}`)}
            onNavigateToItem={(g) => navigate(`${g.type === GoodsType.INCOMING ? '/entrate' : '/uscite'}?item=${g.id}`)} />
        </div>
      )}
      <Section title="Preventivi" count={r.quotes.length}>
        {r.quotes.map((x) => (
          <li key={x.id}><Link to={`/preventivi?apri=${x.id}`} className="flex gap-3 px-4 py-3 hover:bg-slate-50 text-sm">
            <span className="font-mono text-xs text-slate-500">{quoteLabel(x)}</span><span className="font-bold">{x.customerName}</span>
            <span className="ml-auto text-xs text-slate-500">{QUOTE_STATUS_LABELS[x.status]}</span></Link></li>
        ))}
      </Section>
      <Section title="Clienti" count={r.customers.length}>
        {r.customers.map((c) => (
          <li key={c.id}><Link to={`/clienti?id=${c.id}`} className="block px-4 py-3 hover:bg-slate-50 text-sm">
            <span className="font-bold">{c.name}</span> <span className="text-slate-500">{[c.city, c.phone].filter(Boolean).join(' · ')}</span></Link></li>
        ))}
      </Section>
      <Section title="Montaggi" count={r.assemblies.length}>
        {r.assemblies.map((a) => (
          <li key={a.id}><Link to="/montaggi" className="block px-4 py-3 hover:bg-slate-50 text-sm">
            <span className="font-bold">{a.customerOrOrder}</span> <span className="text-slate-500">{a.bikeBrandModel} {a.size}</span></Link></li>
        ))}
      </Section>
      <Section title="Inventario" count={r.inventory.length}>
        {r.inventory.map((i) => (
          <li key={i.id}><Link to="/inventario" className="flex gap-3 px-4 py-3 hover:bg-slate-50 text-sm">
            <span className="font-mono text-xs text-slate-500">{i.code}</span><span className="font-semibold truncate">{i.description}</span>
            <span className={`ml-auto text-xs font-bold ${i.quantity > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>{i.quantity} pz</span></Link></li>
        ))}
      </Section>
      {total === 0 && <p className="text-center text-sm text-slate-500 py-16">Nessun risultato.</p>}
    </div>
  );
};

export default SearchPage;
