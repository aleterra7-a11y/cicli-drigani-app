import React, { useState, useRef, useEffect, useCallback } from 'react';
import { BrowserMultiFormatReader } from '@zxing/library';
import { CloseIcon, BarcodeIcon, CameraIcon } from './Icons';

interface CameraCaptureProps {
  onConfirm: (photos: string[]) => void;
  onClose: () => void;
  title?: string;
  onBarcodeDetected?: (code: string) => void;
}

const CameraCapture: React.FC<CameraCaptureProps> = ({ 
  onConfirm, 
  onClose, 
  title = "Scatta Foto", 
  onBarcodeDetected 
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const codeReaderRef = useRef<BrowserMultiFormatReader | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'photo' | 'barcode'>('photo');
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);

  // Audio feedback with Web Audio API
  const playScanBeep = useCallback(() => {
    try {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.14);
    } catch {
      // Audio playback can fail silently
    }
  }, []);

  // Check torch capability
  const checkTorch = useCallback((activeStream: MediaStream) => {
    try {
      const track = activeStream.getVideoTracks()[0];
      if (track) {
        const capabilities = (track.getCapabilities ? track.getCapabilities() : {}) as { torch?: boolean };
        if (capabilities.torch) {
          setHasTorch(true);
          return;
        }
      }
    } catch {
      // Ignore
    }
    setHasTorch(false);
  }, []);

  // Flashlight toggle
  const toggleTorch = async () => {
    if (!stream || !hasTorch) return;
    try {
      const track = stream.getVideoTracks()[0];
      if (track) {
        const nextState = !isTorchOn;
        await track.applyConstraints({
          advanced: [{ torch: nextState }] as unknown as MediaTrackConstraintSet[],
        });
        setIsTorchOn(nextState);
      }
    } catch (e) {
      console.warn("Torch toggle error:", e);
    }
  };

  useEffect(() => {
    let isCancelled = false;
    let currentStream: MediaStream | null = null;
    const isMobile = /Mobi|Android|iPhone/i.test(navigator.userAgent);

    const getCameraStream = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!isCancelled) setError('La fotocamera non è supportata da questo browser.');
        return;
      }

      const videoConstraints: MediaTrackConstraints[] = isMobile
        ? [
            { facingMode: { exact: 'environment' }, width: { ideal: 1920, min: 1280 } },
            { facingMode: 'environment' },
            { facingMode: 'user' },
          ]
        : [
            { facingMode: 'user' },
          ];

      for (const constraint of videoConstraints) {
        try {
          const newStream = await navigator.mediaDevices.getUserMedia({ video: constraint, audio: false });
          if (!isCancelled) {
            currentStream = newStream;
            setStream(newStream);
            if (videoRef.current) videoRef.current.srcObject = newStream;
            setError(null);
            checkTorch(newStream);
            return;
          } else {
            newStream.getTracks().forEach(track => track.stop());
          }
        } catch {
          // Try next constraint
        }
      }

      // Generic fallback
      try {
        const fallbackStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (!isCancelled) {
          currentStream = fallbackStream;
          setStream(fallbackStream);
          if (videoRef.current) videoRef.current.srcObject = fallbackStream;
          setError(null);
          checkTorch(fallbackStream);
        } else {
          fallbackStream.getTracks().forEach(track => track.stop());
        }
      } catch (err) {
        console.error('Errore finale di accesso alla fotocamera:', err);
        if (!isCancelled) {
          let errorMessage = 'Impossibile accedere alla fotocamera. Assicurati di aver dato i permessi necessari.';
          if (err instanceof Error && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
            errorMessage = 'Permesso di accesso alla fotocamera negato. Controlla le impostazioni del browser.';
          }
          setError(errorMessage);
        }
      }
    };

    getCameraStream();

    return () => {
      isCancelled = true;
      if (currentStream) {
        currentStream.getTracks().forEach(track => track.stop());
      }
      if (codeReaderRef.current) {
        try {
          codeReaderRef.current.reset();
        } catch {
          // Ignore
        }
      }
    };
  }, [checkTorch]);

  // Barcode detection loop when in 'barcode' mode
  useEffect(() => {
    if (mode !== 'barcode' || !videoRef.current || !stream) return;

    let isScanning = true;
    const reader = new BrowserMultiFormatReader();
    codeReaderRef.current = reader;

    const interval = setInterval(async () => {
      if (!isScanning || !videoRef.current || videoRef.current.readyState < 2) return;

      try {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!canvas) return;

        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

        const result = await reader.decodeFromImageUrl(dataUrl);
        if (result && result.getText()) {
          const code = result.getText().trim();
          isScanning = false;
          playScanBeep();

          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate([60, 40, 80]);
            } catch {
              // Ignore
            }
          }

          setScannedCode(code);
          if (onBarcodeDetected) {
            onBarcodeDetected(code);
          }
        }
      } catch {
        // Frame did not contain a barcode, ignore
      }
    }, 250);

    return () => {
      isScanning = false;
      clearInterval(interval);
      if (codeReaderRef.current) {
        try {
          codeReaderRef.current.reset();
        } catch {
          // Ignore
        }
      }
    };
  }, [mode, onBarcodeDetected, playScanBeep, stream]);

  const handleCapture = () => {
    if (!videoRef.current || !canvasRef.current || videoRef.current.paused || videoRef.current.ended) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    if (!context) return;
    
    const { videoWidth, videoHeight } = video;
    canvas.width = videoWidth;
    canvas.height = videoHeight;
    context.drawImage(video, 0, 0, videoWidth, videoHeight);
    
    const photoDataUrl = canvas.toDataURL('image/jpeg', 0.95);
    setCapturedPhotos(prevPhotos => [...prevPhotos, photoDataUrl]);
  };
  
  const removePhoto = (indexToRemove: number) => {
    setCapturedPhotos(prev => prev.filter((_, index) => index !== indexToRemove));
  };

  const handleConfirm = () => {
    if (capturedPhotos.length > 0) {
      onConfirm(capturedPhotos);
    } else {
      onClose();
    }
  };

  if (error && !stream) {
    return (
      <div className="fixed inset-0 bg-black/80 z-50 flex justify-center items-center p-4 safe-overlay">
        <div className="bg-white rounded-2xl p-6 text-center shadow-2xl max-w-sm">
          <p className="text-slate-800 text-sm mb-4 font-medium">{error}</p>
          <button onClick={onClose} className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-black">
            Chiudi
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-50 flex justify-center items-center p-3 sm:p-4 safe-overlay animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="camera-title">
      <div className="bg-slate-900 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[92vh] overflow-hidden border border-slate-800">
        
        {/* Header */}
        <div className="flex justify-between items-center p-4 border-b border-slate-800 flex-shrink-0 bg-slate-950/70">
          <div className="flex items-center gap-2">
            <h2 id="camera-title" className="text-base sm:text-lg font-bold text-white tracking-tight">{title}</h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode Switcher */}
            <div className="flex bg-slate-800 p-0.5 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => setMode('photo')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  mode === 'photo' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <CameraIcon className="w-3.5 h-3.5" />
                <span>Foto</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('barcode');
                  setScannedCode(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  mode === 'barcode' ? 'bg-emerald-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <BarcodeIcon className="w-3.5 h-3.5" />
                <span>Barcode</span>
              </button>
            </div>

            {hasTorch && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`p-2 rounded-xl text-xs font-bold transition-all ${
                  isTorchOn ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
                title={isTorchOn ? "Spegni flash" : "Accendi flash"}
              >
                ⚡
              </button>
            )}

            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors" aria-label="Chiudi fotocamera">
              <CloseIcon className="w-6 h-6" />
            </button>
          </div>
        </div>
        
        {/* Camera Viewport */}
        <div className="relative w-full aspect-video bg-black overflow-hidden flex-shrink-0 flex justify-center items-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
            aria-label="Anteprima fotocamera"
          />

          {/* Barcode Targeting Reticle in barcode mode */}
          {mode === 'barcode' && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="relative w-64 sm:w-72 h-36 sm:h-44 border-2 border-emerald-400 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] flex items-center justify-center overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_8px_#ef4444] animate-pulse" />
                <div className="absolute bottom-2 text-center w-full">
                  <span className="text-[10px] font-mono font-bold bg-slate-950/80 text-emerald-400 px-2 py-0.5 rounded border border-emerald-400/40">
                    Motore @zxing/library
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Detected barcode banner */}
          {scannedCode && (
            <div className="absolute top-4 left-4 right-4 bg-emerald-600 text-white p-3 rounded-xl shadow-lg flex items-center justify-between animate-slide-in-up z-20">
              <div className="flex items-center gap-2">
                <BarcodeIcon className="w-5 h-5 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">Codice Rilevato</p>
                  <p className="text-sm font-mono font-black truncate">{scannedCode}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScannedCode(null)}
                className="px-2.5 py-1 bg-white text-emerald-900 rounded-lg text-xs font-bold hover:bg-emerald-50 transition-colors"
              >
                Nuova scansione
              </button>
            </div>
          )}

          {!stream && !error && <div className="text-slate-400 text-xs">Avvio fotocamera...</div>}
          {error && <div className="text-rose-400 p-4 text-center text-xs">{error}</div>}
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
        </div>

        {/* Controls */}
        <div className="p-4 flex flex-col gap-3 bg-slate-950 overflow-y-auto border-t border-slate-800">
          {mode === 'photo' ? (
            <>
              <div className="h-20 flex items-center">
                {capturedPhotos.length > 0 ? (
                  <div className="w-full overflow-x-auto whitespace-nowrap flex gap-2">
                    {capturedPhotos.map((photo, index) => (
                      <div key={index} className="relative inline-block w-20 h-20 flex-shrink-0 group rounded-xl overflow-hidden border border-slate-700">
                        <img src={photo} alt={`miniatura foto ${index + 1}`} className="w-full h-full object-cover" />
                        <button 
                          onClick={() => removePhoto(index)} 
                          className="absolute top-1 right-1 bg-black/70 text-white rounded-full p-1 hover:bg-rose-600 transition-colors" 
                          aria-label={`Rimuovi foto ${index + 1}`}
                        >
                          <CloseIcon className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="w-full text-center">
                    <p className="text-slate-500 text-xs font-medium">Le foto scattate appariranno qui.</p>
                  </div>
                )}
              </div>
              
              <div className="flex w-full items-center justify-between pt-1">
                <div className="w-24"></div>
                <button
                  type="button"
                  onClick={handleCapture}
                  disabled={!stream}
                  className="w-16 h-16 bg-white rounded-full border-4 border-slate-400 focus:outline-none focus:ring-4 focus:ring-white/40 active:scale-95 transition-all disabled:bg-slate-600 disabled:cursor-not-allowed cursor-pointer shadow-lg"
                  aria-label="Scatta foto"
                />
                <div className="w-24 flex justify-end">
                  {capturedPhotos.length > 0 && (
                    <button
                      type="button"
                      onClick={handleConfirm}
                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer whitespace-nowrap"
                    >
                      Conferma ({capturedPhotos.length})
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                <span className="text-xs text-slate-300 font-semibold">Lettore codici attivo: inquadra l'etichetta</span>
              </div>
              <button
                type="button"
                onClick={() => setMode('photo')}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
              >
                Torna a Foto
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CameraCapture;