
import React, { useMemo, useState, useEffect, useRef } from 'react';
import { FEATURES } from '../lib/features';
import { useShare } from '../contexts/ShareContext';
import { 
  PlusIcon, ArrowRightIcon, ExclamationTriangleIcon, PencilIcon,
  ClockIcon, CubeIcon, ClipboardCheckIcon, ArchiveIcon, BoxIcon,
  DownloadIcon, UploadIcon, HistoryIcon, WrenchIcon, CheckCircleIcon,
  DocumentTextIcon, TrashIcon, ChevronDownIcon, SparklesIcon, PrinterIcon, ShareIcon
} from './Icons';
import { HistoryLog, GoodsType, GoodsItem, GoodsStatus, InventoryItem } from '../lib/types';
import { getActionVisuals, getCleanActionVerb, humanizeDetails } from '../utils/actions';
import { motion } from 'motion/react';
import { useToast } from '../contexts/ToastContext';
import { SwipeableItem } from './SwipeableItem';
import { aiSummary as fetchAiSummary } from '../utils/gemini';

// --- COLORI UTENTI ---

const USER_COLORS = [
  { 
    badge: 'bg-emerald-100 text-emerald-700 border-emerald-200', 
    row: 'bg-emerald-50/70 border-l-emerald-500',
    toggle: 'bg-emerald-600 border-emerald-700'
  },
  { 
    badge: 'bg-blue-100 text-blue-700 border-blue-200', 
    row: 'bg-blue-50/70 border-l-blue-500',
    toggle: 'bg-blue-600 border-blue-700'
  },
  { 
    badge: 'bg-purple-100 text-purple-700 border-purple-200', 
    row: 'bg-purple-50/70 border-l-purple-500',
    toggle: 'bg-purple-600 border-purple-700'
  },
  { 
    badge: 'bg-pink-100 text-pink-700 border-pink-200', 
    row: 'bg-pink-50/70 border-l-pink-500',
    toggle: 'bg-pink-600 border-pink-700'
  },
  { 
    badge: 'bg-amber-100 text-amber-700 border-amber-200', 
    row: 'bg-amber-50/70 border-l-amber-500',
    toggle: 'bg-amber-600 border-amber-700'
  },
  { 
    badge: 'bg-indigo-100 text-indigo-700 border-indigo-200', 
    row: 'bg-indigo-50/70 border-l-indigo-500',
    toggle: 'bg-indigo-600 border-indigo-700'
  },
  { 
    badge: 'bg-rose-100 text-rose-700 border-rose-200', 
    row: 'bg-rose-50/70 border-l-rose-500',
    toggle: 'bg-rose-600 border-rose-700'
  },
  { 
    badge: 'bg-cyan-100 text-cyan-700 border-cyan-200', 
    row: 'bg-cyan-50/70 border-l-cyan-500',
    toggle: 'bg-cyan-600 border-cyan-700'
  },
  { 
    badge: 'bg-orange-100 text-orange-700 border-orange-200', 
    row: 'bg-orange-50/70 border-l-orange-500',
    toggle: 'bg-orange-600 border-orange-700'
  },
  { 
    badge: 'bg-violet-100 text-violet-700 border-violet-200', 
    row: 'bg-violet-50/70 border-l-violet-500',
    toggle: 'bg-violet-600 border-violet-700'
  },
];

const getUserColorClasses = (userId?: string) => {
  if (!userId) return USER_COLORS[0];
  
  // aleterra7@gmail.com mantiene sempre il verde (Emerald)
  if (userId === 'aleterra7@gmail.com') return USER_COLORS[0];
  
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = userId.charCodeAt(i) + ((hash << 5) - hash);
  }
  
  // Per gli altri utenti, usiamo i colori rimanenti (dal 1 in poi) per evitare confusione con l'utente principale
  const index = (Math.abs(hash) % (USER_COLORS.length - 1)) + 1;
  return USER_COLORS[index];
};

// --- COMPONENTI DI SUPPORTO ---

const MicroStatCard = React.memo(({ 
  title, 
  value, 
  icon, 
  onClick 
}: { 
  title: string, 
  value: number, 
  icon: React.ReactNode, 
  onClick: () => void 
}) => {
  return (
    <button 
      onClick={onClick} 
      className="flex items-center justify-between p-1.5 px-3 bg-white border border-slate-200 rounded-xl shadow-sm hover:bg-slate-50 hover:border-slate-300 transition-all group w-full text-left"
    >
      <div className="flex flex-col">
        <span className="text-[8px] font-black text-slate-400 uppercase tracking-tighter leading-none mb-0.5">{title}</span>
        <span className="text-base font-black text-slate-900 leading-none">{value}</span>
      </div>
      <div className="text-slate-300 group-hover:text-slate-500 transition-colors">
        {React.isValidElement(icon) && React.cloneElement(icon as React.ReactElement<any>, { className: `w-4 h-4` })}
      </div>
    </button>
  );
});

const NavActionCard = React.memo(({ 
  title, 
  icon, 
  onPrimaryClick, 
  onTitleClick,
  primaryLabel, 
  variant = 'incoming',
  fullWidth = false
}: { 
  title: string, 
  icon: React.ReactNode, 
  onPrimaryClick: () => void,
  onTitleClick?: () => void,
  primaryLabel: string,
  variant?: 'incoming' | 'outgoing' | 'inventory' | 'assembly',
  fullWidth?: boolean
}) => {
  // Un solo colore per le azioni (petrolio); i colori forti restano solo per gli stati
  const base = {
    card: 'bg-white border-slate-200',
    title: 'text-slate-900',
    iconContainer: 'bg-[#e6f0f2] border-[#cfe0e4] text-[#073b4c]',
    button: 'bg-[#073b4c] hover:bg-[#052d3a]',
  };
  const styles = { incoming: base, outgoing: base, inventory: base, assembly: base };

  const currentStyle = styles[variant];
  
  return (
    <div className={`${currentStyle.card} ${fullWidth ? 'py-2.5 px-4' : 'p-3'} rounded-xl border shadow-sm hover:shadow-md transition-all duration-200 flex ${fullWidth ? 'flex-row items-center justify-between gap-4' : 'flex-col h-full'}`}>
      
      <button 
        onClick={onTitleClick}
        disabled={!onTitleClick}
        className={`flex items-center gap-3 text-left group/header ${fullWidth ? 'mb-0 min-w-0' : 'mb-3 w-full'} ${onTitleClick ? 'cursor-pointer' : 'cursor-default'}`}
        title={onTitleClick ? "Clicca per visualizzare lo storico" : ""}
      >
        <div className={`${currentStyle.iconContainer} ${fullWidth ? 'p-1.5' : 'p-2'} rounded-lg border shadow-sm flex items-center justify-center transition-transform duration-300 group-hover/header:scale-105 shrink-0`}>
          {React.isValidElement(icon) && React.cloneElement(icon as React.ReactElement<any>, { className: `${fullWidth ? 'w-4.5 h-4.5' : 'w-5 h-5'}` })}
        </div>
        <div className="flex flex-col min-w-0">
            <h3 className={`text-sm font-black ${currentStyle.title} tracking-tight leading-tight flex items-center gap-2 whitespace-nowrap`}>
                {title}
                {onTitleClick && <ArrowRightIcon className="w-3 h-3 opacity-0 -translate-x-2 group-hover/header:opacity-50 group-hover/header:translate-x-0 transition-all duration-300 shrink-0" />}
            </h3>
            {onTitleClick && <span className="text-[9px] font-medium opacity-0 h-0 group-hover/header:h-auto group-hover/header:opacity-60 transition-all duration-300 overflow-hidden text-current">Vedi storico</span>}
        </div>
      </button>
      
      <div className={`flex gap-2.5 ${fullWidth ? 'flex-row items-center shrink-0' : 'mt-auto flex-col'}`}>
        <button 
          onClick={onPrimaryClick} 
          className={`${fullWidth ? 'py-2 px-5 text-[11px] min-w-[125px] sm:w-40' : 'py-2.5 px-6 text-xs w-full'} font-black text-white rounded-lg shadow-sm active:scale-[0.97] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${currentStyle.button}`}
        >
          {primaryLabel.includes('Registra') && <PlusIcon className="w-3 h-3" />}
          {primaryLabel.toUpperCase()}
          {!primaryLabel.includes('Registra') && <ArrowRightIcon className="w-3 h-3" />}
        </button>
      </div>
    </div>
  );
});

const PreparationToggle = React.memo(({ itemId, isBeingPrepared, preparedBy, onToggle, className = "" }: { itemId: string, isBeingPrepared: boolean, preparedBy?: string, onToggle: (id: string, state: boolean) => void, className?: string }) => {
  const userColors = getUserColorClasses(preparedBy);
  
  return (
    <button 
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle(itemId, !isBeingPrepared);
      }}
      className={`p-2 rounded-xl border transition-all active:scale-90 cursor-pointer z-30 ${isBeingPrepared ? `${userColors.toggle} text-white shadow-md` : 'bg-emerald-50/10 text-emerald-600 border-emerald-500/20 hover:bg-emerald-500/20'} ${className}`}
      title={isBeingPrepared ? "Interrompi preparazione" : "Inizia preparazione"}
    >
      {isBeingPrepared ? (
        <CheckCircleIcon className="w-4 h-4" />
      ) : (
        <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347c-.75.412-1.667-.13-1.667-.986V5.653z" />
        </svg>
      )}
    </button>
  );
});

const ensureDate = (dateVal: any): Date => {
  if (!dateVal) return new Date();
  if (dateVal instanceof Date) return dateVal;
  if (typeof dateVal.toDate === 'function') return dateVal.toDate();
  if (typeof dateVal === 'object' && dateVal.seconds) return new Date(dateVal.seconds * 1000);
  const parsed = new Date(dateVal);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
};

const parseOptionalDate = (dateVal: any): Date | null => {
  if (!dateVal) return null;
  if (dateVal instanceof Date) return isNaN(dateVal.getTime()) ? null : dateVal;
  if (typeof dateVal.toDate === 'function') {
    const d = dateVal.toDate();
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof dateVal === 'object' && typeof dateVal.seconds === 'number') {
    const d = new Date(dateVal.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(dateVal);
  return isNaN(parsed.getTime()) ? null : parsed;
};

const getCompletionDate = (item: GoodsItem): Date | null => {
  if (Array.isArray(item.statusHistory) && item.statusHistory.length > 0) {
    const matching = item.statusHistory.filter(h => h.status === item.status);
    if (matching.length > 0) {
      const latest = matching[matching.length - 1];
      const parsedHistory = parseOptionalDate(latest.updatedAt);
      if (parsedHistory) return parsedHistory;
    }
  }
  return parseOptionalDate(item.updatedAt || item.createdAt);
};

interface DashboardProps {
  onNavigate: (view: 'INCOMING_FORM' | 'OUTGOING_FORM' | 'INCOMING_HISTORY' | 'OUTGOING_HISTORY' | 'GLOBAL_HISTORY' | 'INVENTORY' | 'ASSEMBLY_LIST' | 'SEARCH_RESULTS' | 'QUOTES', options?: { itemId?: string, filterStatus?: any }) => void;
  logs: HistoryLog[];
  goodsItems: GoodsItem[];
  inventoryItems: InventoryItem[];
  onEditItem: (item: GoodsItem, list?: GoodsItem[]) => void;
  onTogglePreparation: (itemId: string, isBeingPrepared: boolean) => void;
  onUpdateCustomsStatus?: (itemId: string, isCustomsRequired: boolean, customsDocStatus?: 'PENDING' | 'READY') => Promise<void>;
  onDeleteItem?: (itemId: string) => Promise<void> | void;
  isMasterAdmin?: boolean;
}

const MONTH_LABELS = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];

const Dashboard: React.FC<DashboardProps> = ({ onNavigate, logs, goodsItems, inventoryItems, onEditItem, onTogglePreparation, onUpdateCustomsStatus, onDeleteItem, isMasterAdmin = false }) => {
  const shareItem = useShare();
  const { showToast } = useToast();
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [isMonthlyBreakdownOpen, setIsMonthlyBreakdownOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [aiSummary, setAiSummary] = useState<string>(() => {
    try {
      const cached = sessionStorage.getItem('drigani_ai_summary_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (typeof parsed?.summary === 'string') return parsed.summary;
      }
    } catch {
      // Ignore sessionStorage errors
    }
    return '';
  });
  const [signatureUrl, setSignatureUrl] = useState<string | null>(() => {
    return localStorage.getItem('firma_drigani_base64') || '/firma.svg';
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast("Il file deve essere un'immagine (JPEG o PNG).", "error");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result as string;
      localStorage.setItem('firma_drigani_base64', base64);
      setSignatureUrl(base64);
      showToast("Firma salvata con successo per la stampa!", "success");
    };
    reader.onerror = () => {
      showToast("Errore durante la lettura del file.", "error");
    };
    reader.readAsDataURL(file);
  };

  const handlePrintSignature = () => {
    const storedFirma = localStorage.getItem('firma_drigani_base64');
    const targetUrl = storedFirma || '/firma.svg';
    
    const iframe = document.createElement('iframe');
    iframe.style.position = 'absolute';
    iframe.style.width = '0px';
    iframe.style.height = '0px';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (doc) {
      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Stampa Firma</title>
            <style>
              body { 
                margin: 0; 
                display: flex; 
                justify-content: center; 
                align-items: center; 
                height: 100vh; 
              }
              img { 
                max-width: 100%; 
                max-height: 100%; 
                object-fit: contain; 
              }
              @page { 
                size: auto; 
                margin: 0; 
              }
            </style>
          </head>
          <body>
            <img src="${targetUrl}" id="print-sig-img" />
            <script>
              const img = document.getElementById('print-sig-img');
              img.onload = function() {
                window.focus();
                window.print();
              };
              img.onerror = function() {
                window.parent.postMessage('signature_print_error', '*');
              };
            </script>
          </body>
        </html>
      `);
      doc.close();

      const handleMessage = (event: MessageEvent) => {
        if (event.data === 'signature_print_error') {
          showToast("Firma non trovata. Clicca sulla matita per caricare la tua firma (JPEG o PNG)!", "info");
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
          window.removeEventListener('message', handleMessage);
        }
      };
      
      window.addEventListener('message', handleMessage);

      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
        window.removeEventListener('message', handleMessage);
      }, 7000);
    }
  };

  // Timer per aggiornare il badge "NEW" ogni minuto
  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 60000); // 1 minuto
    return () => clearInterval(interval);
  }, []);

  const pendingLoadCount = useMemo(() => goodsItems.filter(i => i.type === GoodsType.INCOMING && i.status === GoodsStatus.PENDING_LOAD).length, [goodsItems]);
  const inPreparationCount = useMemo(() => goodsItems.filter(i => i.type === GoodsType.OUTGOING && i.status === GoodsStatus.IN_PREPARATION).length, [goodsItems]);
  const assembliesCount = useMemo(() => logs.filter(l => l.itemType === 'ASSEMBLY' && l.action === 'CREATED').length, [logs]);

  // Genera un riepilogo intelligente con AI tramite server-side endpoint (con cache di sessione)
  useEffect(() => {
    let isCancelled = false;
    const summaryKey = `${pendingLoadCount}-${inPreparationCount}-${assembliesCount}`;

    try {
      const cached = sessionStorage.getItem('drigani_ai_summary_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.key === summaryKey && typeof parsed?.summary === 'string') {
          setAiSummary(parsed.summary);
          return;
        }
      }
    } catch {
      // Ignore sessionStorage errors
    }

    const persistSummary = (summary: string) => {
      setAiSummary(summary);
      try {
        sessionStorage.setItem('drigani_ai_summary_cache', JSON.stringify({ key: summaryKey, summary }));
      } catch {
        // Ignore sessionStorage errors
      }
    };

    const generateSummary = async () => {
      try {
        const summary = await fetchAiSummary({ pendingLoadCount, inPreparationCount, assembliesCount });
        if (!isCancelled && summary) {
          persistSummary(summary);
          return;
        }
        throw new Error('Fallback response');
      } catch (e) {
        if (!isCancelled) {
          let fallback = "Monitoraggio Cicli Drigani: sistema logistico operativo e merci pronte.";
          if (pendingLoadCount > 0 && inPreparationCount > 0) {
            fallback = `Ci sono ${pendingLoadCount} merci in attesa di scarico e ${inPreparationCount} in preparazione.`;
          } else if (pendingLoadCount > 0) {
            fallback = `${pendingLoadCount} merci in arrivo da scaricare. Area logistica attiva.`;
          } else if (inPreparationCount > 0) {
            fallback = `${inPreparationCount} spedizioni in fase di preparazione. Flusso regolare.`;
          }
          persistSummary(fallback);
          console.warn("AI Summary using local summary fallback:", e);
        }
      }
    };

    const timer = setTimeout(generateSummary, 1200);
    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [pendingLoadCount, inPreparationCount, assembliesCount]);

  // Spedizioni da completare con data di evasione prevista impostata
  const incompleteOutgoingItems = useMemo(() => {
    return goodsItems
      .filter(item => {
        return item.type === GoodsType.OUTGOING &&
               item.status === GoodsStatus.IN_PREPARATION &&
               item.isComplete === false &&
               Boolean(item.deliveryDeadline);
      })
      .sort((a, b) => {
        return new Date(a.deliveryDeadline!).getTime() - new Date(b.deliveryDeadline!).getTime();
      });
  }, [goodsItems]);

  // Registrazioni senza data di scadenza (materialmente incomplete / in sospeso)
  const pendingWithoutDeadlineItems = useMemo(() => {
    return goodsItems
      .filter(item => {
        return item.type === GoodsType.OUTGOING &&
               item.status === GoodsStatus.IN_PREPARATION &&
               item.isComplete === false &&
               !item.deliveryDeadline;
      })
      .sort((a, b) => ensureDate(b.createdAt).getTime() - ensureDate(a.createdAt).getTime());
  }, [goodsItems]);

  // Pratiche doganali in attesa di documenti
  const activeCustomsItems = useMemo(() => {
    return goodsItems
      .filter(item => 
        item.type === GoodsType.OUTGOING && 
        item.isCustomsRequired === true &&
        item.customsDocStatus !== "READY" &&
        item.status !== GoodsStatus.WAREHOUSED // Exclude past archieved history
      )
      .sort((a, b) => ensureDate(b.createdAt).getTime() - ensureDate(a.createdAt).getTime());
  }, [goodsItems]);

  // Sezione unificata Pratiche in Sospeso (dogana + registrazioni senza data)
  const pendingCasesItems = useMemo(() => {
    const map = new Map<string, GoodsItem>();
    activeCustomsItems.forEach(item => map.set(item.id, item));
    pendingWithoutDeadlineItems.forEach(item => map.set(item.id, item));
    return Array.from(map.values()).sort(
      (a, b) => ensureDate(b.createdAt).getTime() - ensureDate(a.createdAt).getTime()
    );
  }, [activeCustomsItems, pendingWithoutDeadlineItems]);

  const stats = useMemo(() => {
    return {
      pendingLoad: goodsItems.filter(i => i.type === GoodsType.INCOMING && i.status === GoodsStatus.PENDING_LOAD).length,
      inPreparation: goodsItems.filter(i => i.type === GoodsType.OUTGOING && i.status === GoodsStatus.IN_PREPARATION).length,
      pendingPickup: goodsItems.filter(i => i.type === GoodsType.OUTGOING && i.status === GoodsStatus.PENDING_PICKUP).length,
      warehoused: goodsItems.filter(i => i.type === GoodsType.INCOMING && i.status === GoodsStatus.WAREHOUSED).length,
    };
  }, [goodsItems]);

  // Statistiche annuali riservate esclusivamente all'amministratore (aleterra7@gmail.com)
  const availableYears = useMemo(() => {
    if (!isMasterAdmin) return [];
    const years = new Set<number>([new Date().getFullYear()]);
    goodsItems.forEach(item => {
      const created = parseOptionalDate(item.createdAt);
      if (created) years.add(created.getFullYear());
      if (item.status === GoodsStatus.PICKED_UP || item.status === GoodsStatus.WAREHOUSED) {
        const completed = getCompletionDate(item);
        if (completed) years.add(completed.getFullYear());
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [goodsItems, isMasterAdmin]);

  const adminYearlyStats = useMemo(() => {
    if (!isMasterAdmin) {
      return {
        totalCompleted: 0,
        outgoingCompleted: 0,
        incomingCompleted: 0,
        totalCreated: 0,
        monthlyCompleted: Array(12).fill(0) as number[],
        maxMonthly: 0,
      };
    }

    let outgoingCompleted = 0;
    let incomingCompleted = 0;
    let totalCreated = 0;
    const monthlyCompleted = Array(12).fill(0) as number[];

    goodsItems.forEach(item => {
      const created = parseOptionalDate(item.createdAt);
      if (created && created.getFullYear() === selectedYear) {
        totalCreated += 1;
      }

      const isOutgoingDone = item.type === GoodsType.OUTGOING && item.status === GoodsStatus.PICKED_UP;
      const isIncomingDone = item.type === GoodsType.INCOMING && item.status === GoodsStatus.WAREHOUSED;
      if (isOutgoingDone || isIncomingDone) {
        const completed = getCompletionDate(item);
        if (completed && completed.getFullYear() === selectedYear) {
          if (isOutgoingDone) outgoingCompleted += 1;
          if (isIncomingDone) incomingCompleted += 1;
          monthlyCompleted[completed.getMonth()] += 1;
        }
      }
    });

    const maxMonthly = Math.max(0, ...monthlyCompleted);
    return {
      totalCompleted: outgoingCompleted + incomingCompleted,
      outgoingCompleted,
      incomingCompleted,
      totalCreated,
      monthlyCompleted,
      maxMonthly,
    };
  }, [goodsItems, isMasterAdmin, selectedYear]);

  const getDeadlineLabel = (deadlineStr?: string) => {
    if (!deadlineStr) return null;
    const deadline = new Date(deadlineStr);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const deadlineNormalized = new Date(deadline);
    deadlineNormalized.setHours(0, 0, 0, 0);

    const diff = deadlineNormalized.getTime() - now.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));

    let colorClass = "text-amber-600";
    if (days < 0) colorClass = "text-red-600 font-black animate-pulse";
    else if (days === 0) colorClass = "text-red-600 font-bold";
    else if (days === 1) colorClass = "text-orange-600 font-bold";

    return (
      <span className={`text-[10px] uppercase tracking-tight ${colorClass}`}>
        Scade: {deadline.toLocaleDateString('it-IT')}
      </span>
    );
  };

  const handleRecentActivityClick = (log: HistoryLog) => {
    if (log.action.includes('DELETED')) return; // Non navigare se l'item non esiste più

    if (log.itemType === 'CUSTOMER') {
      onNavigate('CUSTOMERS' as any);
    } else if (log.itemType === 'QUOTE') {
      onNavigate('QUOTES');
    } else if (log.itemType === 'ASSEMBLY') {
      onNavigate('ASSEMBLY_LIST', { itemId: log.itemId });
    } else if (log.itemType === 'INVENTORY') {
      onNavigate('INVENTORY', { itemId: log.itemId });
    } else {
      onNavigate(log.itemType === GoodsType.INCOMING ? 'INCOMING_HISTORY' : 'OUTGOING_HISTORY', { 
        itemId: log.itemId,
        filterStatus: 'ALL'
      });
    }
  };

  return (
    <div className="space-y-4 animate-fade-in pb-12">
      
      {/* AI Smart Summary */}
      {aiSummary && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white text-slate-700 py-2 px-3 rounded-xl shadow-sm flex items-center gap-2 border border-slate-200"
        >
          <SparklesIcon className="w-3.5 h-3.5 text-[#073b4c] shrink-0" />
          <p className="text-[11px] font-medium leading-tight">
            <span className="font-extrabold text-[#073b4c]">Gemini:</span> "{aiSummary.trim()}"
          </p>
        </motion.div>
      )}

      {/* 1. PULSANTE REGISTRAZIONE PRINCIPALE (USCITA MERCE) */}
      <section className="w-full">
            <NavActionCard 
              title="Uscita Merce"
              icon={<UploadIcon />}
              onPrimaryClick={() => onNavigate('OUTGOING_FORM')}
              onTitleClick={() => onNavigate('OUTGOING_HISTORY')}
              primaryLabel="Registra"
              variant="outgoing"
              fullWidth={true}
            />
      </section>

      {/* SEZIONE SPECIALE: PRATICHE IN SOSPESO (DOGANA E REGISTRAZIONI SENZA SCADENZA) */}
      {pendingCasesItems.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm animate-fade-in font-sans">
          <div className="px-3 py-1.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <span className="text-xs">📋</span>
              <h2 className="text-[10px] font-black text-slate-700 uppercase tracking-wider">
                Pratiche in Sospeso ({pendingCasesItems.length})
              </h2>
            </span>
            <div className="flex items-center gap-1.5 text-[9px] text-slate-400 font-semibold">
              {pendingWithoutDeadlineItems.length > 0 && (
                <span>{pendingWithoutDeadlineItems.length} senza scadenza</span>
              )}
              {pendingWithoutDeadlineItems.length > 0 && activeCustomsItems.length > 0 && (
                <span>·</span>
              )}
              {activeCustomsItems.length > 0 && (
                <span>{activeCustomsItems.length} dogana</span>
              )}
            </div>
          </div>
          <ul className="divide-y divide-slate-100 bg-white">
            {pendingCasesItems.map((item) => {
              const isCustomsPending = item.isCustomsRequired === true && item.customsDocStatus !== "READY" && item.status !== GoodsStatus.WAREHOUSED;
              const isNoDeadline = item.status === GoodsStatus.IN_PREPARATION && item.isComplete === false && !item.deliveryDeadline;

              return (
                <li key={item.id} className="relative">
                  <SwipeableItem 
                    onDelete={onDeleteItem ? () => onDeleteItem(item.id) : undefined}
                    confirmMessage={`Sei sicuro di voler eliminare la registrazione ${item.registrationNumber ? `N° ${item.registrationNumber}` : ''} (${item.party})?`}
                  >
                    <div className="py-2.5 px-3 hover:bg-slate-50/70 transition-colors flex items-center justify-between gap-3 text-left">
                      <div className="min-w-0 flex items-center gap-2 cursor-pointer flex-grow flex-wrap" onClick={() => onEditItem(item, pendingCasesItems)}>
                        {item.registrationNumber !== undefined && (
                          <span className="text-[9px] font-mono font-bold bg-slate-100 text-slate-600 border border-slate-200/80 px-1.5 py-0.5 rounded shrink-0">
                            N° {item.registrationNumber}
                          </span>
                        )}
                        <span className="font-extrabold text-slate-800 text-xs truncate max-w-[140px] sm:max-w-xs">{item.party}</span>
                        {item.registrationNumber === undefined && (
                          <span className="text-[9px] text-slate-400 font-mono shrink-0">
                            #{item.id.slice(-4).toUpperCase()}
                          </span>
                        )}
                        
                        {/* Badge pratiche */}
                        {isNoDeadline && (
                          <span className="text-[8px] bg-amber-50 text-amber-800 border border-amber-200/80 px-1.5 py-0.5 rounded font-black uppercase tracking-tight">
                            SENZA SCADENZA
                          </span>
                        )}
                        {isCustomsPending && (
                          <span className="text-[8px] bg-red-50 text-red-700 border border-red-200/80 px-1.5 py-0.5 rounded font-black uppercase tracking-tight">
                            DOGANA
                          </span>
                        )}
                        {item.isBoxed && (
                          <span className="text-[8px] bg-slate-800 text-white px-1.5 py-0.5 rounded font-black uppercase">
                            INSCATOLATO
                          </span>
                        )}
                        {item.isCourierBooked && (
                          <span className="text-[8px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-black uppercase">
                            PRESA FATTA
                          </span>
                        )}
                        {item.hasPedals && (
                          <span className="text-[8px] bg-emerald-700 text-white px-1.5 py-0.5 rounded font-black uppercase">
                            + PEDALI
                          </span>
                        )}

                        {item.notes && (
                          <span className="text-[10px] text-slate-400 truncate hidden md:inline italic">
                            - "{item.notes}"
                          </span>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-2 shrink-0">
                        {isCustomsPending && onUpdateCustomsStatus && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateCustomsStatus(item.id, true, 'READY');
                            }}
                            className="flex items-center gap-1.5 cursor-pointer border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 px-2 py-1 rounded-lg transition-all select-none text-[10px] font-bold text-slate-600 hover:text-emerald-800"
                            title="Segna documenti pronti"
                          >
                            <div className="w-3.5 h-3.5 rounded border border-slate-300 bg-white flex items-center justify-center">
                              {/* empty square */}
                            </div>
                            <span className="leading-none text-[10px] font-semibold">Doc pronti</span>
                          </button>
                        )}
                        <button
                          onClick={(e) => { e.stopPropagation(); shareItem(item); }}
                          className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200/80 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                          title="Condividi" aria-label="Condividi"
                        >
                          <ShareIcon className="w-3 h-3 text-slate-500" />
                          <span className="hidden sm:inline">Condividi</span>
                        </button>
                        <button
                          onClick={() => onEditItem(item, pendingCasesItems)}
                          className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200/80 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                          title="Apri e gestisci scheda"
                        >
                          <PencilIcon className="w-3 h-3 text-slate-500" />
                          <span className="hidden sm:inline">Gestisci</span>
                        </button>
                      </div>
                    </div>
                  </SwipeableItem>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* 2. ATTIVITÀ DA COMPLETARE */}
      {incompleteOutgoingItems.length > 0 && (
          <section className="bg-amber-50 rounded-xl border border-amber-200 overflow-hidden shadow-md">
              <div className="px-3 py-1.5 border-b border-amber-100 flex items-center justify-between bg-amber-100/50">
                  <div className="flex items-center gap-2">
                    <ExclamationTriangleIcon className="w-3.5 h-3.5 text-amber-600" />
                    <h2 className="text-[9px] font-black text-amber-800 uppercase tracking-widest">Spedizioni da Completare ({incompleteOutgoingItems.length})</h2>
                  </div>
              </div>
              <ul className="divide-y divide-amber-100">
                  {incompleteOutgoingItems.map(item => {
                      const isActive = item.isBeingPrepared || false;
                      const userColors = getUserColorClasses(item.preparedBy);
                      const operatorName = item.preparedByName || (item.preparedBy ? item.preparedBy.split('@')[0] : 'Qualcuno');
                      const authorName = item.createdByName || (item.createdBy ? item.createdBy.split('@')[0] : 'Admin');

                      return (
                        <li key={item.id} className="relative">
                          <SwipeableItem 
                            onDelete={onDeleteItem ? () => onDeleteItem(item.id) : undefined}
                            confirmMessage={`Sei sicuro di voler eliminare la registrazione ${item.registrationNumber ? `N° ${item.registrationNumber}` : ''} (${item.party})?`}
                          >
                            <div 
                              className={`w-full px-3 py-3 hover:bg-amber-200/20 transition-all flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-left relative ${isActive ? `${userColors.row} border-l-4` : ''}`}
                            >
                                <PreparationToggle 
                                  itemId={item.id} 
                                  isBeingPrepared={isActive}
                                  preparedBy={item.preparedBy}
                                  onToggle={onTogglePreparation}
                                  className="sm:hidden absolute top-2.5 right-2.5"
                                />

                                <div className="min-w-0 flex flex-col flex-grow cursor-pointer pr-14 sm:pr-0" onClick={() => onEditItem(item, incompleteOutgoingItems)}>
                                    <div className="flex flex-wrap items-center gap-2">
                                      {item.registrationNumber !== undefined && (
                                        <span className="text-[9px] font-mono font-bold bg-slate-100 text-slate-600 border border-slate-200/80 px-1.5 py-0.5 rounded shrink-0">
                                          N° {item.registrationNumber}
                                        </span>
                                      )}
                                      <h3 className="font-bold text-slate-800 text-sm truncate max-w-[140px] xs:max-w-[180px] sm:max-w-xs md:max-w-none">{item.party}</h3>
                                      {(() => {
                                          const createdDate = ensureDate(item.createdAt);
                                          const diffMinutes = (now - createdDate.getTime()) / (1000 * 60);
                                          if (diffMinutes >= 0 && diffMinutes <= 10) {
                                              return (
                                                  <span className="flex items-center gap-0.5 text-[8px] bg-blue-600 text-white px-1.5 py-0.5 rounded-full font-black animate-pulse shadow-sm">
                                                      <SparklesIcon className="w-2 h-2" />
                                                      NEW
                                                  </span>
                                              );
                                          }
                                          return null;
                                      })()}
                                      <span className="text-[8px] bg-white border border-amber-200 text-amber-700 px-1 py-0.5 rounded uppercase font-black tracking-tighter">
                                          INCOMPLETO
                                      </span>
                                      {item.isBoxed && (
                                        <span className="text-[8px] bg-slate-800 text-white px-1.5 py-0.5 rounded font-black uppercase border border-slate-900 shadow-sm">
                                            INSCATOLATO
                                        </span>
                                      )}
                                      {item.isCourierBooked && (
                                        <span className="text-[8px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-black uppercase border border-blue-700 shadow-sm">
                                            PRESA FATTA
                                        </span>
                                      )}
                                      {item.hasPedals && (
                                        <span className="text-[8px] bg-emerald-700 text-white px-1.5 py-0.5 rounded font-black uppercase border border-emerald-800 shadow-sm">
                                            + PEDALI
                                        </span>
                                      )}
                                      {item.isCustomsRequired && (
                                        item.customsDocStatus === 'READY' ? (
                                          <span className="text-[8px] bg-emerald-600 border border-emerald-700 text-white px-1.5 py-0.5 rounded font-black uppercase tracking-tight flex items-center gap-1 shadow-sm">
                                            DOC PRONTI
                                          </span>
                                        ) : (
                                          <span className="text-[8px] bg-red-600 border border-red-700 text-white px-1.5 py-0.5 rounded font-black uppercase tracking-tight flex items-center gap-1 shadow-sm animate-pulse">
                                            DOC DA FARE
                                          </span>
                                        )
                                      )}
                                      {isActive && (
                                        <span className={`text-[8px] ${userColors.badge} px-1.5 py-0.5 rounded font-black uppercase animate-pulse flex items-center gap-1 border shadow-sm`}>
                                            {operatorName} prepara...
                                        </span>
                                      )}
                                    </div>
                                    
                                    {item.notes && (
                                        <div className="flex items-start gap-1.5 mt-1 opacity-80 group-hover:opacity-100 transition-opacity">
                                            <DocumentTextIcon className="w-3 h-3 text-slate-400 flex-shrink-0 mt-0.5" />
                                            <p className="text-[11px] text-slate-500 line-clamp-2 leading-snug italic font-medium">
                                                {item.notes}
                                            </p>
                                        </div>
                                    )}

                                    <div className="mt-1 flex items-center gap-2 flex-wrap">
                                        {getDeadlineLabel(item.deliveryDeadline)}
                                        <span className="text-[9px] text-slate-400 font-medium italic lowercase tracking-tight">
                                            inserito da {authorName}
                                        </span>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 w-full sm:w-auto self-end sm:self-center mt-2 sm:mt-0">
                                    <PreparationToggle 
                                      itemId={item.id} 
                                      isBeingPrepared={isActive}
                                      preparedBy={item.preparedBy}
                                      onToggle={onTogglePreparation}
                                      className="hidden sm:block"
                                    />

                                    <button
                                        onClick={(e) => { e.stopPropagation(); shareItem(item); }}
                                        className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 shadow-sm"
                                        title="Condividi" aria-label="Condividi"
                                    >
                                        <ShareIcon className="w-4 h-4" />
                                    </button>
                                    <button
                                        onClick={() => onEditItem(item, incompleteOutgoingItems)}
                                        className="text-[9px] font-black text-white bg-amber-600 hover:bg-amber-700 px-3 py-2 rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5 whitespace-nowrap w-full sm:w-40"
                                    >
                                        <PencilIcon className="w-2.5 h-2.5" />
                                        COMPLETA
                                    </button>
                                </div>
                            </div>
                          </SwipeableItem>
                        </li>
                      );
                  })}
              </ul>
          </section>
      )}

      {/* 3. TASTO INVENTARIO & STAMPA FIRMA */}
      <div className="flex flex-col sm:flex-row justify-between items-center bg-white/80 backdrop-blur-sm p-3 px-4 rounded-2xl border border-slate-200 shadow-sm gap-3">
        <h2 className="text-[9px] font-black text-slate-400 uppercase tracking-widest text-center sm:text-left w-full sm:w-auto">{FEATURES.inventory ? 'Giacenze & Utilità' : 'Utilità'}</h2>
        <div className="flex flex-row gap-2.5 w-full sm:w-auto shrink-0 justify-center">
            {/* STAMPA FIRMA BUTTON */}
            <div className="relative flex items-center gap-1 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-xl px-3 py-2 transition-all active:scale-95 shadow-sm group select-none w-1/2 sm:w-auto justify-center cursor-pointer">
              <button 
                onClick={handlePrintSignature}
                className="flex items-center gap-1.5 text-[10px] font-black uppercase text-amber-800 tracking-tighter cursor-pointer"
                title="Stampa subito la firma salvata"
              >
                <PrinterIcon className="w-4 h-4 text-amber-700 animate-pulse" />
                <span>Stampa Firma</span>
              </button>
              
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="p-0.5 hover:bg-amber-200 rounded text-amber-600 hover:text-amber-950 transition-colors ml-1 cursor-pointer"
                title="Carica o Cambia Immagine della Firma (JPEG/PNG)"
              >
                <PencilIcon className="w-3.5 h-3.5" />
              </button>
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileChange} 
                accept="image/*" 
                className="hidden" 
              />
            </div>

            {/* INVENTARIO BUTTON */}
            {FEATURES.inventory && <button 
              onClick={() => onNavigate('INVENTORY')}
              className="flex items-center justify-center gap-2 px-4 py-2 bg-slate-900 border border-slate-800 hover:bg-black text-white rounded-xl text-[10px] font-black transition-all shadow-md uppercase tracking-tighter active:scale-95 w-1/2 sm:w-40 cursor-pointer"
            >
              <BoxIcon className="w-3.5 h-3.5" />
              <span>Inventario</span>
            </button>}
        </div>
      </div>

      {/* 4. PREVENTIVI & MONTAGGI */}
      {FEATURES.quotes && <section className="w-full">
            <NavActionCard 
              title="Preventivi"
              icon={<DocumentTextIcon />}
              onPrimaryClick={() => onNavigate('QUOTES')}
              onTitleClick={() => onNavigate('QUOTES')}
              primaryLabel="Apri Preventivi"
              variant="outgoing"
              fullWidth={true}
            />
      </section>}
      <section className="w-full space-y-3">
            <NavActionCard 
              title="Entrata Merce"
              icon={<DownloadIcon />}
              onPrimaryClick={() => onNavigate('INCOMING_FORM')}
              onTitleClick={() => onNavigate('INCOMING_HISTORY')}
              primaryLabel="Registra"
              variant="incoming"
              fullWidth={true}
            />
            {FEATURES.assemblies && <NavActionCard 
              title="Montaggi"
              icon={<WrenchIcon />}
              onPrimaryClick={() => onNavigate('ASSEMBLY_LIST')}
              onTitleClick={() => onNavigate('ASSEMBLY_LIST')}
              primaryLabel="Lista Montaggi"
              variant="assembly"
              fullWidth={true}
            />}
      </section>

      {/* 5. STATISTICHE RAPIDE */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MicroStatCard 
              title="In Attesa" 
              value={stats.pendingLoad} 
              icon={<ClockIcon />} 
              onClick={() => onNavigate('INCOMING_HISTORY', { filterStatus: GoodsStatus.PENDING_LOAD })} 
            />
            <MicroStatCard 
              title="In Prep." 
              value={stats.inPreparation} 
              icon={<CubeIcon />} 
              onClick={() => onNavigate('OUTGOING_HISTORY', { filterStatus: GoodsStatus.IN_PREPARATION })} 
            />
            <MicroStatCard 
              title="Pronti" 
              value={stats.pendingPickup} 
              icon={<ClipboardCheckIcon />} 
              onClick={() => onNavigate('OUTGOING_HISTORY', { filterStatus: GoodsStatus.PENDING_PICKUP })} 
            />
            <MicroStatCard 
              title="Magazzino" 
              value={stats.warehoused} 
              icon={<ArchiveIcon />} 
              onClick={() => onNavigate('INCOMING_HISTORY', { filterStatus: GoodsStatus.WAREHOUSED })} 
            />
      </section>

      {/* 5b. RIEPILOGO EVASE ANNUALE (SOLO ADMIN aleterra7@gmail.com) */}
      {isMasterAdmin && (
        <section className="bg-white rounded-2xl border border-emerald-200/80 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-emerald-600 text-white shrink-0">
                <ClipboardCheckIcon className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[11px] font-black text-emerald-950 uppercase tracking-wider leading-tight">
                  Registrazioni Evase {selectedYear}
                </h2>
                <p className="text-[10px] font-semibold text-emerald-700/90 leading-tight">
                  Visibile solo al tuo account amministratore
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                aria-label="Seleziona anno"
                className="bg-white border border-emerald-200 text-emerald-900 text-xs font-black rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-400 cursor-pointer"
              >
                {availableYears.map(year => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsMonthlyBreakdownOpen(prev => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-emerald-100/60 border border-emerald-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-emerald-800 transition-colors cursor-pointer"
              >
                <span>Mesi</span>
                <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform duration-200 ${isMonthlyBreakdownOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>

          <div className="p-3 sm:p-4 grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-3">
              <p className="text-[9px] font-black text-emerald-700 uppercase tracking-wider">Totale Evase</p>
              <p className="text-2xl font-black text-emerald-900 leading-tight mt-0.5 tabular-nums">{adminYearlyStats.totalCompleted}</p>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
              <p className="text-[9px] font-black text-slate-500 uppercase tracking-wider">Uscite Ritirate</p>
              <p className="text-2xl font-black text-slate-900 leading-tight mt-0.5 tabular-nums">{adminYearlyStats.outgoingCompleted}</p>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
              <p className="text-[9px] font-black text-slate-500 uppercase tracking-wider">Entrate Caricate</p>
              <p className="text-2xl font-black text-slate-900 leading-tight mt-0.5 tabular-nums">{adminYearlyStats.incomingCompleted}</p>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
              <p className="text-[9px] font-black text-slate-500 uppercase tracking-wider">Create nel {selectedYear}</p>
              <p className="text-2xl font-black text-slate-900 leading-tight mt-0.5 tabular-nums">{adminYearlyStats.totalCreated}</p>
            </div>
          </div>

          {isMonthlyBreakdownOpen && (
            <div className="px-4 pb-4 pt-1 border-t border-slate-100">
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 mt-2">
                {MONTH_LABELS.map((label, idx) => {
                  const count = adminYearlyStats.monthlyCompleted[idx];
                  const isZero = count === 0;
                  return (
                    <div
                      key={label}
                      className={`rounded-lg border px-2.5 py-2 flex items-center justify-between text-xs ${
                        isZero
                          ? 'bg-slate-50/60 border-slate-100 text-slate-400'
                          : 'bg-emerald-50/40 border-emerald-200/70 text-emerald-950'
                      }`}
                    >
                      <span className="font-bold uppercase text-[10px] tracking-wider">{label}</span>
                      <span className={`font-black tabular-nums ${isZero ? 'text-slate-400' : 'text-emerald-700'}`}>
                        {count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 6. REGISTRO ATTIVITÀ RECENTI (ACCORDION) */}
      <section className="bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden transition-all duration-300">
          <div 
            onClick={() => setIsLogOpen(!isLogOpen)}
            className="px-5 py-4 flex flex-col sm:flex-row justify-between items-center bg-white gap-3 cursor-pointer hover:bg-slate-50 transition-colors select-none"
          >
              <div className="flex items-center gap-3">
                  <h2 className="text-[11px] font-black text-slate-900 flex items-center gap-2 uppercase tracking-[0.2em]">
                      <HistoryIcon className="w-4 h-4 text-slate-400" /> Registro Cronologico
                  </h2>
                  <ChevronDownIcon className={`w-5 h-5 text-slate-400 transition-transform duration-300 ${isLogOpen ? 'rotate-180' : ''}`} />
              </div>
              <button 
                onClick={(e) => {
                    e.stopPropagation(); // Evita di chiudere/aprire l'accordion
                    onNavigate('GLOBAL_HISTORY');
                }} 
                className="flex items-center justify-center text-[10px] font-black text-slate-500 hover:text-slate-900 transition-colors bg-slate-50 hover:bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm uppercase tracking-tighter w-full sm:w-40"
              >
                Tutto lo storico &rarr;
              </button>
          </div>
          
          {isLogOpen && (
            <div className="animate-slide-in-up border-t border-slate-100">
                {logs.length > 0 ? (
                    <ul className="divide-y divide-slate-50">
                        {logs.slice(0, 10).map(log => {
                            const { icon } = getActionVisuals(log.action);
                            const userName = log.userName || (log.user ? log.user.split('@')[0] : 'Qualcuno');
                            const verb = getCleanActionVerb(log.action, log.itemType as any, userName);
                            const logDate = ensureDate(log.timestamp);
                            const isDeletion = log.action.includes('DELETED');

                            return (
                                <li key={log.id}>
                                <button 
                                    onClick={() => !isDeletion && handleRecentActivityClick(log)}
                                    disabled={isDeletion}
                                    className={`w-full p-4 flex items-start gap-4 text-left transition-all ${isDeletion ? 'bg-red-50/30 cursor-default' : 'hover:bg-slate-50 group active:bg-slate-100'}`}
                                >
                                    <div className={`flex-shrink-0 w-9 h-9 flex items-center justify-center rounded-xl border transition-colors ${
                                    isDeletion ? 'bg-red-100 border-red-200 text-red-500' : 'bg-slate-50 border-slate-100 group-hover:border-slate-300 text-slate-500'
                                    }`}>
                                        {isDeletion ? <TrashIcon className="w-4 h-4" /> : (React.isValidElement(icon) && React.cloneElement(icon as React.ReactElement<any>, { className: "w-4 h-4" }))}
                                    </div>
                                    <div className="min-w-0 flex-grow">
                                        <div className="flex justify-between items-start">
                                        <p className="text-[12px] text-slate-700 leading-snug">
                                            <span className="font-black text-slate-900 uppercase tracking-tighter mr-1">{userName}</span> 
                                            <span className="opacity-80">{verb}</span> 
                                            <span className="font-bold text-slate-900 ml-1">{log.itemParty}</span>.
                                        </p>
                                        </div>
                                        {log.details && (
                                            <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2 italic leading-tight">
                                                {humanizeDetails(log.details)}
                                            </p>
                                        )}
                                        <div className="flex items-center gap-3 mt-1.5">
                                        <p className="text-[10px] font-mono font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 uppercase tracking-tighter">
                                            {logDate.toLocaleDateString('it-IT')} — {logDate.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
                                        </p>
                                        <span className={`text-[9px] font-black px-2 py-0.5 rounded border uppercase tracking-widest ${
                                            log.itemType === 'ASSEMBLY' ? 'bg-cyan-50 text-cyan-700 border-cyan-100' :
                                            log.itemType === 'INVENTORY' ? 'bg-zinc-50 text-zinc-700 border-zinc-100' :
                                            'bg-slate-50 text-slate-600 border-slate-100'
                                        }`}>
                                            {log.itemType}
                                        </span>
                                        </div>
                                    </div>
                                    {!isDeletion && (
                                    <div className="flex-shrink-0 self-center opacity-0 group-hover:opacity-100 transition-opacity">
                                        <ArrowRightIcon className="w-4 h-4 text-slate-300" />
                                    </div>
                                    )}
                                </button>
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <div className="p-12 text-center text-slate-400">
                        <HistoryIcon className="w-10 h-10 mx-auto mb-3 opacity-20" />
                        <p className="text-xs font-bold uppercase tracking-widest">Nessuna attività registrata.</p>
                    </div>
                )}
                <div className="bg-slate-50 px-5 py-3 border-t border-slate-100">
                    <p className="text-[9px] text-slate-400 font-bold uppercase text-center tracking-[0.3em]">Fine Registro Odierno</p>
                </div>
            </div>
          )}
      </section>
    </div>
  );
};

export default Dashboard;
