
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon, DocumentTextIcon, DownloadIcon } from './Icons';

interface DocumentPreviewModalProps {
    document: { name: string, url: string, type: string };
    onClose: () => void;
}

const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({ document: doc, onClose }) => {
    const isPdf = doc.type === 'application/pdf' || doc.name.toLowerCase().endsWith('.pdf');
    const isImage = doc.type.startsWith('image/');

    useEffect(() => {
        const originalOverflow = window.getComputedStyle(document.body).overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = originalOverflow; };
    }, []);

    const handlePrint = () => {
        // Opening in a new tab is the most reliable way to trigger the browser's native print controls for PDFs/Images
        window.open(doc.url, '_blank');
    };

    return createPortal(
        <div 
          className="fixed inset-0 bg-slate-900/45 z-[70] flex flex-col justify-center items-center p-4 safe-overlay backdrop-blur-[2px] animate-fade-in"
          onClick={onClose}
        >
            <div 
                className="w-full h-full max-w-5xl max-h-[92vh] bg-white rounded-2xl flex flex-col shadow-2xl overflow-hidden" 
                onClick={e => e.stopPropagation()}
            >
                {/* Header della Modale */}
                <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-white flex-shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 bg-slate-50 rounded-lg text-slate-500">
                             <DocumentTextIcon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-sm sm:text-lg font-bold text-slate-800 truncate" title={doc.name}>
                                {doc.name}
                            </h2>
                            <p className="text-[10px] sm:text-xs text-slate-400 font-medium uppercase tracking-wider">{doc.type || 'Documento'}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3">
                        <button 
                            onClick={handlePrint}
                            className="hidden sm:flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-all shadow-sm"
                        >
                            <span>Stampa / Ingrandisci</span>
                        </button>
                        <a 
                            href={doc.url} 
                            download={doc.name}
                            className="p-2.5 bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200 hover:text-slate-900 transition-all"
                            title="Scarica file"
                        >
                            <DownloadIcon className="w-5 h-5" />
                        </a>
                        <button 
                            onClick={onClose} 
                            className="p-2.5 hover:bg-slate-100 rounded-xl transition-colors text-slate-400 hover:text-slate-900"
                        >
                            <CloseIcon className="w-6 h-6" />
                        </button>
                    </div>
                </div>

                {/* Contenuto Viewer */}
                <div className="flex-grow overflow-hidden bg-slate-50 flex items-center justify-center relative">
                    {isImage ? (
                       <div className="w-full h-full p-4 sm:p-8 flex items-center justify-center">
                           <img 
                                src={doc.url} 
                                alt={doc.name} 
                                className="max-w-full max-h-full object-contain rounded-lg shadow-lg bg-white" 
                           />
                       </div>
                    ) : isPdf ? (
                        <iframe 
                            src={`${doc.url}#toolbar=1&navpanes=0&scrollbar=1`} 
                            title={doc.name} 
                            className="w-full h-full border-none bg-white"
                        />
                    ) : (
                        <div className="flex flex-col items-center justify-center text-center p-8 bg-white rounded-2xl shadow-sm border border-slate-200 m-4">
                            <DocumentTextIcon className="w-20 h-20 text-slate-200" />
                            <p className="mt-4 text-lg font-bold text-slate-800">Anteprima non disponibile</p>
                            <p className="text-sm text-slate-500 mb-8 max-w-xs">Questo formato di file non può essere visualizzato direttamente nel browser.</p>
                            <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                                <button 
                                    onClick={handlePrint}
                                    className="px-8 py-3 rounded-xl font-bold text-white bg-slate-900 hover:bg-slate-800 transition-colors shadow-md"
                                >
                                    Apri File
                                </button>
                                <a 
                                    href={doc.url} 
                                    download={doc.name}
                                    className="px-8 py-3 rounded-xl font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
                                >
                                    Scarica Ora
                                </a>
                            </div>
                        </div>
                    )}
                </div>
                
                {/* Mobile Print Button Overlay */}
                <div className="sm:hidden p-4 border-t border-slate-100 bg-white flex justify-center">
                    <button 
                        onClick={handlePrint}
                        className="w-full py-3.5 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 shadow-lg active:scale-95 transition-all"
                    >
                        Stampa / Ingrandisci
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default DocumentPreviewModal;
