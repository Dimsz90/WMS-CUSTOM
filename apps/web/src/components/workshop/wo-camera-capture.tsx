'use client';

import * as React from 'react';
import { Camera, Check, Loader2, RefreshCw, RotateCcw, SwitchCamera, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface WoCameraCaptureModalProps {
  open: boolean;
  stage: 'BEFORE' | 'AFTER';
  woNumber: string;
  unitLabel?: string | null;
  capturedBy: string;
  isUploading?: boolean;
  onClose: () => void;
  onConfirm: (file: File, caption: string) => void;
}

function formatWatermarkTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${pad(date.getDate())} ${months[date.getMonth()]} ${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} WIB`;
}

export function WoCameraCaptureModal({
  open,
  stage,
  woNumber,
  unitLabel,
  capturedBy,
  isUploading = false,
  onClose,
  onConfirm,
}: WoCameraCaptureModalProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = React.useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [capturedUrl, setCapturedUrl] = React.useState<string | null>(null);
  const [capturedFile, setCapturedFile] = React.useState<File | null>(null);
  const [capturedStamp, setCapturedStamp] = React.useState<string>('');
  const [liveClock, setLiveClock] = React.useState<string>(() => formatWatermarkTimestamp(new Date()));

  const stopStream = React.useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = React.useCallback(async () => {
    stopStream();
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Browser atau perangkat ini tidak mendukung akses kamera langsung (HTTPS diperlukan).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraReady(true);
      }
    } catch {
      setCameraError(
        'Izin kamera ditolak atau kamera tidak tersedia. Foto dokumentasi wajib diambil langsung dari kamera.',
      );
    }
  }, [facingMode, stopStream]);

  React.useEffect(() => {
    if (!open) {
      stopStream();
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
      setCapturedUrl(null);
      setCapturedFile(null);
      return;
    }
    if (!capturedUrl) {
      void startCamera();
    }
    const timer = window.setInterval(() => {
      setLiveClock(formatWatermarkTimestamp(new Date()));
    }, 1000);
    return () => {
      window.clearInterval(timer);
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facingMode, capturedUrl]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const now = new Date();
    const stamp = formatWatermarkTimestamp(now);
    const width = video.videoWidth;
    const height = video.videoHeight;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Draw live video frame
    ctx.drawImage(video, 0, 0, width, height);

    // 2. Burn-in permanent anti-fraud watermark strip at bottom
    const barHeight = Math.max(88, Math.round(height * 0.13));
    const padX = Math.max(20, Math.round(width * 0.025));
    const baseFont = Math.max(18, Math.round(width * 0.022));
    const smallFont = Math.max(14, Math.round(width * 0.016));

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(0, height - barHeight, width, barHeight);

    // Stage pill accent stripe
    ctx.fillStyle = stage === 'BEFORE' ? '#F97316' : '#10B981';
    ctx.fillRect(0, height - barHeight, Math.max(8, Math.round(width * 0.008)), barHeight);

    // Line 1: Stage + WO Number + Unit
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${baseFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const headerLine = `[${stage}] ${woNumber}${unitLabel ? ` · ${unitLabel}` : ''}`;
    ctx.fillText(headerLine, padX, height - barHeight + Math.round(barHeight * 0.42));

    // Line 2: Auto Timestamp + Captured By
    ctx.fillStyle = '#FED7AA';
    ctx.font = `600 ${smallFont}px ui-sans-serif, system-ui, sans-serif`;
    const subLine = `${stamp}  |  Petugas: ${capturedBy}`;
    ctx.fillText(subLine, padX, height - barHeight + Math.round(barHeight * 0.78));

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const safeWo = woNumber.replace(/[^a-zA-Z0-9_-]/g, '');
        const fileName = `${stage}_${safeWo}_${now.getTime()}.jpg`;
        const file = new File([blob], fileName, { type: 'image/jpeg' });
        const preview = URL.createObjectURL(blob);
        stopStream();
        setCapturedStamp(stamp);
        setCapturedFile(file);
        setCapturedUrl(preview);
      },
      'image/jpeg',
      0.88,
    );
  };

  const handleRetake = () => {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    setCapturedUrl(null);
    setCapturedFile(null);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/90 p-3 sm:p-6">
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-slate-900 text-white shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-bold">
              <span
                className={`inline-block h-2.5 w-2.5 rounded-full ${
                  stage === 'BEFORE' ? 'bg-orange-500' : 'bg-emerald-500'
                }`}
              />
              Kamera Langsung · Foto {stage}
            </p>
            <p className="truncate font-mono text-[11px] text-slate-300">
              {woNumber}
              {unitLabel ? ` · ${unitLabel}` : ''} · {liveClock}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="rounded-full p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Viewport */}
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black min-h-[300px]">
          {capturedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={capturedUrl} alt={`Preview ${stage}`} className="max-h-[65vh] w-full object-contain" />
          ) : cameraError ? (
            <div className="max-w-sm space-y-3 p-6 text-center">
              <Camera className="mx-auto h-10 w-10 text-rose-400" />
              <p className="text-xs leading-relaxed text-slate-300">{cameraError}</p>
              <Button type="button" size="sm" variant="outline" onClick={() => void startCamera()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Coba Aktifkan Kamera Lagi
              </Button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="max-h-[65vh] w-full object-contain"
              />
              {!cameraReady ? (
                <div className="absolute inset-0 flex items-center justify-center bg-black/70">
                  <Loader2 className="h-7 w-7 animate-spin text-orange-400" />
                </div>
              ) : (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/70 px-3 py-2 text-[11px]">
                  <p className="font-mono font-bold text-white">
                    [{stage}] {woNumber}
                    {unitLabel ? ` · ${unitLabel}` : ''}
                  </p>
                  <p className="text-orange-200">
                    {liveClock} · Petugas: {capturedBy}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-slate-900 px-4 py-3">
          {capturedUrl && capturedFile ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRetake}
                disabled={isUploading}
                className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
                Ambil Ulang
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isUploading}
                onClick={() =>
                  onConfirm(capturedFile, `[${stage}] ${woNumber} · ${capturedStamp}`)
                }
              >
                {isUploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                Simpan Foto {stage}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                <SwitchCamera className="h-4 w-4" />
                {facingMode === 'environment' ? 'Kamera Belakang' : 'Kamera Depan'}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!cameraReady}
                onClick={handleCapture}
              >
                <Camera className="h-4 w-4" />
                Ambil Foto
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
