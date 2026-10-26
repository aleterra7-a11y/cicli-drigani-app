

import React, { useState, useRef, useEffect } from 'react';
import { CloseIcon } from './Icons';

interface CameraCaptureProps {
  onConfirm: (photos: string[]) => void;
  onClose: () => void;
  title?: string;
}

const CameraCapture: React.FC<CameraCaptureProps> = ({ onConfirm, onClose, title = "Scatta Foto" }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;
    let currentStream: MediaStream | null = null;
    const isMobile = /Mobi|Android|iPhone/i.test(navigator.userAgent);

    const getCameraStream = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!isCancelled) setError('La fotocamera non è supportata da questo browser.');
        return;
      }

      // Define preferred camera constraints based on device type
      const videoConstraints: MediaTrackConstraints[] = isMobile
        ? [
            { facingMode: { exact: 'environment' } }, // 1. Try rear camera
            { facingMode: 'user' },                   // 2. Fallback to front camera
          ]
        : [
            { facingMode: 'user' },                   // 1. Try front camera on desktop
          ];

      // Attempt to get stream with preferred constraints
      for (const constraint of videoConstraints) {
        try {
          const newStream = await navigator.mediaDevices.getUserMedia({ video: constraint, audio: false });
          if (!isCancelled) {
            currentStream = newStream;
            setStream(newStream);
            if (videoRef.current) videoRef.current.srcObject = newStream;
            setError(null);
            return; // Success, exit the loop
          } else {
            // Cleanup if component unmounted during async operation
            newStream.getTracks().forEach(track => track.stop());
          }
        } catch (err) {
          console.warn(`Fallimento con constraint ${JSON.stringify(constraint)}:`, err);
          // If it fails, the loop will try the next constraint
        }
      }

      // Generic fallback if specific facingModes fail
      try {
        const fallbackStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (!isCancelled) {
          currentStream = fallbackStream;
          setStream(fallbackStream);
          if (videoRef.current) videoRef.current.srcObject = fallbackStream;
          setError(null);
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

    // Cleanup function to release the camera
    return () => {
      isCancelled = true;
      if (currentStream) {
        currentStream.getTracks().forEach(track => track.stop());
      }
    };
  }, []); // Run only on component mount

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
    
    const photoDataUrl = canvas.toDataURL('image/jpeg', 1.0);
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

  if (error && !stream) { // Only show the blocking error screen if we failed to get ANY stream
    return (
      <div className="fixed inset-0 bg-black/75 z-50 flex justify-center items-center p-4">
        <div className="bg-white rounded-lg p-8 text-center shadow-xl max-w-sm">
            <p className="text-gray-800 mb-4">{error}</p>
            <button onClick={onClose} className="px-4 py-2 bg-gray-700 text-white rounded-md hover:bg-gray-800">
              Chiudi
            </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/90 z-50 flex justify-center items-center p-4" role="dialog" aria-modal="true" aria-labelledby="camera-title">
        <div className="bg-gray-900 rounded-lg shadow-xl w-full max-w-2xl flex flex-col max-h-[90vh] overflow-hidden">
            
            {/* Header */}
            <div className="flex justify-between items-center p-4 border-b border-gray-700 flex-shrink-0">
                <h2 id="camera-title" className="text-xl font-semibold text-white">{title}</h2>
                <button onClick={onClose} className="text-gray-400 hover:text-white" aria-label="Chiudi fotocamera">
                    <CloseIcon className="w-6 h-6" />
                </button>
            </div>
            
            {/* Camera View */}
            <div className="relative w-full aspect-video bg-black overflow-hidden flex-shrink-0 flex justify-center items-center">
                <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted // Mute is important for autoplay policies
                    className="w-full h-full object-cover"
                    aria-label="Anteprima fotocamera"
                />
                {!stream && !error && <div className="text-white">Avvio fotocamera...</div>}
                {error && <div className="text-red-400 p-4 text-center">{error}</div>}
                <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
            </div>

            {/* Controls */}
            <div className="p-4 flex flex-col gap-4 bg-gray-800 overflow-y-auto">
                <div className="h-24 flex items-center">
                    {capturedPhotos.length > 0 ? (
                    <div className="w-full overflow-x-auto whitespace-nowrap">
                        {capturedPhotos.map((photo, index) => (
                        <div key={index} className="relative inline-block mr-2 w-20 h-20 align-middle group">
                            <img src={photo} alt={`miniatura foto ${index + 1}`} className="w-full h-full object-cover rounded-md" />
                            <button onClick={() => removePhoto(index)} className="absolute -top-1.5 -right-1.5 bg-red-600 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity" aria-label={`Rimuovi foto ${index + 1}`}>
                                <CloseIcon className="w-3 h-3" />
                            </button>
                        </div>
                        ))}
                    </div>
                    ) : (
                    <div className="w-full text-center">
                        <p className="text-gray-400 text-sm">Le foto scattate appariranno qui.</p>
                    </div>
                    )}
                </div>
                
                <div className="flex w-full items-center justify-center mt-2">
                    <div className="flex-1"></div> {/* Spacer */}
                    <button
                        onClick={handleCapture}
                        disabled={!stream}
                        className="w-16 h-16 bg-white rounded-full border-4 border-gray-400 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-800 focus:ring-white disabled:bg-gray-500 disabled:cursor-not-allowed"
                        aria-label="Scatta foto"
                    />
                    <div className="flex-1 flex justify-end">
                        {capturedPhotos.length > 0 && (
                            <button
                                onClick={handleConfirm}
                                className="px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition-colors"
                                >
                                Conferma ({capturedPhotos.length})
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    </div>
  );
};

export default CameraCapture;