
import React, { useRef, useEffect, useState } from 'react';
import { BoxIcon, BellIcon, UserIcon, ArrowLeftIcon, PencilIcon } from './Icons';
import NotificationPanel from './NotificationPanel';
import { HistoryLog } from '../lib/types';
import SearchBar from './SearchBar';
import NotificationManager from './NotificationManager';

interface HeaderProps {
  userEmail: string;
  userDisplayName: string;
  onUpdateDisplayName: (newName: string) => Promise<void>;
  currentView: string;
  onNavigate: (view: 'DASHBOARD') => void;
  onLogout: () => void;
  logs: HistoryLog[];
  unreadCount: number;
  isNotificationPanelOpen: boolean;
  openDropdown: 'user' | null;
  onBellClick: () => void;
  onDropdownToggle: (type: 'user') => void;
  onNotificationClick: (log: HistoryLog) => void;
  onSearch: (query: string) => void;
  onClearSearch: () => void;
  showSearch?: boolean;
  isServiceSuspended?: boolean;
  isMasterAdmin?: boolean;
  onToggleServiceSuspension?: () => void;
}

const Header: React.FC<HeaderProps> = ({
  userEmail,
  userDisplayName,
  onUpdateDisplayName,
  currentView,
  onNavigate,
  onLogout,
  logs,
  unreadCount,
  isNotificationPanelOpen,
  openDropdown,
  onBellClick,
  onDropdownToggle,
  onNotificationClick,
  onSearch,
  onClearSearch,
  showSearch = true,
  isServiceSuspended = false,
  isMasterAdmin = false,
  onToggleServiceSuspension,
}) => {
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempName, setTempName] = useState(userDisplayName);
  const [isUpdating, setIsUpdating] = useState(false);

  const newAppName = "Cicli Drigani";
  const isNotDashboard = currentView !== 'DASHBOARD';
  
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        onDropdownToggle(null as any);
        setIsEditingName(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [onDropdownToggle]);

  useEffect(() => {
    // Portiamo tempName in linea con userDisplayName quando non stiamo modificando
    if (!isEditingName && tempName !== userDisplayName) {
      setTimeout(() => setTempName(userDisplayName), 0);
    }
  }, [isEditingName, userDisplayName, tempName]);
  
  const handleLogoutClick = () => {
    onDropdownToggle(null as any);
    onLogout();
  };

  const handleSaveName = async () => {
    if (!tempName.trim() || tempName === userDisplayName) {
      setIsEditingName(false);
      return;
    }
    setIsUpdating(true);
    await onUpdateDisplayName(tempName.trim());
    setIsUpdating(false);
    setIsEditingName(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-slate-50/90 backdrop-blur-md border-b border-slate-200 mb-6 transition-all duration-200">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-row justify-between items-center gap-4">
            
            {/* Logo e Titolo - Allineati a Sinistra */}
            <button 
                onClick={() => onNavigate('DASHBOARD')} 
                className="flex items-center gap-3 text-slate-900 focus:outline-none group min-w-0"
            >
                <div className="bg-slate-900 text-white p-1.5 rounded-lg shadow-sm group-hover:scale-105 transition-transform flex-shrink-0">
                    <BoxIcon className="w-6 h-6" />
                </div>
                <h1 className="text-lg sm:text-xl font-black tracking-tight uppercase truncate group-hover:opacity-80 transition-opacity">
                    {newAppName}
                </h1>
            </button>

            {/* Azioni Destra - Raggruppate e Allineate */}
            <div className="flex items-center justify-end gap-2 sm:gap-3 flex-shrink-0">
                {isMasterAdmin && isServiceSuspended && (
                    <div className="hidden md:flex items-center gap-1.5 px-3 py-1 bg-amber-500 text-slate-950 font-black text-xs rounded-full shadow-sm">
                        <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                        <span>MANUTENZIONE ATTIVA</span>
                    </div>
                )}

                {isNotDashboard && (
                <button 
                    onClick={() => onNavigate('DASHBOARD')}
                    className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-white text-slate-700 rounded-lg text-xs font-bold uppercase tracking-wider border border-slate-200 shadow-sm hover:bg-slate-50 transition-all active:scale-95"
                >
                    <ArrowLeftIcon className="w-3.5 h-3.5" />
                    <span>Indietro</span>
                </button>
                )}

                {/* Mobile Back Button (Icon only) */}
                {isNotDashboard && (
                    <button 
                        onClick={() => onNavigate('DASHBOARD')}
                        className="sm:hidden p-2 bg-white text-slate-700 rounded-xl border border-slate-200 shadow-sm hover:bg-slate-50"
                    >
                        <ArrowLeftIcon className="w-5 h-5" />
                    </button>
                )}

                {showSearch && <SearchBar onSearch={onSearch} onClear={onClearSearch} />}
                
                <NotificationManager />
                
                {/* Notifications */}
                <div className="sm:relative">
                    <button onClick={onBellClick} className="p-2 rounded-xl text-slate-600 bg-white hover:bg-slate-50 border border-slate-200 shadow-sm transition-all relative">
                        <BellIcon className="w-5 h-5" />
                        {unreadCount > 0 && (
                            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold shadow-sm ring-2 ring-white">
                                {unreadCount > 9 ? '9+' : unreadCount}
                            </span>
                        )}
                    </button>
                    {isNotificationPanelOpen && <NotificationPanel logs={logs} onClose={() => onBellClick()} onNotificationClick={onNotificationClick} />}
                </div>
                
                {/* User Profile */}
                <div className="relative" ref={dropdownRef}>
                    <button onClick={() => onDropdownToggle('user')} className="p-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 shadow-sm transition-all flex items-center gap-2">
                        <UserIcon className="w-5 h-5 text-slate-600"/>
                    </button>
                    {openDropdown === 'user' && (
                        <div className="absolute top-full right-0 mt-2 w-72 bg-white border border-slate-200 py-2 origin-top-right dropdown-menu rounded-xl shadow-xl z-50">
                            <div className="px-5 py-3 border-b border-slate-100">
                                <p className="text-[10px] uppercase font-black text-slate-400 tracking-widest mb-3">Profilo Operatore</p>
                                
                                {isEditingName ? (
                                <div className="space-y-2">
                                    <input 
                                    type="text" 
                                    value={tempName} 
                                    onChange={e => setTempName(e.target.value)}
                                    className="w-full text-sm font-bold p-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-slate-900 outline-none"
                                    autoFocus
                                    onKeyDown={e => e.key === 'Enter' && handleSaveName()}
                                    />
                                    <div className="flex gap-2">
                                    <button 
                                        onClick={handleSaveName}
                                        disabled={isUpdating}
                                        className="flex-1 py-1.5 bg-slate-900 text-white text-[10px] font-black uppercase rounded-lg hover:bg-black transition-all"
                                    >
                                        {isUpdating ? '...' : 'Salva'}
                                    </button>
                                    <button 
                                        onClick={() => setIsEditingName(false)}
                                        className="px-3 py-1.5 bg-slate-100 text-slate-600 text-[10px] font-black uppercase rounded-lg hover:bg-slate-200 transition-all"
                                    >
                                        Annulla
                                    </button>
                                    </div>
                                </div>
                                ) : (
                                <div className="flex items-center justify-between group">
                                    <div className="flex items-center gap-2">
                                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 font-bold border border-slate-200">
                                            {(userDisplayName || userEmail || '?').charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-900 truncate text-sm">{userDisplayName || 'Senza Nome'}</p>
                                            <p className="text-[10px] text-slate-400 truncate">{userEmail}</p>
                                        </div>
                                    </div>
                                    <button 
                                    onClick={() => setIsEditingName(true)}
                                    className="p-1.5 text-slate-300 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-all"
                                    title="Modifica nome visualizzato"
                                    >
                                    <PencilIcon className="w-4 h-4" />
                                    </button>
                                </div>
                                )}
                            </div>

                            {isMasterAdmin && onToggleServiceSuspension && (
                                <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
                                    <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-[10px] uppercase font-black tracking-wider text-slate-500">Controllo Servizio</span>
                                        {isServiceSuspended ? (
                                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200 flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 rounded-full bg-red-600" /> Sospeso
                                            </span>
                                        ) : (
                                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Attivo
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-[11px] text-slate-500 mb-2.5 leading-snug">
                                        {isServiceSuspended 
                                            ? "L'app è bloccata per gli utenti esterni. Solo tu puoi accedere."
                                            : "L'app è normalmente operativa e visibile a tutti gli operatori."}
                                    </p>
                                    <button
                                        onClick={() => {
                                            onDropdownToggle(null as any);
                                            onToggleServiceSuspension();
                                        }}
                                        className={`w-full py-2 px-3 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm ${
                                            isServiceSuspended 
                                                ? "bg-emerald-600 hover:bg-emerald-700 text-white" 
                                                : "bg-amber-600 hover:bg-amber-700 text-white"
                                        }`}
                                    >
                                        {isServiceSuspended ? (
                                            <>
                                                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                                                Riattiva Servizio
                                            </>
                                        ) : (
                                            <>
                                                <span>⏸️ Sospendi Servizio</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            )}

                            <div className="p-1">
                            <button onClick={handleLogoutClick} className="w-full text-left px-4 py-2.5 text-xs text-red-600 hover:bg-red-50 font-black transition-colors uppercase tracking-widest rounded-lg flex items-center gap-2">
                                <span>Esci dall'applicazione</span>
                            </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    </header>
  );
};

export default Header;
