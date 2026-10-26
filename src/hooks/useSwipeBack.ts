
import { useEffect, useRef } from 'react';

interface SwipeConfig {
  edgeThreshold?: number; // Pixel dal bordo sinistro entro cui il tocco deve iniziare (es. 40px)
  minDistance?: number;   // Distanza minima orizzontale per considerare lo swipe valido (es. 50px)
  maxVerticalOffset?: number; // Massima deviazione verticale consentita (per evitare di confondere con lo scroll)
}

export const useSwipeBack = (onBack: () => void, config: SwipeConfig = {}) => {
  const {
    edgeThreshold = 40,
    minDistance = 60,
    maxVerticalOffset = 60
  } = config;

  const touchStart = useRef<{ x: number, y: number } | null>(null);

  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      // Don't trigger swipe back if touching inside inputs or textareas (e.g. iPad notes field)
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        touchStart.current = null;
        return;
      }

      const touch = e.touches[0];
      // Registra l'inizio solo se è vicino al bordo sinistro
      if (touch.clientX <= edgeThreshold) {
        touchStart.current = { x: touch.clientX, y: touch.clientY };
      } else {
        touchStart.current = null;
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!touchStart.current) return;

      const touch = e.changedTouches[0];
      const deltaX = touch.clientX - touchStart.current.x;
      const deltaY = touch.clientY - touchStart.current.y;

      // Logica di validazione dello swipe:
      // 1. Spostamento verso destra sufficiente (deltaX > minDistance)
      // 2. Movimento prevalentemente orizzontale (abs(deltaY) < maxVerticalOffset)
      if (deltaX > minDistance && Math.abs(deltaY) < maxVerticalOffset) {
        onBack();
      }

      // Reset
      touchStart.current = null;
    };

    // Aggiungi listener alla window per catturare il gesto ovunque
    window.addEventListener('touchstart', handleTouchStart);
    window.addEventListener('touchend', handleTouchEnd);

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [onBack, edgeThreshold, minDistance, maxVerticalOffset]);
};
