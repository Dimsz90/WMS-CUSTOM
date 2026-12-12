'use client';

import * as React from 'react';
import { Camera, CheckCircle2, ScanBarcode, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function playScanBeep(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

export interface CameraScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
}

const CAMERA_PREF_KEY = 'wms_mti_camera_id';

interface CameraDeviceOption {
  id: string;
  label: string;
}

function pickDefaultCameraId(cameras: CameraDeviceOption[]): string {
  if (cameras.length === 0) return '';
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(CAMERA_PREF_KEY);
    if (saved && cameras.some((c) => c.id === saved)) {
      return saved;
    }
  }

  const isMobile =
    typeof navigator !== 'undefined' && /android|iphone|ipad|ipod/i.test(navigator.userAgent);

  if (isMobile) {
    const rear = cameras.find((c) => /back|rear|environment/i.test(c.label));
    if (rear) return rear.id;
  } else {
    // On laptop/desktop, prefer built-in/USB webcam over virtual phone cameras (Phone Link, DroidCam, Iriun, etc.)
    const virtualPattern = /phone|droidcam|iriun|camo|epoccam|continuity|virtual|obs/i;
    const realCam = cameras.find((c) => !virtualPattern.test(c.label));
    if (realCam) return realCam.id;
  }

  return cameras[0].id;
}

export function CameraScannerModal({
  open,
  onClose,
  onDetected,
  title = 'Pemindai Kamera Barcode / QR',
}: CameraScannerModalProps) {
  const containerId = React.useId().replace(/:/g, '');
  const [cameras, setCameras] = React.useState<CameraDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = React.useState<string>('');
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [isStarting, setIsStarting] = React.useState(false);

  // Load camera list whenever modal opens
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function loadCameras() {
      setCameraError(null);
      try {
        const mod = await import('html5-qrcode');
        const list = await mod.Html5Qrcode.getCameras();
        if (cancelled) return;
        const normalized = list.map((c, idx) => ({
          id: c.id,
          label: c.label || `Kamera ${idx + 1}`,
        }));
        setCameras(normalized);
        setSelectedCameraId((prev) =>
          prev && normalized.some((c) => c.id === prev) ? prev : pickDefaultCameraId(normalized),
        );
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : 'Kamera tidak dapat diakses. Pastikan izin kamera diaktifkan di browser.';
          setCameraError(message);
        }
      }
    }

    void loadCameras();
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Start / restart scanner when selectedCameraId changes
  React.useEffect(() => {
    if (!open) return;
    if (cameras.length > 0 && !selectedCameraId) return;

    let cancelled = false;
    let scannerInstance: { stop: () => Promise<void>; clear: () => void } | null = null;

    async function startScanner() {
      setCameraError(null);
      setIsStarting(true);
      try {
        const mod = await import('html5-qrcode');
        if (cancelled) return;

        const formats = [
          mod.Html5QrcodeSupportedFormats.CODE_128,
          mod.Html5QrcodeSupportedFormats.QR_CODE,
          mod.Html5QrcodeSupportedFormats.EAN_13,
          mod.Html5QrcodeSupportedFormats.EAN_8,
          mod.Html5QrcodeSupportedFormats.CODE_39,
        ];

        const html5QrCode = new mod.Html5Qrcode(`qr-reader-${containerId}`, {
          formatsToSupport: formats,
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },
          verbose: false,
        });
        scannerInstance = html5QrCode;

        const scanConfig = {
          fps: 15,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => ({
            width: Math.max(160, Math.floor(viewfinderWidth * 0.85)),
            height: Math.max(120, Math.floor(viewfinderHeight * 0.65)),
          }),
          videoConstraints: selectedCameraId
            ? {
                deviceId: { exact: selectedCameraId },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
        };

        await html5QrCode.start(
          selectedCameraId || { facingMode: 'environment' },
          scanConfig,
          (decodedText) => {
            if (cancelled) return;
            const cleaned = decodedText.trim();
            if (!cleaned) return;
            playScanBeep();
            onDetected(cleaned);
            onClose();
          },
          () => {
            // Ignore frame decode misses
          },
        );
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : 'Kamera tidak dapat diakses. Pastikan izin kamera diaktifkan di browser.';
          setCameraError(message);
        }
      } finally {
        if (!cancelled) {
          setIsStarting(false);
        }
      }
    }

    void startScanner();

    return () => {
      cancelled = true;
      if (scannerInstance) {
        const inst = scannerInstance;
        inst
          .stop()
          .catch(() => {})
          .finally(() => {
            try {
              inst.clear();
            } catch {
              // Ignore clear errors
            }
          });
      }
    };
  }, [open, containerId, selectedCameraId, cameras.length, onDetected, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-blue-400" />
            <h3 className="text-sm font-bold">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
            aria-label="Tutup pemindai kamera"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          {cameras.length > 0 ? (
            <div className="flex items-center gap-2">
              <label htmlFor={`cam-select-${containerId}`} className="shrink-0 text-[11px] font-semibold text-zinc-300">
                Pilih Kamera:
              </label>
              <select
                id={`cam-select-${containerId}`}
                value={selectedCameraId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedCameraId(nextId);
                  if (typeof window !== 'undefined') {
                    window.localStorage.setItem(CAMERA_PREF_KEY, nextId);
                  }
                }}
                className="h-8 flex-1 truncate rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div
            id={`qr-reader-${containerId}`}
            className="min-h-[240px] w-full overflow-hidden rounded-lg border border-zinc-800 bg-black"
          />
          {isStarting ? (
            <p className="text-center text-xs text-zinc-400">Menyalakan kamera...</p>
          ) : null}
          {cameraError ? (
            <div className="rounded-lg border border-red-500/40 bg-red-950/60 p-3 text-xs text-red-200">
              <p className="font-semibold">Gagal mengakses kamera</p>
              <p className="mt-1">{cameraError}</p>
            </div>
          ) : (
            <p className="text-center text-[11px] text-zinc-400">
              Arahkan kamera ke barcode <span className="font-semibold text-zinc-200">Code-128, QR Code,</span> atau{' '}
              <span className="font-semibold text-zinc-200">EAN-13</span>.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export interface BarcodeScanInputProps {
  onScan: (code: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  label?: string;
  compact?: boolean;
}

export function BarcodeScanInput({
  onScan,
  placeholder = 'Scan barcode USB / ketik SKU, VIN, Bin lalu Enter...',
  autoFocus = false,
  className,
  label,
  compact = false,
}: BarcodeScanInputProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [value, setValue] = React.useState('');
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [lastScanned, setLastScanned] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const triggerScan = React.useCallback(
    (rawCode: string) => {
      const cleaned = rawCode.trim();
      if (!cleaned) return;
      playScanBeep();
      setLastScanned(cleaned);
      onScan(cleaned);
      setValue('');
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    },
    [onScan],
  );

  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? <p className="text-xs font-bold text-zinc-900">{label}</p> : null}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <ScanBarcode className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-700" />
          <Input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                triggerScan(value);
              }
            }}
            placeholder={placeholder}
            className={cn('pl-8 font-mono', compact ? 'h-8 text-xs' : 'h-9 text-sm')}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size={compact ? 'sm' : 'md'}
          onClick={() => setCameraOpen(true)}
          title="Scan menggunakan kamera HP / webcam"
        >
          <Camera className="h-3.5 w-3.5 text-blue-700" />
          <span className="hidden sm:inline">Scan Kamera</span>
        </Button>
      </div>
      {lastScanned ? (
        <p className="flex items-center gap-1 text-[11px] font-medium text-emerald-700">
          <CheckCircle2 className="h-3 w-3" />
          Terakhir dipindai: <span className="font-mono font-bold">{lastScanned}</span>
        </p>
      ) : null}

      <CameraScannerModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onDetected={triggerScan}
      />
    </div>
  );
}
