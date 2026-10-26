import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/** Nomi delle viste usati dai componenti originali → indirizzi delle pagine. */
export const VIEW_PATHS: Record<string, string> = {
  DASHBOARD: '/',
  INCOMING_FORM: '/entrate/nuova',
  OUTGOING_FORM: '/uscite/nuova',
  INCOMING_HISTORY: '/entrate',
  OUTGOING_HISTORY: '/uscite',
  GLOBAL_HISTORY: '/storico',
  INVENTORY: '/inventario',
  ASSEMBLY_LIST: '/montaggi',
  QUOTES: '/preventivi',
  CUSTOMERS: '/clienti',
  SEARCH_RESULTS: '/cerca',
  USERS: '/utenti',
  PROFILE: '/profilo',
};

export interface NavOptions {
  itemId?: string;
  filterStatus?: string;
  quickAction?: 'camera' | 'upload' | null;
  prefilledData?: { party?: string; notes?: string };
}

/** navigate(vista, opzioni) compatibile con i componenti esistenti. */
export const useViewNavigate = () => {
  const navigate = useNavigate();
  return useCallback((view: string, options?: NavOptions) => {
    const path = VIEW_PATHS[view] || '/';
    const params = new URLSearchParams();
    if (options?.itemId) params.set('item', options.itemId);
    if (options?.filterStatus && options.filterStatus !== 'ALL') params.set('stato', options.filterStatus);
    if (options?.quickAction) params.set('azione', options.quickAction);
    const qs = params.toString();
    navigate(qs ? `${path}?${qs}` : path, { state: options?.prefilledData ? { prefilled: options.prefilledData } : undefined });
  }, [navigate]);
};
