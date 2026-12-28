
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './Icons';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  zIndex?: number;
  headerClassName?: string;
}

const Modal: React.FC<ModalProps> = ({ title, onClose, children, zIndex = 50, headerClassName = "" }) => {
  useEffect(() => {
    // Blocca lo scroll del body quando la modale è aperta
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  // Renderizza la modale direttamente nel body per evitare problemi con overflow:hidden o trasformazioni dei genitori
  return createPortal(
    <div 
      className="fixed inset-0 bg-black/60 flex justify-center items-center p-3 sm:p-4 safe-overlay"
      style={{ zIndex }}
      onClick={onClose}
    >
      <div 
        className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90dvh] sm:max-h-[90vh] flex flex-col animate-slide-in-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`flex justify-between items-center p-4 sm:p-5 border-b border-slate-200 flex-shrink-0 transition-colors duration-500 ${headerClassName}`}>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 truncate pr-2">{title}</h2>
          <button 
            type="button"
            onClick={onClose} 
            className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-full hover:bg-black/5 active:bg-black/10 transition-colors shrink-0"
            aria-label="Chiudi"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default Modal;
