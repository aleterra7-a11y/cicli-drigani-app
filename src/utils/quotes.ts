import { Quote, QuoteLine, QuoteStatus } from '../lib/types';

/**
 * Dati del negozio stampati sull'intestazione del preventivo.
 * DA COMPILARE con i dati reali (indirizzo, P.IVA, contatti).
 */
export const SHOP_INFO = {
  name: 'Cicli Drigani',
  address: '',   // es. 'Via Roma 1, 00000 Città (XX)'
  vatNumber: '', // es. 'P.IVA 01234567890'
  phone: '',
  email: '',
  website: '',
};

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  [QuoteStatus.DRAFT]: 'Bozza',
  [QuoteStatus.SENT]: 'Inviato',
  [QuoteStatus.ACCEPTED]: 'Accettato',
  [QuoteStatus.REJECTED]: 'Rifiutato',
  [QuoteStatus.CONVERTED]: 'In uscita',
};

export const QUOTE_STATUS_STYLES: Record<QuoteStatus, string> = {
  [QuoteStatus.DRAFT]: 'bg-slate-100 text-slate-600 border-slate-200',
  [QuoteStatus.SENT]: 'bg-blue-50 text-blue-700 border-blue-200',
  [QuoteStatus.ACCEPTED]: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  [QuoteStatus.REJECTED]: 'bg-rose-50 text-rose-700 border-rose-200',
  [QuoteStatus.CONVERTED]: 'bg-[#073b4c] text-white border-[#073b4c]',
};

export const quoteLabel = (q: Pick<Quote, 'year' | 'number'>) =>
  `${q.year}/${String(q.number).padStart(4, '0')}`;

const round2 = (n: number) => Math.round(n * 100) / 100;

export const lineTotal = (l: QuoteLine) =>
  round2((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0) * (1 - (Number(l.discountPct) || 0) / 100));

export interface QuoteTotals {
  linesTotal: number; // somma righe (nella stessa base dei prezzi inseriti)
  shipping: number;
  taxable: number;    // imponibile
  vat: number;        // IVA
  total: number;      // totale da pagare
}

export const computeTotals = (q: Pick<Quote, 'lines' | 'shippingCost' | 'vatRate' | 'pricesIncludeVat'>): QuoteTotals => {
  const linesTotal = round2(q.lines.reduce((s, l) => s + lineTotal(l), 0));
  const shipping = round2(Number(q.shippingCost) || 0);
  const base = linesTotal + shipping;
  const rate = (Number(q.vatRate) || 0) / 100;
  if (q.pricesIncludeVat) {
    const taxable = round2(base / (1 + rate));
    return { linesTotal, shipping, taxable, vat: round2(base - taxable), total: round2(base) };
  }
  const vat = round2(base * rate);
  return { linesTotal, shipping, taxable: round2(base), vat, total: round2(base + vat) };
};

export const formatEuro = (n: number) =>
  new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n || 0);

export const formatDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('it-IT') : '';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** HTML stampabile del preventivo (da salvare in PDF con "Stampa → Salva come PDF"). */
export const buildQuoteHtml = (q: Quote): string => {
  const t = computeTotals(q);
  const label = quoteLabel(q);
  const vatNote = q.pricesIncludeVat ? 'Prezzi IVA inclusa' : 'Prezzi IVA esclusa';
  const shopLines = [SHOP_INFO.address, SHOP_INFO.vatNumber, [SHOP_INFO.phone, SHOP_INFO.email].filter(Boolean).join(' · '), SHOP_INFO.website]
    .filter(Boolean).map(esc).join('<br>');
  const customer = [
    `<strong>${esc(q.customerName)}</strong>`,
    q.customerAddress && esc(q.customerAddress),
    q.customerTaxId && esc(q.customerTaxId),
    [q.customerEmail, q.customerPhone].filter(Boolean).map(esc).join(' · '),
  ].filter(Boolean).join('<br>');

  const rows = q.lines.map(l => `
    <tr>
      <td>${esc(l.code || '')}</td>
      <td>${esc(l.description)}</td>
      <td class="num">${esc(l.quantity)}</td>
      <td class="num">${formatEuro(Number(l.unitPrice) || 0)}</td>
      <td class="num">${l.discountPct ? esc(l.discountPct) + '%' : ''}</td>
      <td class="num">${formatEuro(lineTotal(l))}</td>
    </tr>`).join('');

  return `<!doctype html>
<html lang="it"><head><meta charset="utf-8">
<title>Preventivo ${label} – ${esc(q.customerName)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #0f172a; font-size: 11pt; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; }
  h1 { font-size: 20pt; margin: 0 0 4px; letter-spacing: -0.02em; }
  .muted { color: #64748b; font-size: 9pt; line-height: 1.5; }
  .doc { text-align: right; }
  .doc h2 { margin: 0; font-size: 14pt; text-transform: uppercase; letter-spacing: 0.08em; }
  .box { border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 12px; margin-bottom: 18px; line-height: 1.5; }
  .box .lbl { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.1em; color: #64748b; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; border-bottom: 1px solid #0f172a; padding: 6px 4px; }
  td { padding: 7px 4px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; }
  .totals { margin-left: auto; width: 280px; margin-top: 14px; }
  .totals td { border: none; padding: 4px; }
  .totals .grand td { border-top: 2px solid #0f172a; font-weight: 700; font-size: 13pt; padding-top: 8px; }
  .notes { margin-top: 22px; white-space: pre-wrap; }
  footer { margin-top: 28px; font-size: 8.5pt; color: #64748b; }
</style></head>
<body>
  <header>
    <div><h1>${esc(SHOP_INFO.name)}</h1><div class="muted">${shopLines}</div></div>
    <div class="doc"><h2>Preventivo</h2><div class="muted">N° ${label}<br>Data ${formatDate(q.createdAt)}${q.validUntil ? `<br>Valido fino al ${formatDate(q.validUntil)}` : ''}</div></div>
  </header>
  <div class="box"><div class="lbl">Cliente</div>${customer}</div>
  <table>
    <thead><tr><th>Codice</th><th>Descrizione</th><th class="num">Q.tà</th><th class="num">Prezzo</th><th class="num">Sconto</th><th class="num">Totale</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <table class="totals">
    ${t.shipping ? `<tr><td>Spedizione</td><td class="num">${formatEuro(t.shipping)}</td></tr>` : ''}
    <tr><td>Imponibile</td><td class="num">${formatEuro(t.taxable)}</td></tr>
    <tr><td>IVA ${esc(q.vatRate)}%</td><td class="num">${formatEuro(t.vat)}</td></tr>
    <tr class="grand"><td>Totale</td><td class="num">${formatEuro(t.total)}</td></tr>
  </table>
  ${q.notes ? `<div class="box notes"><div class="lbl">Note</div>${esc(q.notes)}</div>` : ''}
  <footer>${vatNote}. Il presente preventivo non costituisce documento fiscale.</footer>
  <script>window.onload = () => setTimeout(() => window.print(), 300);</script>
</body></html>`;
};

/** Apre il preventivo in una nuova finestra pronta per stampa / salvataggio PDF. */
export const printQuote = (q: Quote): boolean => {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(buildQuoteHtml(q));
  w.document.close();
  return true;
};

/** Link mailto con il riepilogo del preventivo (il PDF va allegato a mano). */
export const buildQuoteMailto = (q: Quote): string => {
  const t = computeTotals(q);
  const label = quoteLabel(q);
  const lines = q.lines.map(l => `- ${l.quantity} x ${l.description}${l.code ? ` (${l.code})` : ''}: ${formatEuro(lineTotal(l))}`).join('\n');
  const body = [
    `Gentile ${q.customerName},`,
    '',
    `come richiesto, ti inviamo il preventivo n. ${label}:`,
    '',
    lines,
    t.shipping ? `- Spedizione: ${formatEuro(t.shipping)}` : '',
    '',
    `Totale: ${formatEuro(t.total)} (IVA ${q.vatRate}% inclusa)`,
    q.validUntil ? `Offerta valida fino al ${formatDate(q.validUntil)}.` : '',
    '',
    'In allegato trovi il preventivo in PDF. Restiamo a disposizione per qualsiasi chiarimento.',
    '',
    'Cordiali saluti,',
    SHOP_INFO.name,
  ].filter((x, i, arr) => !(x === '' && arr[i - 1] === '')).join('\n');
  const subject = `Preventivo ${label} – ${SHOP_INFO.name}`;
  return `mailto:${encodeURIComponent(q.customerEmail || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
};

/** Righe con giacenza insufficiente rispetto all'inventario attuale. */
export const findStockShortages = (
  lines: QuoteLine[],
  stock: Record<string, number>,
): { line: QuoteLine; available: number }[] => {
  const needed: Record<string, number> = {};
  lines.forEach(l => { if (l.inventoryId) needed[l.inventoryId] = (needed[l.inventoryId] || 0) + (Number(l.quantity) || 0); });
  return lines
    .filter(l => l.inventoryId && needed[l.inventoryId] > (stock[l.inventoryId] ?? 0))
    .filter((l, i, arr) => arr.findIndex(x => x.inventoryId === l.inventoryId) === i)
    .map(l => ({ line: l, available: stock[l.inventoryId!] ?? 0 }));
};
