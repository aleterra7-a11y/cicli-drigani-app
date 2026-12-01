
import React, { useState, useMemo, useEffect } from 'react';
import { HistoryLog, ActionType, GoodsType } from '../lib/types';
import { UploadIcon, DownloadIcon, ArrowLeftIcon, ArrowRightIcon, ArrowRightIcon as ChevronRightIcon } from './Icons';
import { getActionVisuals, getActionText, humanizeDetails } from '../utils/actions';

const ITEMS_PER_PAGE = 25;

// Helper to safely parse dates from Firestore (Strings or Timestamps)
const ensureDate = (dateVal: any): Date => {
    if (!dateVal) return new Date();
    if (dateVal instanceof Date) return dateVal;
    if (typeof dateVal.toDate === 'function') return dateVal.toDate();
    if (typeof dateVal === 'object' && dateVal.seconds) return new Date(dateVal.seconds * 1000);
    const parsed = new Date(dateVal);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
};

const LogItem: React.FC<{ log: HistoryLog, onClick: (log: HistoryLog) => void }> = ({ log, onClick }) => {
    const { icon, color } = getActionVisuals(log.action);
    const itemTypeIcon = log.itemType === GoodsType.INCOMING
        ? <DownloadIcon className="w-4 h-4 text-sky-500" />
        : log.itemType === GoodsType.OUTGOING 
        ? <UploadIcon className="w-4 h-4 text-emerald-500" />
        : null;
    
    const logDate = ensureDate(log.timestamp);

    return (
        <button 
          onClick={() => onClick(log)}
          className={`w-full text-left p-4 rounded-xl shadow-sm flex items-start gap-4 ${color} border border-slate-200 hover:border-slate-400 hover:shadow-md transition-all active:scale-[0.99] group`}
        >
            <div className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-white shadow-sm border border-slate-100 group-hover:border-slate-300 transition-colors">
                {icon}
            </div>
            <div className="flex-grow min-w-0">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-1">
                    <p className="font-bold text-slate-900 truncate">
                        {log.user.split('@')[0]}
                    </p>
                    <p className="text-[10px] font-black uppercase text-slate-400 mt-1 sm:mt-0 tracking-tighter">
                        {logDate.toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    </p>
                </div>
                <p className="text-sm text-slate-700 mt-1 line-clamp-2">{humanizeDetails(log.details)}</p>
                <div className="flex items-center justify-between mt-2.5">
                    <div className="flex items-center gap-2">
                        {itemTypeIcon}
                        <p className="text-[10px] text-slate-600 font-black uppercase bg-white px-2 py-0.5 rounded-md border border-slate-200 shadow-xs truncate max-w-[180px]">
                          {log.itemParty}
                        </p>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] font-black text-slate-400 uppercase opacity-0 group-hover:opacity-100 transition-opacity">
                        Vedi <ChevronRightIcon className="w-3 h-3" />
                    </div>
                </div>
            </div>
        </button>
    );
};

interface GlobalHistoryProps {
  logs: HistoryLog[];
  onNavigate: (view: any, options?: any) => void;
}

const GlobalHistory: React.FC<GlobalHistoryProps> = ({ logs, onNavigate }) => {
  const [sortByDate, setSortByDate] = useState<'asc' | 'desc'>('desc');
  const [filterByAction, setFilterByAction] = useState<ActionType | 'ALL'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const handleSortChange = (sort: 'asc' | 'desc') => {
    setSortByDate(sort);
    setCurrentPage(1);
  };

  const handleFilterChange = (filter: ActionType | 'ALL') => {
    setFilterByAction(filter);
    setCurrentPage(1);
  };

  const actionOptions: { value: ActionType; label: string }[] = Object.values(ActionType).map(action => ({
      value: action,
      label: getActionText(action),
  }));

  const processedLogs = useMemo(() => {
    return logs
    .filter(log => filterByAction === 'ALL' || log.action === filterByAction)
    .sort((a, b) => {
      const dateA = ensureDate(a.timestamp).getTime();
      const dateB = ensureDate(b.timestamp).getTime();
      return sortByDate === 'desc' ? dateB - dateA : dateA - dateB;
    });
  }, [logs, sortByDate, filterByAction]);
  
  // Pagination Logic
  const totalPages = Math.ceil(processedLogs.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const currentLogs = processedLogs.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const handleLogClick = (log: HistoryLog) => {
    if (log.itemType === 'CUSTOMER') {
      onNavigate('CUSTOMERS' as any);
    } else if (log.itemType === 'QUOTE') {
      onNavigate('QUOTES');
    } else if (log.itemType === 'ASSEMBLY') {
      onNavigate('ASSEMBLY_LIST', { itemId: log.itemId });
    } else if (log.itemType === 'INVENTORY') {
      onNavigate('INVENTORY', { itemId: log.itemId });
    } else {
      // Per Incoming e Outgoing
      onNavigate(log.itemType === GoodsType.INCOMING ? 'INCOMING_HISTORY' : 'OUTGOING_HISTORY', { 
        itemId: log.itemId,
        filterStatus: 'ALL'
      });
    }
  };

  return (
    <div>
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 uppercase tracking-tighter">Cronologia Attività</h1>
          <p className="text-slate-500 mt-1 text-sm">Registro completo delle operazioni. Clicca su un'attività per visualizzarla.</p>
        </div>

        <div className="mb-6 bg-white p-3 rounded-2xl shadow-sm border border-slate-200 flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
                <select
                    id="sort-date"
                    value={sortByDate}
                    onChange={(e) => setSortByDate(e.target.value as 'asc' | 'desc')}
                    className="block w-full py-2.5 px-3 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 font-bold focus:ring-2 focus:ring-slate-800 cursor-pointer hover:bg-slate-100 transition-colors"
                >
                    <option value="desc">📅 Più recenti</option>
                    <option value="asc">📅 Meno recenti</option>
                </select>
            </div>
            <div className="flex-1">
                <select
                    id="filter-action"
                    value={filterByAction}
                    onChange={(e) => setFilterByAction(e.target.value as ActionType | 'ALL')}
                    className="block w-full py-2.5 px-3 bg-slate-50 border-0 rounded-xl text-sm text-slate-700 font-bold focus:ring-2 focus:ring-slate-800 cursor-pointer hover:bg-slate-100 transition-colors"
                >
                    <option value="ALL">📦 Tutte le azioni</option>
                    {actionOptions.map(option => (
                        <option key={option.value} value={option.value}>• {option.label}</option>
                    ))}
                </select>
            </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {currentLogs.length > 0 ? (
            currentLogs.map(log => <LogItem key={log.id} log={log} onClick={handleLogClick} />)
          ) : (
            <div className="text-center py-16 px-6 bg-white rounded-2xl shadow-sm border-2 border-slate-200 border-dashed">
              <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">Nessuna attività registrata con questi filtri.</p>
            </div>
          )}
        </div>
        
        {/* Pagination Controls */}
        {processedLogs.length > ITEMS_PER_PAGE && (
            <div className="flex justify-center items-center gap-4 mt-8 pb-12">
                <button
                    onClick={() => {
                        setCurrentPage(p => Math.max(1, p - 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={currentPage === 1}
                    className="flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-xl shadow-sm text-sm font-bold text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                    <ArrowLeftIcon className="w-4 h-4" /> Precedente
                </button>
                <span className="text-sm text-slate-500 font-black bg-white px-4 py-2 rounded-xl border border-slate-100 shadow-sm">
                    {currentPage} / {totalPages}
                </span>
                <button
                    onClick={() => {
                        setCurrentPage(p => Math.min(totalPages, p + 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={currentPage === totalPages}
                    className="flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-xl shadow-sm text-sm font-bold text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                    Successiva <ArrowRightIcon className="w-4 h-4" />
                </button>
            </div>
        )}
      </div>
    </div>
  );
};

export default GlobalHistory;
