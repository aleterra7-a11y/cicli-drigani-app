import React from 'react';
import { LogoIcon, ExclamationTriangleIcon } from './Icons';

interface MaintenanceScreenProps {
  userEmail: string;
  onLogout: () => void;
  customMessage?: string;
}

const MaintenanceScreen: React.FC<MaintenanceScreenProps> = ({
  userEmail,
  onLogout,
  customMessage
}) => {
  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between p-4 sm:p-6 font-sans">
      {/* Top bar minimal */}
      <header className="max-w-4xl mx-auto w-full flex items-center justify-between py-2 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="bg-amber-500 text-slate-950 p-2 rounded-xl font-bold shadow-lg shadow-amber-500/20">
            <LogoIcon className="w-6 h-6" />
          </div>
          <span className="font-black text-white text-base tracking-tight">Cicli Drigani</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-amber-400 bg-amber-950/60 border border-amber-800/80 px-3 py-1.5 rounded-full font-bold">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          Manutenzione Programmata
        </div>
      </header>

      {/* Main card */}
      <main className="max-w-lg mx-auto w-full my-auto py-10">
        <div className="bg-slate-950 border border-slate-800 rounded-3xl p-8 shadow-2xl relative overflow-hidden text-center">
          {/* Subtle decorative glow */}
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-48 h-48 bg-amber-500/10 blur-3xl pointer-events-none rounded-full" />

          {/* Warning Icon Badge */}
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 mx-auto flex items-center justify-center mb-6 shadow-inner">
            <ExclamationTriangleIcon className="w-8 h-8" />
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight mb-3">
            Servizio Temporaneamente Sospeso
          </h1>

          <p className="text-sm sm:text-base text-slate-400 leading-relaxed mb-6 font-medium">
            {customMessage || "L'applicazione è momentaneamente in pausa per manutenzione ordinaria o aggiornamenti di sistema. Le attività riprenderanno a breve."}
          </p>

          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 text-left mb-6 space-y-2 text-xs text-slate-400">
            <div className="flex items-center gap-2 font-bold text-slate-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Tutti i dati, le foto e le spedizioni sono al sicuro nel cloud.
            </div>
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
              L'applicazione si aggiornerà in tempo reale non appena il servizio verrà riattivato dall'amministratore.
            </div>
          </div>

          {userEmail && (
            <div className="pt-2 pb-6 border-t border-slate-900 flex flex-col items-center gap-1 text-xs">
              <span className="text-slate-500 font-medium">Account attualmente connesso:</span>
              <span className="font-mono text-slate-300 font-semibold bg-slate-900 px-3 py-1 rounded-lg border border-slate-800">
                {userEmail}
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm transition-all border border-slate-700 flex items-center justify-center gap-2 shadow-sm"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Verifica Stato
            </button>
            <button
              onClick={onLogout}
              className="px-5 py-3 rounded-xl bg-red-950/40 hover:bg-red-900/60 text-red-400 hover:text-red-300 font-bold text-sm transition-all border border-red-900/50 flex items-center justify-center gap-2"
            >
              Esci dall'Account
            </button>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="text-center text-xs text-slate-600 py-3">
        © Cicli Drigani • Portale Logistica & Officina
      </footer>
    </div>
  );
};

export default MaintenanceScreen;
