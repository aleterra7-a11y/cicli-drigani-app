import React, { useEffect, useState, useRef, useCallback } from 'react';
import { CheckCircleIcon, CloseIcon, XCircleIcon, BellIcon } from './Icons';

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
  duration?: number;
}

interface ToastProps extends ToastMessage {
  onDismiss: (id: string) => void;
}

const Toast: React.FC<ToastProps> = ({ id, message, type, duration, onDismiss }) => {
  const [isExiting, setIsExiting] = useState(false);
  const onDismissRef = useRef(onDismiss);

  // Durata impostata: 3500ms per successo e info, 5000ms per errore
  const autoDismissDuration = duration || (type === 'error' ? 5000 : 3500);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const handleDismiss = useCallback(() => {
    setIsExiting(true);
    setTimeout(() => {
      onDismissRef.current(id);
    }, 200);
  }, [id]);

  useEffect(() => {
    // Questo timer è blindato da onDismissRef: nessun re-render di componenti padri potrà cancellarlo o farlo ripartire da zero
    const timer = setTimeout(() => {
      handleDismiss();
    }, autoDismissDuration);

    return () => {
      clearTimeout(timer);
    };
  }, [autoDismissDuration, handleDismiss]);

  const config = {
    success: {
      bgColor: 'bg-emerald-50 border-emerald-200 shadow-emerald-900/5',
      textColor: 'text-emerald-900',
      icon: <CheckCircleIcon className="w-5 h-5 text-emerald-600 flex-shrink-0" />,
      buttonClasses: 'text-emerald-700 hover:bg-emerald-100 focus:ring-emerald-500',
      progressColor: 'bg-emerald-500',
    },
    error: {
      bgColor: 'bg-red-50 border-red-200 shadow-red-900/5',
      textColor: 'text-red-900',
      icon: <XCircleIcon className="w-5 h-5 text-red-600 flex-shrink-0" />,
      buttonClasses: 'text-red-700 hover:bg-red-100 focus:ring-red-500',
      progressColor: 'bg-red-500',
    },
    info: {
      bgColor: 'bg-slate-900 border-slate-800 shadow-slate-950/20 text-white',
      textColor: 'text-white',
      icon: <BellIcon className="w-5 h-5 text-amber-400 flex-shrink-0" />,
      buttonClasses: 'text-slate-300 hover:bg-slate-800 hover:text-white focus:ring-slate-400',
      progressColor: 'bg-amber-400',
    }
  };

  const { bgColor, textColor, icon, buttonClasses, progressColor } = config[type];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`relative w-full max-w-sm rounded-xl shadow-md border pointer-events-auto overflow-hidden transition-all duration-200 ${bgColor} ${
        isExiting ? 'opacity-0 -translate-y-2 scale-95' : 'opacity-100 translate-y-0 scale-100 animate-slide-in-down'
      }`}
      style={{ touchAction: 'manipulation' }}
    >
      <div className="p-3.5 flex items-start gap-3">
        <div className="pt-0.5">
          {icon}
        </div>
        <div className="flex-1 min-w-0 pr-1">
          <p className={`text-xs sm:text-sm font-semibold leading-snug break-words ${textColor}`}>
            {message}
          </p>
        </div>
        <button
          onClick={handleDismiss}
          type="button"
          aria-label="Chiudi notifica"
          className={`-mr-1 -mt-1 p-2 rounded-lg transition-colors focus:outline-none focus:ring-2 flex-shrink-0 cursor-pointer ${buttonClasses}`}
        >
          <span className="sr-only">Chiudi</span>
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Indicatore visivo di avanzamento conto alla rovescia per l'auto-chiusura */}
      <div className="h-1 w-full bg-black/10 overflow-hidden">
        <div
          className={`h-full ${progressColor}`}
          style={{
            animation: `shrinkToastProgress ${autoDismissDuration}ms linear forwards`
          }}
        />
      </div>
    </div>
  );
};

export default Toast;