
import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeftIcon } from './Icons'; // Using Arrow as refresh icon rotated

interface PullToRefreshProps {
  onRefresh: () => Promise<void>;
  children: React.ReactNode;
}

const PullToRefresh: React.FC<PullToRefreshProps> = ({ onRefresh, children }) => {
  const [startY, setStartY] = useState(0);
  const [currentY, setCurrentY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  
  // Threshold to trigger refresh (in pixels)
  const PULL_THRESHOLD = 80; 
  // Maximum visual drag
  const MAX_DRAG = 120;

  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      // Only enable pull to refresh if we are at the top of the page
      if (window.scrollY === 0) {
        setStartY(e.touches[0].clientY);
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (startY === 0 || window.scrollY > 0 || refreshing) return;

      const y = e.touches[0].clientY;
      const diff = y - startY;

      if (diff > 0) {
        // Add resistance
        const newY = Math.min(diff * 0.5, MAX_DRAG);
        setCurrentY(newY);
        // Prevent default only if we are significantly pulling, to avoid blocking slight scrolls
        if (diff > 10) e.preventDefault(); 
      }
    };

    const handleTouchEnd = async () => {
      if (startY === 0) return;

      if (currentY > PULL_THRESHOLD) {
        setRefreshing(true);
        setCurrentY(PULL_THRESHOLD); // Snap to loading position
        try {
            await onRefresh();
        } finally {
            setTimeout(() => {
                setRefreshing(false);
                setCurrentY(0);
            }, 500); // Visual delay for smoothness
        }
      } else {
        setCurrentY(0); // Snap back
      }
      setStartY(0);
    };

    const element = contentRef.current;
    if (element) {
        element.addEventListener('touchstart', handleTouchStart, { passive: true });
        element.addEventListener('touchmove', handleTouchMove, { passive: false }); // non-passive to allow preventDefault
        element.addEventListener('touchend', handleTouchEnd);
    }

    return () => {
        if (element) {
            element.removeEventListener('touchstart', handleTouchStart);
            element.removeEventListener('touchmove', handleTouchMove);
            element.removeEventListener('touchend', handleTouchEnd);
        }
    };
  }, [startY, currentY, refreshing, onRefresh]);

  const rotation = Math.min(currentY / PULL_THRESHOLD * 180, 180);

  return (
    <div ref={contentRef} className="relative min-h-[calc(100vh-100px)]">
      {/* Refresh Indicator */}
      <div 
        className="absolute left-0 right-0 flex justify-center pointer-events-none z-10"
        style={{ 
            top: `${currentY - 40}px`, // Starts hidden above
            transition: startY === 0 ? 'top 0.3s ease-out' : 'none',
            opacity: currentY > 0 ? 1 : 0
        }}
      >
        <div className="bg-white p-2 rounded-full shadow-md border border-slate-200">
            {refreshing ? (
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-slate-800"></div>
            ) : (
                <div style={{ transform: `rotate(${rotation - 90}deg)` }}>
                    {/* Reusing Arrow icon pointing down initially */}
                     <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                    </svg>
                </div>
            )}
        </div>
      </div>

      <div 
        style={{ 
            transform: `translateY(${currentY}px)`,
            transition: startY === 0 ? 'transform 0.3s cubic-bezier(0,0,0.2,1)' : 'none'
        }}
      >
        {children}
      </div>
    </div>
  );
};

export default PullToRefresh;
