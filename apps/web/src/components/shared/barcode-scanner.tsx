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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-0 sm:p-4 backdrop-blur-[2px]">
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-slate-950 text-white shadow-2xl sm:h-[640px] sm:max-w-sm sm:rounded-3xl sm:border sm:border-white/10">
        {/* Top Floating Controls */}
        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/70 via-black/30 to-transparent px-4 py-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-500/90 text-white shadow-sm">
              <Camera className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-xs font-bold tracking-wide text-white drop-shadow">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25 cursor-pointer"
            aria-label="Tutup pemindai kamera"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Camera Viewfinder */}
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
          <div
            id={`qr-reader-${containerId}`}
            className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover"
          />

          {/* Subtle green scan overlay like Mologiz mobile scanner */}
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-24 -translate-y-1/2 bg-gradient-to-b from-emerald-400/5 via-emerald-400/20 to-emerald-400/5 border-y border-emerald-400/35" />

          {isStarting ? (
            <p className="absolute top-20 rounded-full bg-black/60 px-3 py-1 text-[11px] font-medium text-white backdrop-blur">
              Menyalakan kamera...
            </p>
          ) : null}

          <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/45 px-3 py-1 text-[10px] font-semibold tracking-wide text-white/90 backdrop-blur-sm">
            Powered by <span className="font-extrabold text-orange-400">WMS MTI</span>
          </p>
        </div>

        {/* White Rounded Bottom Sheet (matching uploaded QR scanner UI) */}
        <div className="relative z-20 -mt-3 rounded-t-3xl bg-white px-6 pb-7 pt-6 text-center text-slate-800 shadow-[0_-8px_30px_rgba(0,0,0,0.2)]">
          {cameraError ? (
            <div className="mb-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-left text-xs text-rose-700">
              <p className="font-bold">Gagal mengakses kamera</p>
              <p className="mt-1">{cameraError}</p>
            </div>
          ) : (
            <>
              {/* Stylized orange parcel + QR badge illustration */}
              <div className="mx-auto mb-3.5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 shadow-lg shadow-orange-500/30 ring-4 ring-orange-50">
                <ScanBarcode className="h-8 w-8 text-white" />
              </div>
              <p className="text-xs font-medium text-slate-600">
                Arahkan kamera handphone ke <span className="font-bold text-slate-900">QRCode</span> / Barcode
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Mendukung Code-128, QR Code, dan EAN-13
              </p>
            </>
          )}

          {cameras.length > 1 ? (
            <div className="mt-4 flex items-center gap-2">
              <label
                htmlFor={`cam-select-${containerId}`}
                className="shrink-0 text-[11px] font-semibold text-slate-500"
              >
                Kamera:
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
                className="h-8 flex-1 truncate rounded-full border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 focus:border-orange-500 focus:outline-none"
              >
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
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
          <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-orange-600" />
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
            className={cn('rounded-full pl-9 font-mono', compact ? 'h-8 text-xs' : 'h-9 text-sm')}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size={compact ? 'sm' : 'md'}
          onClick={() => setCameraOpen(true)}
          title="Scan menggunakan kamera HP / webcam"
        >
          <Camera className="h-3.5 w-3.5 text-orange-600" />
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
