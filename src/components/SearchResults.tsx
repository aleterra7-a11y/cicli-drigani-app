
import React from 'react';
import { GoodsItem, GoodsType } from '../lib/types';
import { DownloadIcon, UploadIcon, ArrowLeftIcon } from './Icons';

interface SearchResultsProps {
  results: GoodsItem[];
  query: string;
  onNavigateToItem: (item: GoodsItem) => void;
  onClearSearch: () => void;
}

// Helper to safely parse dates from Firestore (Strings or Timestamps)
const ensureDate = (dateVal: any): Date => {
    if (!dateVal) return new Date();
    if (dateVal instanceof Date) return dateVal;
    if (typeof dateVal.toDate === 'function') return dateVal.toDate();
    if (typeof dateVal === 'object' && dateVal.seconds) return new Date(dateVal.seconds * 1000);
    const parsed = new Date(dateVal);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
};

const SearchResultItem: React.FC<{ item: GoodsItem, onNavigate: (item: GoodsItem) => void }> = ({ item, onNavigate }) => {
    const itemTypeIcon = item.type === GoodsType.INCOMING
        ? <DownloadIcon className="w-5 h-5 text-sky-500 flex-shrink-0" />
        : <UploadIcon className="w-5 h-5 text-emerald-500 flex-shrink-0" />;
    
    const createdAt = ensureDate(item.createdAt);

    return (
        <button 
            onClick={() => onNavigate(item)}
            className="w-full text-left p-4 bg-white rounded-xl shadow-sm border border-slate-200 hover:bg-slate-50 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-slate-400 transition-all"
        >
            <div className="flex items-start gap-4">
                {itemTypeIcon}
                <div className="flex-grow">
                    <div className="flex flex-col sm:flex-row justify-between sm:items-center">
                         <div className="flex items-center gap-2">
                             {item.registrationNumber !== undefined && (
                                 <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.5 rounded">
                                     N° {item.registrationNumber}
                                 </span>
                             )}
                             <h3 className="font-bold text-slate-800">{item.party}</h3>
                         </div>
                         <p className="text-sm text-slate-500 mt-1 sm:mt-0">
                            {createdAt.toLocaleString('it-IT')}
                        </p>
                    </div>
                    <p className="text-sm text-slate-600 mt-1 truncate">
                        {item.notes || 'Nessuna nota'}
                    </p>
                </div>
            </div>
        </button>
    );
};


const SearchResults: React.FC<SearchResultsProps> = ({ results, query, onNavigateToItem, onClearSearch }) => {
  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-6 flex justify-between items-center">
        <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Risultati della Ricerca</h1>
            <p className="text-slate-600 mt-1">
                {results.length} {results.length === 1 ? 'risultato' : 'risultati'} per <span className="font-semibold">"{query}"</span>
            </p>
        </div>
        <button
          onClick={onClearSearch}
          className="btn-secondary flex items-center gap-2"
        >
          <ArrowLeftIcon className="w-4 h-4" />
          Dashboard
        </button>
      </div>
      
      <div className="space-y-4">
        {results.length > 0 ? (
          results.map(item => <SearchResultItem key={item.id} item={item} onNavigate={onNavigateToItem} />)
        ) : (
          <div className="text-center py-12 px-6 bg-white rounded-xl shadow-sm border border-slate-200">
            <p className="text-slate-500">Nessuna registrazione trovata per "{query}".</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default SearchResults;
