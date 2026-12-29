import React, { createContext, useCallback, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api';
import { GoodsStatus, GoodsType, type GoodsItem } from '../lib/types';
import { useToast } from './ToastContext';

const STATUS_TEXT: Record<string, string> = {
  [GoodsStatus.PENDING_LOAD]: 'In attesa',
  [GoodsStatus.WAREHOUSED]: 'Caricato',
  [GoodsStatus.IN_PREPARATION]: 'In preparazione',
  [GoodsStatus.PENDING_PICKUP]: 'Pronto ritiro',
  [GoodsStatus.PICKED_UP]: 'Ritirato',
};

type ShareData = { title: string; text: string };

const ShareContext = createContext<((item: GoodsItem) => Promise<void>) | null>(null);

/** Condivisione di una registrazione: testo + link alla scheda di sola lettura (7 giorni). */
export const ShareProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const [pending, setPending] = useState<ShareData | null>(null);

  const share = useCallback(async (item: GoodsItem) => {
    const incoming = item.type === GoodsType.INCOMING;
    const date = new Date(item.updatedAt || item.createdAt || Date.now());
    let text = `*Attività Magazzino*\n`;
    if (item.registrationNumber !== undefined) text += `N° Registrazione: ${item.registrationNumber}\n`;
    text += `${incoming ? 'Fornitore' : 'Cliente'}: ${item.party}\n`;
    text += `Stato: ${STATUS_TEXT[item.status] || item.status}\n`;
    if (!isNaN(date.getTime())) text += `Data: ${date.toLocaleString('it-IT')}\n`;
    if (incoming && item.quantity) text += `Colli: ${item.quantity}\n`;
    if (!incoming && item.trackingInfo) text += `Tracking: ${item.trackingInfo}\n`;
    if (item.notes) text += `\nNote:\n${item.notes}\n`;

    let link: string;
    try {
      link = (await api<{ url: string }>('/api/share', { itemId: item.id })).url;
    } catch {
      link = `${window.location.origin}/${incoming ? 'entrate' : 'uscite'}?item=${encodeURIComponent(item.id)}`;
    }
    text += `\nScheda (valida 7 giorni): ${link}`;
    const data = { title: `Magazzino: ${item.party}`, text };

    if (navigator.share) {
      try { await navigator.share(data); }
      catch (e) {
        if (e instanceof Error && e.name === 'NotAllowedError') setPending(data); // serve un secondo tocco
        else if (e instanceof Error && e.name !== 'AbortError') showToast('Errore condivisione', 'error');
      }
    } else {
      navigator.clipboard.writeText(text).then(() => showToast('Copiato con il link!', 'success'), () => setPending(data));
    }
  }, [showToast]);

  return (
    <ShareContext.Provider value={share}>
      {children}
      {pending && createPortal(
        <div className="fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center p-4 safe-overlay" onClick={() => setPending(null)}>
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <p className="font-bold text-slate-900">Link pronto</p>
            <p className="text-sm text-slate-500">La scheda di sola lettura è pronta da condividere.</p>
            {navigator.share && (
              <button className="btn-primary w-full py-3" onClick={async () => { const d = pending; setPending(null); try { await navigator.share(d); } catch { /* annullato */ } }}>Condividi</button>
            )}
            <button className="btn-secondary w-full" onClick={() => { navigator.clipboard.writeText(pending.text).then(() => showToast('Copiato con il link!', 'success')); setPending(null); }}>Copia testo e link</button>
          </div>
        </div>, document.body)}
    </ShareContext.Provider>
  );
};

export const useShare = () => {
  const ctx = useContext(ShareContext);
  if (!ctx) throw new Error('useShare fuori da ShareProvider');
  return ctx;
};
