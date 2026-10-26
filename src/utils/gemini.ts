import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';

/**
 * Funzioni AI: girano come Cloud Function (la chiave Gemini resta sul server)
 * e sono accessibili solo agli operatori loggati.
 */
type AiRequest =
  | { task: 'summary'; pendingLoadCount: number; inPreparationCount: number; assembliesCount: number }
  | { task: 'filterInventory'; query: string; items: { id: string; desc: string; code: string; supplier: string; qty: number }[] }
  | { task: 'estimatePrice'; query: string; productCode?: string }
  | { task: 'analyzeLabel'; base64Data: string; mimeType: string }
  | { task: 'extractDocument'; base64Data: string; mimeType: string };

const callAi = <T,>(payload: AiRequest) =>
  httpsCallable<AiRequest, T>(functions, 'ai', { timeout: 60_000 })(payload).then((r) => r.data);

export interface ScannedProductData {
  code: string;
  description: string;
  supplier: string;
}

const fileToBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => typeof reader.result === 'string'
      ? resolve(reader.result.split(',')[1])
      : reject(new Error('Errore lettura file.'));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

export const aiSummary = async (counts: { pendingLoadCount: number; inPreparationCount: number; assembliesCount: number }) => {
  const r = await callAi<{ summary: string }>({ task: 'summary', ...counts });
  return r.summary;
};

export const aiFilterInventory = async (query: string, items: { id: string; desc: string; code: string; supplier: string; qty: number }[]) => {
  const r = await callAi<{ ids: string[] }>({ task: 'filterInventory', query, items });
  return r.ids || [];
};

export const extractTextFromDocument = async (file: File): Promise<string> => {
  try {
    const r = await callAi<{ text: string }>({ task: 'extractDocument', base64Data: await fileToBase64(file), mimeType: file.type || 'image/jpeg' });
    return (r.text || '').trim();
  } catch (e) {
    console.warn('Estrazione documento non riuscita:', e);
    return "Non è stato possibile estrarre automaticamente il testo. Procedi con l'inserimento manuale.";
  }
};

export const analyzeProductLabel = async (file: File): Promise<ScannedProductData | null> => {
  try {
    const r = await callAi<ScannedProductData>({ task: 'analyzeLabel', base64Data: await fileToBase64(file), mimeType: file.type || 'image/jpeg' });
    return { code: r.code || '', description: r.description || '', supplier: r.supplier || '' };
  } catch (e) {
    console.warn('Analisi etichetta non riuscita:', e);
    return null;
  }
};

export const estimateMarketPrice = async (query: string, productCode?: string): Promise<{ price: number; confidence: string; source?: string } | null> => {
  if (!query?.trim()) return null;
  try {
    const r = await callAi<{ price: number; confidence: string; source?: string }>({ task: 'estimatePrice', query: query.trim(), productCode: productCode?.trim() });
    return r.price ? { price: Number(r.price), confidence: r.confidence || 'medium', source: r.source || 'Stima mercato' } : null;
  } catch (e) {
    console.warn('Stima prezzo non riuscita:', e);
    return null;
  }
};
