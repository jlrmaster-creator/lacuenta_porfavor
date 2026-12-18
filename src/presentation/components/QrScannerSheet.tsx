import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { parseInviteCode } from '@/core/invite';
import { Banner, Button } from './ui';

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: { formats: string[] }) => BarcodeDetectorLike;

function getBarcodeDetector(): BarcodeDetectorCtor | null {
  const maybe = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  return typeof maybe === 'function' ? maybe : null;
}

interface Props {
  onCode: (code: string) => void;
  onClose: () => void;
}

export function QrScannerSheet({ onCode, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let raf = 0;

    const stop = () => {
      cancelAnimationFrame(raf);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };

    const start = async () => {
      const Detector = getBarcodeDetector();
      if (!Detector) {
        setError('Este navegador no puede escanear QR. Escribe el código manualmente.');
        setStarting(false);
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('No se pudo acceder a la cámara. Escribe el código manualmente.');
        setStarting(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setStarting(false);

        const detector = new Detector({ formats: ['qr_code'] });
        const scan = async () => {
          if (cancelled) return;
          const current = videoRef.current;
          if (current && current.readyState >= 2) {
            try {
              const barcodes = await detector.detect(current);
              for (const barcode of barcodes) {
                const code = parseInviteCode(barcode.rawValue ?? '');
                if (code) {
                  stop();
                  onCodeRef.current(code);
                  return;
                }
              }
            } catch {
              // frame no legible: seguimos intentando
            }
          }
          raf = requestAnimationFrame(() => void scan());
        };
        raf = requestAnimationFrame(() => void scan());
      } catch {
        if (!cancelled) {
          setError('No se pudo abrir la cámara. Comprueba los permisos o escribe el código.');
          setStarting(false);
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Escanear código QR">
        <div className="sheet-handle" />
        <div className="row-between">
          <h2>Escanear código QR</h2>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <p className="muted small">Apunta la cámara al QR del grupo para unirte.</p>
        {error ? <Banner>{error}</Banner> : null}
        <div className="qr-scanner-frame">
          <video ref={videoRef} className="qr-scanner-video" playsInline muted autoPlay />
          {starting && !error ? (
            <div className="qr-scanner-overlay"><Camera size={28} /><span>Iniciando cámara…</span></div>
          ) : null}
        </div>
        <div className="mt-2">
          <Button variant="secondary" block onClick={onClose}>Cancelar</Button>
        </div>
      </div>
    </div>
  );
}
