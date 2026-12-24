
import React, { useState, useMemo, lazy, Suspense } from 'react';
import { ActionType, GoodsItem, GoodsType, HistoryLog } from '../lib/types';
import { DownloadIcon, UploadIcon, ArrowLeftIcon, BarcodeIcon, ClockIcon, ChevronDownIcon } from './Icons';
import { getActionVisuals, humanizeDetails, STATUS_LABELS } from '../utils/actions';

const BarcodeScannerModal = lazy(() => import('./BarcodeScannerModal'));

interface SearchResultsProps {
  results: GoodsItem[];
  query: string;
  logs?: HistoryLog[];
  onNavigateToItem: (item: GoodsItem) => void;
  onClearSearch: () => void;
  onSearch?: (query: string) => void;
}

// Helper to safely parse dates from Firestore (Strings or Timestamps)
const getTimestamp = (dateVal: any): number => {
    if (!dateVal) return 0;
    if (dateVal instanceof Date) return isNaN(dateVal.getTime()) ? 0 : dateVal.getTime();
    if (typeof dateVal.toDate === 'function') return dateVal.toDate().getTime();
    if (typeof dateVal === 'object' && dateVal.seconds) return dateVal.seconds * 1000;
    const parsed = new Date(dateVal).getTime();
    return isNaN(parsed) ? 0 : parsed;
};

const ensureDate = (dateVal: any): Date => {
    const ts = getTimestamp(dateVal);
    return ts > 0 ? new Date(ts) : new Date(0);
};

interface TimelineEntry {
    id: string;
    action: ActionType;
    userLabel: string;
    timestamp: any;
    details: string;
}

const SearchResultItem: React.FC<{ item: GoodsItem, logs: HistoryLog[], onNavigate: (item: GoodsItem) => void }> = ({ item, logs, onNavigate }) => {
    const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);

    const itemTypeIcon = item.type === GoodsType.INCOMING
        ? <DownloadIcon className="w-5 h-5 text-sky-500 flex-shrink-0" />
        : <UploadIcon className="w-5 h-5 text-emerald-500 flex-shrink-0" />;
    
    const createdAt = ensureDate(item.createdAt);
    const authorLabel = item.createdByName || (item.createdBy ? item.createdBy.split('@')[0] : 'N/A');

    const timelineEntries = useMemo<TimelineEntry[]>(() => {
        const itemLogs = logs
            .filter(l => l.itemId === item.id)
            .sort((a, b) => getTimestamp(b.timestamp) - getTimestamp(a.timestamp));

        if (itemLogs.length > 0) {
            return itemLogs.map(log => ({
                id: log.id,
                action: log.action,
                userLabel: log.userName || (log.user ? log.user.split('@')[0] : 'Utente'),
                timestamp: log.timestamp,
                details: humanizeDetails(log.details),
            }));
        }

        // Fallback per registrazioni meno recenti non incluse negli ultimi 500 log globali
        const fallbackEntries: TimelineEntry[] = [];
        if (item.statusHistory && item.statusHistory.length > 0) {
            item.statusHistory.forEach((h, idx) => {
                const statusLabel = STATUS_LABELS[h.status] || h.status;
                fallbackEntries.push({
                    id: `status-${idx}`,
                    action: idx === 0 ? ActionType.CREATED : ActionType.STATUS_UPDATED,
                    userLabel: h.updatedByName || (h.updatedBy ? h.updatedBy.split('@')[0] : 'Utente'),
                    timestamp: h.updatedAt,
                    details: idx === 0 ? `registrato (${statusLabel})` : `aggiornato lo stato a ${statusLabel}`,
                });
            });
        } else if (item.createdBy || item.createdByName) {
            fallbackEntries.push({
                id: 'created-fallback',
                action: ActionType.CREATED,
                userLabel: authorLabel,
                timestamp: item.createdAt,
                details: 'registrato nel sistema',
            });
        }

        return fallbackEntries.sort((a, b) => getTimestamp(b.timestamp) - getTimestamp(a.timestamp));
    }, [logs, item, authorLabel]);

    return (
        <div className="w-full bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden hover:border-slate-300 transition-all">
            <button 
                type="button"
                onClick={() => onNavigate(item)}
                className="w-full text-left p-4 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-slate-400 transition-colors cursor-pointer"
            >
                <div className="flex items-start gap-4">
                    {itemTypeIcon}
                    <div className="flex-grow min-w-0">
                        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-1">
                             <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                 {item.registrationNumber !== undefined && (
                                     <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.5 rounded shrink-0">
                                         N° {item.registrationNumber}
                                     </span>
                                 )}
                                 <h3 className="font-bold text-slate-800 truncate">{item.party}</h3>
                             </div>
                             <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-500 shrink-0">
                                <span>{createdAt.getTime() > 0 ? createdAt.toLocaleString('it-IT') : 'Data non disponibile'}</span>
                                <span>•</span>
                                <span className="truncate max-w-[140px] font-medium text-slate-600">{authorLabel}</span>
                             </div>
                        </div>
                        <p className="text-sm text-slate-600 mt-1 truncate">
                            {item.notes || 'Nessuna nota'}
                        </p>
                    </div>
                </div>
            </button>

            {timelineEntries.length > 0 && (
                <div className="border-t border-slate-100">
                    <button
                        type="button"
                        onClick={() => setIsHistoryExpanded(!isHistoryExpanded)}
                        className="w-full px-4 py-2.5 flex items-center justify-between text-slate-500 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                        <div className="flex items-center gap-2">
                            <ClockIcon className="w-4 h-4" />
                            <span className="text-xs font-bold uppercase tracking-wider">Cronologia Modifiche ({timelineEntries.length})</span>
                        </div>
                        <ChevronDownIcon className={`w-5 h-5 transition-transform duration-300 ${isHistoryExpanded ? 'rotate-180' : ''}`} />
                    </button>

                    {isHistoryExpanded && (
                        <div className="px-4 pb-4 pt-1 space-y-3 animate-slide-in-up bg-slate-50/40 border-t border-slate-100">
                            {timelineEntries.map((entry, idx) => {
                                const { icon } = getActionVisuals(entry.action);
                                const entryDate = ensureDate(entry.timestamp);
                                return (
                                    <div key={entry.id} className="flex gap-3 items-start relative">
                                        {idx < timelineEntries.length - 1 && (
                                            <div className="absolute left-[11px] top-6 bottom-[-12px] w-0.5 bg-slate-200/70"></div>
                                        )}
                                        <div className="flex-shrink-0 w-6 h-6 rounded-full bg-white border border-slate-200 flex items-center justify-center z-10 shadow-sm">
                                            <div className="scale-[0.5] text-slate-500">
                                                {icon}
                                            </div>
                                        </div>
                                        <div className="flex-grow min-w-0">
                                            <div className="flex justify-between items-center gap-2">
                                                <p className="text-xs font-bold text-slate-900 truncate">
                                                    {entry.userLabel}
                                                </p>
                                                <p className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                                                    {entryDate.getTime() > 0
                                                        ? entryDate.toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })
                                                        : 'N/D'}
                                                </p>
                                            </div>
                                            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                                {entry.details}
                                            </p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};


const SearchResults: React.FC<SearchResultsProps> = ({ results, query, logs = [], onNavigateToItem, onClearSearch, onSearch }) => {
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const sortedResults = useMemo(() => {
    return [...results].sort((a, b) => getTimestamp(b.createdAt) - getTimestamp(a.createdAt));
  }, [results]);

  return (
    <>
      <div className="max-w-4xl mx-auto">
        <div className="mb-6 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
          <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Risultati della Ricerca</h1>
              <p className="text-slate-600 mt-1">
                  {sortedResults.length} {sortedResults.length === 1 ? 'risultato' : 'risultati'} per <span className="font-semibold">"{query}"</span>
              </p>
          </div>
          <div className="flex items-center gap-2">
            {onSearch && (
              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl shadow-sm transition-all cursor-pointer"
                title="Scansiona un altro codice a barre"
              >
                <BarcodeIcon className="w-4 h-4" />
                <span>Scansiona Codice</span>
              </button>
            )}
            <button
              onClick={onClearSearch}
              className="btn-secondary flex items-center gap-2"
            >
              <ArrowLeftIcon className="w-4 h-4" />
              <span>Dashboard</span>
            </button>
          </div>
        </div>
        
        <div className="space-y-4">
          {sortedResults.length > 0 ? (
            sortedResults.map(item => <SearchResultItem key={item.id} item={item} logs={logs} onNavigate={onNavigateToItem} />)
          ) : (
            <div className="text-center py-12 px-6 bg-white rounded-xl shadow-sm border border-slate-200">
              <p className="text-slate-500">Nessuna registrazione trovata per "{query}".</p>
              {onSearch && (
                <button
                  type="button"
                  onClick={() => setIsScannerOpen(true)}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  <BarcodeIcon className="w-4 h-4" />
                  <span>Prova a scansionare un codice a barre</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {onSearch && isScannerOpen && (
        <Suspense fallback={null}>
          <BarcodeScannerModal
            isOpen={isScannerOpen}
            onClose={() => setIsScannerOpen(false)}
            onScan={(code) => {
              onSearch(code);
            }}
            title="Nuova Scansione Codice a Barre"
            subtitle="Inquadra il codice dell'articolo o della confezione"
          />
        </Suspense>
      )}
    </>
  );
};

export default SearchResults;
