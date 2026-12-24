
import React, { useState, useRef, useEffect, lazy, Suspense } from 'react';
import { SearchIcon, BarcodeIcon, ClockIcon, CloseIcon } from './Icons';

const BarcodeScannerModal = lazy(() => import('./BarcodeScannerModal'));

interface SearchBarProps {
  onSearch: (query: string) => void;
  onClear: () => void;
  recentSearches?: string[];
  onRemoveRecentSearch?: (term: string) => void;
  onClearRecentSearches?: () => void;
}

const SearchBar: React.FC<SearchBarProps> = ({
  onSearch,
  onClear,
  recentSearches = [],
  onRemoveRecentSearch,
  onClearRecentSearches,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isExpanded) {
      inputRef.current?.focus();
    }
  }, [isExpanded]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsHistoryOpen(false);
        if (isExpanded && (!query || window.innerWidth < 640)) {
          setIsExpanded(false);
        }
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [isExpanded, query]);

  const collapseOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setIsExpanded(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      setIsHistoryOpen(false);
      collapseOnMobile();
      onSearch(query.trim());
    } else {
      setIsHistoryOpen(false);
      setIsExpanded(false);
      onClear();
    }
  };

  const handleSelectRecent = (term: string) => {
    setQuery(term);
    setIsHistoryOpen(false);
    collapseOnMobile();
    onSearch(term);
  };

  const handleBarcodeScanned = (code: string) => {
    setQuery(code);
    setIsExpanded(typeof window !== 'undefined' ? window.innerWidth >= 640 : true);
    setIsHistoryOpen(false);
    onSearch(code);
  };

  const filteredRecent = query.trim()
    ? recentSearches.filter((term) => term.toLowerCase().includes(query.trim().toLowerCase()))
    : recentSearches;

  const shouldShowDropdown = isExpanded && isHistoryOpen && filteredRecent.length > 0;
  
  return (
    <>
      <div 
        ref={containerRef} 
        className={`flex items-center h-10 bg-white border border-slate-200 sm:transition-all sm:duration-300 ease-in-out focus-within:ring-2 focus-within:ring-slate-300 focus-within:border-slate-300 rounded-xl shadow-sm
          ${isExpanded
            ? 'max-sm:absolute max-sm:inset-x-3 max-sm:top-1/2 max-sm:-translate-y-1/2 max-sm:z-50 max-sm:w-auto max-sm:shadow-lg sm:relative sm:w-72'
            : 'relative w-10'
          }`
        }
      >
        {isExpanded && (
          <button
            type="button"
            onClick={() => {
              setIsHistoryOpen(false);
              setIsExpanded(false);
            }}
            className="sm:hidden absolute top-0 left-0 h-10 w-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-l-xl cursor-pointer z-10"
            aria-label="Chiudi ricerca"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        )}

        <form onSubmit={handleSubmit} className="w-full h-full flex items-center">
          <input
            ref={inputRef}
            type="search"
            value={query}
            onFocus={() => setIsHistoryOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsHistoryOpen(true);
            }}
            onKeyDown={(e) => {
                if (e.key === 'Escape') {
                    setIsHistoryOpen(false);
                    setIsExpanded(false);
                    setQuery('');
                    onClear();
                }
            }}
            placeholder="Cerca o scansiona..."
            className={`w-full bg-transparent text-slate-900 placeholder:text-slate-400 transition-opacity duration-200 ease-in-out focus:outline-none pl-9 sm:pl-3.5 pr-18 text-sm font-medium rounded-xl
              ${isExpanded ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
          />
        </form>

        {isExpanded && (
          <button
            type="button"
            onClick={() => {
              setIsHistoryOpen(false);
              setIsScannerOpen(true);
            }}
            className="absolute top-0 right-9 h-10 w-8 flex items-center justify-center p-1.5 text-slate-400 hover:text-slate-800 transition-colors cursor-pointer"
            title="Scansiona codice a barre con la fotocamera"
            aria-label="Scansiona codice a barre"
          >
            <BarcodeIcon className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
              if (isExpanded && query) {
                  handleSubmit(new Event('submit') as any);
              } else {
                  const nextExpanded = !isExpanded;
                  setIsExpanded(nextExpanded);
                  setIsHistoryOpen(nextExpanded);
              }
          }}
          className="absolute top-0 right-0 h-10 w-10 flex items-center justify-center p-2 text-slate-500 hover:bg-slate-50 focus:outline-none z-10 rounded-xl cursor-pointer"
          aria-label="Cerca"
        >
          <SearchIcon className="w-5 h-5" />
        </button>

        {shouldShowDropdown && (
          <div className="absolute top-full left-0 right-0 sm:left-auto sm:right-0 sm:w-72 mt-2 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50 animate-slide-in-down">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500">
                <ClockIcon className="w-3.5 h-3.5 text-slate-400" />
                <span>Ultime ricerche</span>
              </div>
              {onClearRecentSearches && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onClearRecentSearches();
                    setIsHistoryOpen(false);
                  }}
                  className="text-[10px] font-bold text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                >
                  Cancella
                </button>
              )}
            </div>
            <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {filteredRecent.map((term) => (
                <li key={term} className="flex items-center justify-between hover:bg-slate-50 transition-colors group">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelectRecent(term)}
                    className="flex-1 min-w-0 px-3 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-slate-700 group-hover:text-slate-950 cursor-pointer"
                  >
                    <ClockIcon className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 shrink-0" />
                    <span className="truncate">{term}</span>
                  </button>
                  {onRemoveRecentSearch && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveRecentSearch(term);
                      }}
                      className="p-2 text-slate-300 hover:text-rose-500 transition-colors shrink-0 cursor-pointer"
                      title="Rimuovi dalla cronologia"
                      aria-label={`Rimuovi ${term}`}
                    >
                      <CloseIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {isScannerOpen && (
        <Suspense fallback={null}>
          <BarcodeScannerModal
            isOpen={isScannerOpen}
            onClose={() => setIsScannerOpen(false)}
            onScan={handleBarcodeScanned}
            title="Cerca tramite Codice a Barre"
            subtitle="Inquadra il codice a barre o QR code per cercare"
          />
        </Suspense>
      )}
    </>
  );
};

export default SearchBar;
