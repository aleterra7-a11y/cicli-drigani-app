
import React from 'react';

interface SkeletonProps {
  className?: string;
  count?: number; // Quante righe generare
  type?: 'card' | 'list' | 'text';
}

const Skeleton: React.FC<SkeletonProps> = ({ className = '', count = 1, type = 'text' }) => {
  const elements = Array.from({ length: count });

  if (type === 'card') {
    return (
      <div className={`space-y-4 ${className}`}>
        {elements.map((_, i) => (
          <div key={i} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 animate-pulse">
            <div className="flex justify-between items-center mb-4">
              <div className="h-5 bg-slate-200 rounded w-1/3"></div>
              <div className="h-6 bg-slate-200 rounded-full w-24"></div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
               <div className="md:col-span-7 space-y-3">
                  <div className="h-4 bg-slate-200 rounded w-1/4"></div>
                  <div className="h-4 bg-slate-200 rounded w-3/4"></div>
                  <div className="h-16 bg-slate-200 rounded w-full mt-2"></div>
               </div>
               <div className="md:col-span-5 flex gap-2">
                  <div className="h-16 w-16 bg-slate-200 rounded-xl"></div>
                  <div className="h-16 w-16 bg-slate-200 rounded-xl"></div>
               </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between">
                <div className="h-8 w-20 bg-slate-200 rounded-lg"></div>
                <div className="h-8 w-24 bg-slate-200 rounded-lg"></div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (type === 'list') {
      return (
        <div className={`space-y-2 ${className}`}>
            {elements.map((_, i) => (
                <div key={i} className="bg-white p-4 rounded-xl border border-slate-200 flex justify-between items-center animate-pulse">
                    <div className="space-y-2 w-full">
                        <div className="h-4 bg-slate-200 rounded w-1/4"></div>
                        <div className="h-3 bg-slate-200 rounded w-1/2"></div>
                    </div>
                    <div className="h-8 w-16 bg-slate-200 rounded-lg"></div>
                </div>
            ))}
        </div>
      );
  }

  // Default text lines
  return (
    <div className={`space-y-2 ${className} p-4 bg-blue-50`}>
      <h2 className="text-xl font-bold text-blue-800 mb-4">Caricamento in corso...</h2>
      {elements.map((_, i) => (
        <div key={i} className="h-4 bg-blue-200 rounded w-full animate-pulse"></div>
      ))}
    </div>
  );
};

export default Skeleton;
