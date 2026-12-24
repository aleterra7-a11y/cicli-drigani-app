/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useState, useContext, ReactNode, useCallback, useMemo } from 'react';
import Toast, { ToastMessage as ToastType } from '../components/Toast';

interface ToastContextType {
  showToast: (message: string, type: ToastType['type'], duration?: number) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

// Massimo 3 toast visibili contemporaneamente per non intasare lo schermo mobile
const MAX_VISIBLE_TOASTS = 3;

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastType[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(toast => toast.id !== id));
  }, []);

  const showToast = useCallback((message: string, type: ToastType['type'], duration?: number) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => {
      // Evita notifiche identiche doppie che appaiono contemporaneamente
      if (prev.some(t => t.message === message && t.type === type)) {
        return prev;
      }
      const updated = [...prev, { id, message, type, duration }];
      if (updated.length > MAX_VISIBLE_TOASTS) {
        return updated.slice(updated.length - MAX_VISIBLE_TOASTS);
      }
      return updated;
    });
  }, []);

  const contextValue = useMemo(() => ({ showToast }), [showToast]);
  
  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      {/* Su telefono appena sotto la barra scura (e sotto l'orologio dell'iPhone), su computer in alto a destra */}
      <div
        aria-live="polite"
        className="fixed top-[calc(env(safe-area-inset-top)+4.75rem)] left-3 right-3 sm:left-auto sm:right-5 sm:top-[5.5rem] flex flex-col items-center sm:items-end gap-2.5 pointer-events-none z-[9999] max-w-sm ml-auto mr-auto sm:mr-0"
      >
        {toasts.map(toast => (
          <Toast
            key={toast.id}
            id={toast.id}
            message={toast.message}
            type={toast.type}
            duration={toast.duration}
            onDismiss={removeToast}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
};