import React, { useEffect, useRef, useState, useCallback } from 'react';
import { BrowserMultiFormatReader } from '@zxing/library';
import { CloseIcon, BarcodeIcon, CameraIcon, UploadFileIcon } from './Icons';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
  title?: string;
  subtitle?: string;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onScan,
  title = "Lettore Codici a Barre",
  subtitle = "Inquadra il codice a barre o QR code con la fotocamera",
}) => {
  const [error, setError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [hasScanned, setHasScanned] = useState(false);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [cameras, setCameras] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [isStarting, setIsStarting] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const codeReaderRef = useRef<BrowserMultiFormatReader | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasScannedRef = useRef(false);
  const selectedCameraIdRef = useRef('');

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
      // Audio playback can fail silently if user hasn't interacted
    }
  }, []);

  const handleSuccessfulScan = useCallback((code: string) => {
    if (hasScannedRef.current) return;
    hasScannedRef.current = true;
    setHasScanned(true);

    // Haptic feedback on mobile
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([60, 40, 80]);
      } catch {
        // Ignore
      }
    }

    playScanBeep();

    if (codeReaderRef.current) {
      try {
        codeReaderRef.current.reset();
      } catch {
        // Ignore
      }
    }

    onScan(code.trim());
    onClose();
  }, [onClose, onScan, playScanBeep]);

  // Check and setup torch capability
  const checkTorchCapability = useCallback(() => {
    try {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        const track = stream.getVideoTracks()[0];
        if (track) {
          const capabilities = (track.getCapabilities ? track.getCapabilities() : {}) as { torch?: boolean };
          if (capabilities.torch) {
            setHasTorch(true);
            return;
          }
        }
      }
    } catch {
      // Ignore
    }
    setHasTorch(false);
  }, []);

  // Start scanner using @zxing/library
  const startScanner = useCallback(async (cameraId?: string) => {
    if (!videoRef.current) return;
    setError(null);
    setIsStarting(true);
    hasScannedRef.current = false;
    setHasScanned(false);

    try {
      // Reset previous reader if any
      if (codeReaderRef.current) {
        try {
          codeReaderRef.current.reset();
        } catch {
          // Ignore
        }
      }

      const reader = new BrowserMultiFormatReader();
      codeReaderRef.current = reader;

      // Enumerate available video input devices
      let deviceList: Array<{ deviceId: string; label: string }> = [];
      try {
        const devices = await reader.listVideoInputDevices();
        deviceList = devices.map((d, index) => ({
          deviceId: d.deviceId,
          label: d.label || `Fotocamera ${index + 1}`
        }));
        setCameras(deviceList);
      } catch {
        // Device enumeration can be restricted before permission is granted
      }

      // Pick best camera (rear / environment facing)
      let targetDeviceId = cameraId || selectedCameraIdRef.current;
      if (!targetDeviceId && deviceList.length > 0) {
        const backCamera = deviceList.find(d =>
          /back|rear|environment|posteriore|dietro/i.test(d.label)
        ) || deviceList[deviceList.length - 1];
        targetDeviceId = backCamera.deviceId;
        selectedCameraIdRef.current = targetDeviceId;
        setSelectedCameraId(targetDeviceId);
      } else if (cameraId) {
        selectedCameraIdRef.current = cameraId;
      }

      // Start continuous decoding on the video element
      await reader.decodeFromVideoDevice(
        targetDeviceId || null,
        videoRef.current,
        (result) => {
          if (result) {
            const text = result.getText();
            if (text && text.trim()) {
              handleSuccessfulScan(text.trim());
            }
          }
          // Note: NotFoundException is fired on every frame without a barcode, which is expected
        }
      );

      // Check for torch availability after video stream starts
      setTimeout(checkTorchCapability, 600);
    } catch (err: unknown) {
      console.warn("ZXing scanner initialization warning:", err);
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("Permission") || message.includes("NotAllowedError")) {
        setError("Permesso fotocamera negato. Consenti l'accesso alla fotocamera nel browser.");
      } else if (message.includes("NotFoundError") || message.includes("device not found")) {
        setError("Nessuna fotocamera rilevata sul dispositivo.");
      } else {
        setError("Impossibile avviare lo scanner. Inserisci il codice a mano o carica una foto.");
      }
    } finally {
      setIsStarting(false);
    }
  }, [checkTorchCapability, handleSuccessfulScan]);

  // Flashlight / torch toggle
  const toggleTorch = async () => {
    try {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        const track = stream.getVideoTracks()[0];
        if (track) {
          const nextState = !isTorchOn;
          await track.applyConstraints({
            advanced: [{ torch: nextState }] as unknown as MediaTrackConstraintSet[],
          });
          setIsTorchOn(nextState);
        }
      }
    } catch (e) {
      console.warn("Failed to toggle torch:", e);
    }
  };

  // Decode barcode from image file using ZXing
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result as string);
        fr.onerror = reject;
        fr.readAsDataURL(file);
      });

      const reader = codeReaderRef.current || new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(dataUrl);
      if (result && result.getText()) {
        handleSuccessfulScan(result.getText());
      } else {
        throw new Error("Nessun codice trovato");
      }
    } catch (err) {
      console.warn("ZXing image decode error:", err);
      setError("Nessun codice a barre rilevato nell'immagine. Assicurati che il codice sia nitido, ben illuminato e inquadrato da vicino.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        startScanner();
      }, 150);

      return () => {
        clearTimeout(timer);
        if (codeReaderRef.current) {
          try {
            codeReaderRef.current.reset();
          } catch {
            // Ignore
          }
        }
      };
    } else {
      if (codeReaderRef.current) {
        try {
          codeReaderRef.current.reset();
        } catch {
          // Ignore
        }
      }
    }
  }, [isOpen, startScanner]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      handleSuccessfulScan(manualCode.trim());
    }
  };

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 safe-overlay animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 px-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs">
              <BarcodeIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">{title}</h2>
              <p className="text-[11px] text-slate-500 leading-tight">{subtitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            aria-label="Chiudi"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Camera Viewport with ZXing Video */}
        <div className="relative bg-slate-950 flex flex-col items-center justify-center min-h-[280px] sm:min-h-[340px] max-h-[420px] overflow-hidden">
          <video
            ref={videoRef}
            playsInline
            autoPlay
            muted
            className="w-full h-full object-cover min-h-[280px] sm:min-h-[340px]"
          />

          {/* Animated Overlay Viewfinder */}
          {!error && !isStarting && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="relative w-64 sm:w-72 h-36 sm:h-44 border-2 border-emerald-400 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] flex items-center justify-center overflow-hidden">
                {/* Red animated laser scan line */}
                <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_10px_#ef4444] animate-pulse" />
                <div className="absolute top-0 bottom-0 w-full flex flex-col justify-between p-2">
                  <div className="flex justify-between">
                    <div className="w-4 h-4 border-t-3 border-l-3 border-emerald-400 rounded-tl" />
                    <div className="w-4 h-4 border-t-3 border-r-3 border-emerald-400 rounded-tr" />
                  </div>
                  <div className="flex justify-between">
                    <div className="w-4 h-4 border-b-3 border-l-3 border-emerald-400 rounded-bl" />
                    <div className="w-4 h-4 border-b-3 border-r-3 border-emerald-400 rounded-br" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Controls Bar on top of camera */}
          <div className="absolute top-3 right-3 flex items-center gap-2 z-20">
            {hasTorch && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-md backdrop-blur-md cursor-pointer ${
                  isTorchOn ? 'bg-amber-400 text-slate-950' : 'bg-black/60 text-white hover:bg-black/80'
                }`}
                title={isTorchOn ? "Spegni flash" : "Accendi flash"}
              >
                ⚡ {isTorchOn ? "Flash ON" : "Flash"}
              </button>
            )}

            {cameras.length > 1 && (
              <select
                value={selectedCameraId}
                onChange={(e) => {
                  setSelectedCameraId(e.target.value);
                  startScanner(e.target.value);
                }}
                className="bg-black/60 text-white text-xs font-semibold px-2.5 py-1.5 rounded-xl backdrop-blur-md border border-white/20 focus:outline-none cursor-pointer"
              >
                {cameras.map((c, idx) => (
                  <option key={c.deviceId} value={c.deviceId} className="bg-slate-900 text-white">
                    {c.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Error Message */}
          {error && (
            <div className="absolute inset-0 bg-slate-900/90 text-white p-6 flex flex-col items-center justify-center text-center gap-3 z-30">
              <CameraIcon className="w-10 h-10 text-rose-400 opacity-80" />
              <p className="text-xs font-medium text-rose-200 max-w-xs">{error}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => startScanner(selectedCameraId)}
                  className="px-3.5 py-1.5 text-xs font-bold bg-white text-slate-900 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Riprova
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-1.5 text-xs font-bold bg-slate-800 text-white rounded-xl hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Carica foto
                </button>
              </div>
            </div>
          )}

          {/* Loading indicator */}
          {isStarting && (
            <div className="absolute inset-0 bg-slate-950/70 text-white flex flex-col items-center justify-center gap-2 z-20">
              <div className="w-7 h-7 border-3 border-emerald-400 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs text-slate-300 font-medium">Avvio motore @zxing/library...</span>
            </div>
          )}
        </div>

        {/* Footer: Manual input & photo upload */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-3">
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Inserisci o incolla codice a barre..."
              className="flex-grow px-3 py-2 bg-white text-slate-900 border border-slate-300 rounded-xl text-xs font-mono focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="px-4 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl disabled:bg-slate-300 transition-colors cursor-pointer"
            >
              Conferma
            </button>
          </form>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <UploadFileIcon className="w-4 h-4 text-slate-500" />
              <span>Carica foto con codice</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileUpload}
            />

            <span className="text-[10px] text-slate-400 font-mono">
              ZXing · EAN-13 · Code128 · QR
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BarcodeScannerModal;
