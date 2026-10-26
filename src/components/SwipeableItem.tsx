import React, { useState, useRef } from 'react';
import { TrashIcon } from './Icons';
import Modal from './Modal';

interface SwipeableItemProps {
  children: React.ReactNode;
  onDelete?: () => void;
  confirmTitle?: string;
  confirmMessage?: string;
}

export const SwipeableItem: React.FC<SwipeableItemProps> = ({
  children,
  onDelete,
  confirmTitle = "Conferma Eliminazione",
  confirmMessage = "Sei sicuro di voler eliminare questa registrazione?"
}) => {
  const [offsetX, setOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  
  const startX = useRef(0);
  const startY = useRef(0);
  const isHorizontal = useRef<boolean | null>(null);

  if (!onDelete) {
    return <>{children}</>;
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    startX.current = e.touches[0].clientX;
    startY.current = e.touches[0].clientY;
    isHorizontal.current = null;
    setIsSwiping(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isSwiping) return;
    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const deltaX = currentX - startX.current;
    const deltaY = currentY - startY.current;

    if (isHorizontal.current === null) {
      if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 8) {
        isHorizontal.current = true;
      } else if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 8) {
        isHorizontal.current = false;
      }
    }

    if (isHorizontal.current === true) {
      // Swiping right to left (from right border towards center)
      if (deltaX < 0) {
        setOffsetX(Math.max(-100, deltaX));
      } else if (offsetX < 0) {
        setOffsetX(Math.min(0, -80 + deltaX));
      }
    }
  };

  const handleTouchEnd = () => {
    setIsSwiping(false);
    if (offsetX < -50) {
      setOffsetX(-80); // Snap open delete button
    } else {
      setOffsetX(0);
    }
  };

  const handleConfirmDelete = () => {
    setShowConfirm(false);
    setOffsetX(0);
    onDelete();
  };

  return (
    <div className="relative overflow-hidden group">
      {/* Action background (Red reveal with Delete button) */}
      <div 
        className="absolute inset-y-0 right-0 w-24 bg-red-600 text-white flex items-center justify-center font-bold text-xs cursor-pointer shadow-inner z-0 select-none"
        onClick={(e) => {
          e.stopPropagation();
          setShowConfirm(true);
        }}
      >
        <div className="flex flex-col items-center gap-1">
          <TrashIcon className="w-5 h-5 animate-bounce" />
          <span className="text-[10px] uppercase font-black tracking-wider">Elimina</span>
        </div>
      </div>

      {/* Sliding Foreground Container */}
      <div
        style={{ 
          transform: `translateX(${offsetX}px)`,
          transition: isSwiping ? 'none' : 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative bg-white z-10"
      >
        {children}
      </div>

      {showConfirm && (
        <Modal title={confirmTitle} onClose={() => setShowConfirm(false)}>
          <div className="p-6 text-center font-sans">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
              <TrashIcon className="w-6 h-6" />
            </div>
            <p className="text-slate-800 font-bold mb-6 text-sm">
              {confirmMessage}
            </p>
            <div className="flex justify-center gap-3">
              <button 
                type="button" 
                onClick={() => {
                  setShowConfirm(false);
                  setOffsetX(0);
                }}
                className="btn-secondary px-5 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs"
              >
                Annulla
              </button>
              <button 
                type="button" 
                onClick={handleConfirmDelete}
                className="btn-primary bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-md"
              >
                Sì, Elimina
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
