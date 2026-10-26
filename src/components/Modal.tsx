
import React, { useEffect, useLayoutEffect, useState } from 'react';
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
  const [mounted, setMounted] = useState(false);

  useLayoutEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    // Blocca lo scroll del body quando la modale è aperta
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = '';
    };
  }, []);

  if (!mounted) return null;

  // Renderizza la modale direttamente nel body per evitare problemi con overflow:hidden o trasformazioni dei genitori
  return createPortal(
    <div 
      className="fixed inset-0 bg-black/60 backdrop-blur-[2px] flex justify-center items-center p-4"
      style={{ zIndex }}
      onClick={onClose}
    >
      <div 
        className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col animate-slide-in-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`flex justify-between items-center p-5 border-b border-slate-200 flex-shrink-0 transition-colors duration-500 ${headerClassName}`}>
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-black/5 transition-colors">
            <CloseIcon />
          </button>
        </div>
        <div className="overflow-y-auto">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default Modal;
