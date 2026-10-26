
import React, { useState, useRef, useEffect } from 'react';
import { SearchIcon } from './Icons';

interface SearchBarProps {
  onSearch: (query: string) => void;
  onClear: () => void;
}

const SearchBar: React.FC<SearchBarProps> = ({ onSearch, onClear }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isExpanded) {
      inputRef.current?.focus();
    }
  }, [isExpanded]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        if (isExpanded && !query) {
            setIsExpanded(false);
        }
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isExpanded, query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      onSearch(query.trim());
    } else {
      setIsExpanded(false);
      onClear();
    }
  };
  
  return (
    <div 
      ref={containerRef} 
      className={`relative flex items-center h-10 bg-white border border-slate-200 transition-all duration-300 ease-in-out focus-within:ring-2 focus-within:ring-slate-300 focus-within:border-slate-300 rounded-xl shadow-sm
        ${isExpanded ? 'w-40 sm:w-64' : 'w-10'}`
      }
    >
      <form onSubmit={handleSubmit} className="w-full h-full flex items-center">
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
              if (e.key === 'Escape') {
                  setIsExpanded(false);
                  setQuery('');
                  onClear();
              }
          }}
          placeholder="Cerca..."
          className={`w-full bg-transparent text-slate-900 placeholder:text-slate-400 transition-opacity duration-200 ease-in-out focus:outline-none pl-4 pr-10 text-sm font-medium rounded-xl
            ${isExpanded ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        />
      </form>
      <button
        type="button"
        onClick={() => {
            if (isExpanded && query) {
                handleSubmit(new Event('submit') as any);
            } else {
                setIsExpanded(!isExpanded);
            }
        }}
        className="absolute top-0 right-0 h-10 w-10 flex items-center justify-center p-2 text-slate-500 hover:bg-slate-50 focus:outline-none z-10 rounded-xl"
        aria-label="Cerca"
      >
        <SearchIcon className="w-5 h-5" />
      </button>
    </div>
  );
};

export default SearchBar;
