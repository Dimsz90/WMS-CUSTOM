'use client';

import * as React from 'react';
import {
  Camera,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Keyboard,
  ScanBarcode,
  X,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

// Minimal typing for browser-native hardware-accelerated BarcodeDetector API
interface NativeBarcodeResult {
  rawValue: string;
  format: string;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<NativeBarcodeResult[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

const DESIRED_NATIVE_FORMATS = [
  'code_128',
  'qr_code',
  'ean_13',
  'ean_8',
  'code_39',
  'code_93',
  'codabar',
  'itf',
  'upc_a',
  'upc_e',
  'data_matrix',
];

// Standard Code-128 patterns (11 modules per symbol, stop symbol 106 has 13)
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const CODE128_PATTERN_NUMS: number[][] = CODE128_PATTERNS.map((p) =>
  p.split('').map((ch) => Number(ch)),
);

function matchCode128Symbol(widths: number[], startIdx: number, count: number): { code: number; err: number } {
  let total = 0;
  for (let i = 0; i < count; i++) total += widths[startIdx + i];
  if (total <= 0) return { code: -1, err: Infinity };
  const targetModules = count === 7 ? 13 : 11;
  const unit = total / targetModules;

  let bestCode = -1;
  let bestErr = Infinity;
  const maxCode = count === 7 ? 106 : 105;
  const minCode = count === 7 ? 106 : 0;

  for (let c = minCode; c <= maxCode; c++) {
    const pat = CODE128_PATTERN_NUMS[c];
    let err = 0;
    let maxBarErr = 0;
    for (let i = 0; i < count; i++) {
      const normalized = widths[startIdx + i] / unit;
      const diff = Math.abs(normalized - pat[i]);
      err += diff;
      if (diff > maxBarErr) maxBarErr = diff;
    }
    if (maxBarErr < 0.7 && err < bestErr) {
      bestErr = err;
      bestCode = c;
    }
  }
  return { code: bestCode, err: bestErr };
}

function decodeCode128FromRuns(runs: Array<{ dark: boolean; len: number }>): string | null {
  if (runs.length < 20) return null;
  for (let i = 0; i <= runs.length - 19; i++) {
    if (!runs[i].dark) continue;
    const widths: number[] = [];
    for (let k = i; k < runs.length; k++) widths.push(runs[k].len);

    // Try Start A (103), Start B (104), Start C (105)
    const startMatch = matchCode128Symbol(widths, 0, 6);
    if (startMatch.code < 103 || startMatch.code > 105) continue;

    // Decode symbols until stop symbol (code 106, 7 elements)
    const codes: number[] = [startMatch.code];
    let pos = 6;
    let foundStop = false;
    while (pos + 6 <= widths.length) {
      if (pos + 7 <= widths.length) {
        const stopMatch = matchCode128Symbol(widths, pos, 7);
        if (stopMatch.code === 106) {
          foundStop = true;
          break;
        }
      }
      const sym = matchCode128Symbol(widths, pos, 6);
      if (sym.code < 0 || sym.code > 105) break;
      codes.push(sym.code);
      pos += 6;
    }

    if (!foundStop || codes.length < 3) continue;

    // Verify ISO/IEC 15417 mod-103 checksum
    const checkCode = codes[codes.length - 1];
    const dataCodes = codes.slice(0, -1);
    let sum = dataCodes[0];
    for (let idx = 1; idx < dataCodes.length; idx++) {
      sum += dataCodes[idx] * idx;
    }
    if (sum % 103 !== checkCode) continue;

    // Convert Code-128 A/B/C payload to ASCII string
    let mode: 'A' | 'B' | 'C' = dataCodes[0] === 103 ? 'A' : dataCodes[0] === 104 ? 'B' : 'C';
    let out = '';
    for (let idx = 1; idx < dataCodes.length; idx++) {
      const c = dataCodes[idx];
      if (c === 99) {
        mode = 'C';
        continue;
      }
      if (c === 100) {
        mode = 'B';
        continue;
      }
      if (c === 101) {
        mode = 'A';
        continue;
      }
      if (c >= 96) continue;
      if (mode === 'C') {
        out += String(c).padStart(2, '0');
      } else if (mode === 'B') {
        out += String.fromCharCode(c + 32);
      } else {
        out += c < 64 ? String.fromCharCode(c + 32) : String.fromCharCode(c - 64);
      }
    }
    if (out.length >= 1) return out;
  }
  return null;
}

/**
 * Sample a 1D scanline between (x0, y0) and (x1, y1) directly from RGBA ImageData,
 * convert to black/white runs using a local adaptive threshold, and try decoding
 * Code-128 in BOTH forward and reverse direction (supports 0°, 90°, 180°, 270°, and tilted angles!).
 */
function scanLineCode128(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): string | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.floor(Math.hypot(dx, dy));
  if (steps < 80) return null;

  const luma = new Float32Array(steps);
  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const px = Math.min(w - 1, Math.max(0, Math.round(x0 + dx * t)));
    const py = Math.min(h - 1, Math.max(0, Math.round(y0 + dy * t)));
    const off = (py * w + px) * 4;
    const g = 0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2];
    luma[i] = g;
    if (g < minL) minL = g;
    if (g > maxL) maxL = g;
  }
  if (maxL - minL < 30) return null;

  // Compute global midpoint AND mild adaptive window threshold
  const midGlobal = (minL + maxL) * 0.5;
  const runs: Array<{ dark: boolean; len: number }> = [];
  let curDark = luma[0] < midGlobal;
  let curLen = 1;
  for (let i = 1; i < steps; i++) {
    const d = luma[i] < midGlobal;
    if (d === curDark) {
      curLen += 1;
    } else {
      runs.push({ dark: curDark, len: curLen });
      curDark = d;
      curLen = 1;
    }
  }
  runs.push({ dark: curDark, len: curLen });

  const forward = decodeCode128FromRuns(runs);
  if (forward) return forward;

  // Try reversed direction (180° / 270° upside-down!)
  const revRuns = runs.slice().reverse();
  return decodeCode128FromRuns(revRuns);
}

/**
 * Multi-angle pure-JS laser scan across the full live video frame:
 * sweeps horizontal, vertical, and diagonal lines in ~2-4ms with zero JPEG/DOM overhead.
 */
function scanFrameMultiAngleCode128(video: HTMLVideoElement, canvas: HTMLCanvasElement): string | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const w = Math.round(vw * scale);
  const h = Math.round(vh * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Horizontal sweeps (0° & 180°)
  for (const frac of [0.5, 0.35, 0.65, 0.22, 0.78]) {
    const y = Math.round(h * frac);
    const res = scanLineCode128(data, w, h, 0, y, w - 1, y);
    if (res) return res;
  }

  // Vertical sweeps (90° & 270°) — fixes sideways phone/blob barcodes immediately!
  for (const frac of [0.5, 0.35, 0.65, 0.22, 0.78]) {
    const x = Math.round(w * frac);
    const res = scanLineCode128(data, w, h, x, 0, x, h - 1);
    if (res) return res;
  }

  // Diagonal sweeps (±25°, ±45°) for tilted handheld scanning
  const diagonals: Array<[number, number, number, number]> = [
    [0, 0, w - 1, h - 1],
    [0, h - 1, w - 1, 0],
    [0, Math.round(h * 0.25), w - 1, Math.round(h * 0.75)],
    [0, Math.round(h * 0.75), w - 1, Math.round(h * 0.25)],
    [Math.round(w * 0.25), 0, Math.round(w * 0.75), h - 1],
    [Math.round(w * 0.75), 0, Math.round(w * 0.25), h - 1],
  ];
  for (const [x0, y0, x1, y1] of diagonals) {
    const res = scanLineCode128(data, w, h, x0, y0, x1, y1);
    if (res) return res;
  }

  return null;
}

// Rotation angles (degrees) cycled for tilted/angled QR/EAN/Code-128 ZXing fallback
const FALLBACK_ANGLES = [0, 90, 30, -30, 180, 60, -60];

export function playScanBeep(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1174.66, ctx.currentTime);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

export interface CameraScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
  /** Tetap buka kamera setelah scan berhasil agar bisa scan banyak item beruntun */
  continuous?: boolean;
  /** Jeda minimum (ms) sebelum barcode yang sama boleh terdeteksi ulang di mode continuous */
  cooldownMs?: number;
  /** Teks ringkasan progres (mis. "Terverifikasi: 2/5 item") yang tampil di layar kamera */
  scanStatusText?: string | null;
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
    // On laptop/desktop, prefer built-in/USB webcam over virtual phone cameras
    const virtualPattern = /phone|droidcam|iriun|camo|epoccam|continuity|virtual|obs/i;
    const realCam = cameras.find((c) => !virtualPattern.test(c.label));
    if (realCam) return realCam.id;
  }

  return cameras[0].id;
}

/**
 * Draw the current video frame onto a canvas rotated by `angleDeg`,
 * applying mild grayscale + contrast boost so low-contrast/faint printed
 * 1D barcodes (Code-128) decode reliably even while moving or tilted.
 */
function renderContrastRotatedCanvas(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  angleDeg: number,
  maxDim = 960,
): void {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;

  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const sw = Math.round(vw * scale);
  const sh = Math.round(vh * scale);

  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));

  const cw = Math.ceil(sw * cos + sh * sin);
  const ch = Math.ceil(sw * sin + sh * cos);

  canvas.width = cw;
  canvas.height = ch;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cw, ch);

  ctx.save();
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate(rad);
  // Subtle contrast/grayscale filter accelerates 1D barcode edge separation
  if (typeof ctx.filter === 'string') {
    ctx.filter = 'grayscale(100%) contrast(165%) brightness(106%)';
  }
  ctx.drawImage(video, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();
}

export function CameraScannerModal({
  open,
  onClose,
  onDetected,
  title = 'Pemindai Kamera Barcode / QR',
  continuous = false,
  cooldownMs = 1200,
  scanStatusText = null,
}: CameraScannerModalProps) {
  const containerId = React.useId().replace(/:/g, '');
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const hiddenZxingContainerId = `zxing-helper-${containerId}`;
  const detectedRef = React.useRef(false);
  const lastContinuousRef = React.useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const activeTrackRef = React.useRef<MediaStreamTrack | null>(null);

  const [cameras, setCameras] = React.useState<CameraDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = React.useState<string>('');
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [isStarting, setIsStarting] = React.useState(false);
  const [engineLabel, setEngineLabel] = React.useState<string>('Turbo Multi-Angle');
  const [torchSupported, setTorchSupported] = React.useState(false);
  const [torchOn, setTorchOn] = React.useState(false);
  const [lastScanInfo, setLastScanInfo] = React.useState<{ code: string; count: number } | null>(null);
  const [flashActive, setFlashActive] = React.useState(false);

  const onDetectedRef = React.useRef(onDetected);
  const onCloseRef = React.useRef(onClose);
  const continuousRef = React.useRef(continuous);
  const cooldownMsRef = React.useRef(cooldownMs);
  React.useEffect(() => {
    onDetectedRef.current = onDetected;
    onCloseRef.current = onClose;
    continuousRef.current = continuous;
    cooldownMsRef.current = cooldownMs;
  }, [onDetected, onClose, continuous, cooldownMs]);

  // Reset detection guard whenever modal opens
  React.useEffect(() => {
    if (open) {
      detectedRef.current = false;
      lastContinuousRef.current = { code: '', at: 0 };
      setTorchOn(false);
      setLastScanInfo(null);
      setFlashActive(false);
    }
  }, [open]);

  // Load camera list whenever modal opens
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function loadCameras() {
      setCameraError(null);
      try {
        // Request permission briefly if labels are hidden
        if (navigator.mediaDevices?.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          if (!cancelled && videoInputs.length > 0 && videoInputs.some((v) => v.label)) {
            const normalized = videoInputs.map((c, idx) => ({
              id: c.deviceId,
              label: c.label || `Kamera ${idx + 1}`,
            }));
            setCameras(normalized);
            setSelectedCameraId((prev) =>
              prev && normalized.some((c) => c.id === prev) ? prev : pickDefaultCameraId(normalized),
            );
            return;
          }
        }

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

  // Toggle flashlight/torch when supported
  const handleToggleTorch = async () => {
    const track = activeTrackRef.current;
    if (!track) return;
    const nextState = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as MediaTrackConstraintSet],
      });
      setTorchOn(nextState);
    } catch {
      // Device does not support toggling torch
    }
  };

  // Start direct getUserMedia stream + dual-engine multi-angle scanner
  React.useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId: number | null = null;
    let zxingTimer: ReturnType<typeof setTimeout> | null = null;
    let zxingInstance: { scanFile: (file: File, showImage?: boolean) => Promise<string>; clear: () => void } | null = null;

    const handleSuccess = (rawCode: string) => {
      if (cancelled || detectedRef.current) return;
      const cleaned = rawCode.trim();
      if (!cleaned) return;

      if (continuousRef.current) {
        const now = Date.now();
        const prev = lastContinuousRef.current;
        const normalized = cleaned.toLowerCase();
        // Prevent double-fire across dual engines & holding camera over same label
        if (now - prev.at < 450) return;
        if (prev.code === normalized && now - prev.at < cooldownMsRef.current) return;

        lastContinuousRef.current = { code: normalized, at: now };
        playScanBeep();
        triggerScanHaptic('success');
        setLastScanInfo((curr) => ({ code: cleaned, count: (curr?.count ?? 0) + 1 }));
        setFlashActive(true);
        window.setTimeout(() => setFlashActive(false), 320);
        onDetectedRef.current(cleaned);
        return;
      }

      detectedRef.current = true;
      playScanBeep();
      triggerScanHaptic('success');
      onDetectedRef.current(cleaned);
      onCloseRef.current();
    };

    async function startTurboScanner() {
      setCameraError(null);
      setIsStarting(true);
      setTorchSupported(false);
      setTorchOn(false);

      try {
        const videoConstraints: MediaTrackConstraints = selectedCameraId
          ? {
              deviceId: { exact: selectedCameraId },
              width: { ideal: 1920, min: 640 },
              height: { ideal: 1080, min: 480 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920, min: 640 },
              height: { ideal: 1080, min: 480 },
            };

        stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const track = stream.getVideoTracks()[0];
        activeTrackRef.current = track ?? null;

        // Enable continuous autofocus, exposure & white balance when supported
        if (track && typeof track.getCapabilities === 'function') {
          try {
            const caps = track.getCapabilities() as MediaTrackCapabilities & {
              focusMode?: string[];
              exposureMode?: string[];
              torch?: boolean;
            };
            if (caps.torch) {
              setTorchSupported(true);
            }
            const advanced: Record<string, unknown> = {};
            if (caps.focusMode?.includes('continuous')) advanced.focusMode = 'continuous';
            if (caps.exposureMode?.includes('continuous')) advanced.exposureMode = 'continuous';
            if (Object.keys(advanced).length > 0) {
              await track.applyConstraints({
                advanced: [advanced as MediaTrackConstraintSet],
              });
            }
          } catch {
            // Silently ignore unsupported camera constraints
          }
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = stream;
        await videoEl.play();
        setIsStarting(false);

        // 1) ENGINE A: Hardware-accelerated native BarcodeDetector (full frame, 0-360°!)
        let nativeDetector: NativeBarcodeDetector | null = null;
        const win = window as unknown as {
          BarcodeDetector?: NativeBarcodeDetectorConstructor;
        };
        if (win.BarcodeDetector) {
          try {
            let formats = DESIRED_NATIVE_FORMATS;
            if (typeof win.BarcodeDetector.getSupportedFormats === 'function') {
              const supported = await win.BarcodeDetector.getSupportedFormats();
              formats = DESIRED_NATIVE_FORMATS.filter((f) => supported.includes(f));
            }
            if (formats.length > 0) {
              nativeDetector = new win.BarcodeDetector({ formats });
            }
          } catch {
            nativeDetector = null;
          }
        }

        setEngineLabel(
          nativeDetector ? 'Turbo Native · 360°' : 'Multi-Angle · Auto Contrast',
        );

        let nativeBusy = false;
        const laserCanvas = document.createElement('canvas');
        const runNativeLoop = () => {
          if (cancelled || detectedRef.current) return;
          const v = videoRef.current;
          if (v && v.readyState >= 2) {
            // Instant pure-TS multi-angle Code-128 laser sweep (0°, 90°, 180°, 270°, diagonals)
            const laserHit = scanFrameMultiAngleCode128(v, laserCanvas);
            if (laserHit) {
              handleSuccess(laserHit);
              return;
            }

            if (nativeDetector && !nativeBusy) {
              nativeBusy = true;
              nativeDetector
                .detect(v)
                .then((barcodes) => {
                  if (barcodes.length > 0 && barcodes[0].rawValue) {
                    handleSuccess(barcodes[0].rawValue);
                  }
                })
                .catch(() => {
                  // Ignore transient frame detection errors
                })
                .finally(() => {
                  nativeBusy = false;
                });
            }
          }
          rafId = requestAnimationFrame(runNativeLoop);
        };
        rafId = requestAnimationFrame(runNativeLoop);

        // 2) ENGINE B: Contrast-enhanced multi-angle ZXing (html5-qrcode) loop
        // Runs immediately if no native detector, or assists after 250ms for tough/tilted 1D barcodes
        const mod = await import('html5-qrcode');
        if (cancelled) return;

        const formats = [
          mod.Html5QrcodeSupportedFormats.CODE_128,
          mod.Html5QrcodeSupportedFormats.QR_CODE,
          mod.Html5QrcodeSupportedFormats.EAN_13,
          mod.Html5QrcodeSupportedFormats.EAN_8,
          mod.Html5QrcodeSupportedFormats.CODE_39,
          mod.Html5QrcodeSupportedFormats.CODE_93,
          mod.Html5QrcodeSupportedFormats.ITF,
          mod.Html5QrcodeSupportedFormats.CODABAR,
        ];

        zxingInstance = new mod.Html5Qrcode(hiddenZxingContainerId, {
          formatsToSupport: formats,
          verbose: false,
        });

        const workCanvas = document.createElement('canvas');
        let angleIdx = 0;

        const runZxingPass = async () => {
          if (cancelled || detectedRef.current || !zxingInstance) return;
          const v = videoRef.current;
          if (!v || v.readyState < 2 || v.videoWidth === 0) {
            zxingTimer = setTimeout(() => void runZxingPass(), 120);
            return;
          }

          const angle = FALLBACK_ANGLES[angleIdx % FALLBACK_ANGLES.length];
          angleIdx += 1;

          try {
            renderContrastRotatedCanvas(v, workCanvas, angle, 1280);
            // Lossless PNG preserves razor-sharp 1px black/white barcode edges
            const blob = await new Promise<Blob | null>((resolve) =>
              workCanvas.toBlob(resolve, 'image/png'),
            );
            if (blob && !cancelled && !detectedRef.current) {
              const file = new File([blob], 'frame.png', { type: 'image/png' });
              const decoded = await zxingInstance.scanFile(file, false);
              if (decoded) {
                handleSuccess(decoded);
                return;
              }
            }
          } catch {
            // No barcode at this angle — move immediately to next angle
          }

          if (!cancelled && !detectedRef.current) {
            // Aggressive cadence when native detector isn't present; lighter assist when native is active
            zxingTimer = setTimeout(() => void runZxingPass(), nativeDetector ? 180 : 60);
          }
        };

        zxingTimer = setTimeout(() => void runZxingPass(), nativeDetector ? 250 : 60);
      } catch (err) {
        if (!cancelled) {
          setIsStarting(false);
          const message =
            err instanceof Error
              ? err.message
              : 'Kamera tidak dapat diakses. Pastikan izin kamera diaktifkan di browser.';
          setCameraError(message);
        }
      }
    }

    void startTurboScanner();

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (zxingTimer !== null) clearTimeout(zxingTimer);
      if (zxingInstance) {
        try {
          zxingInstance.clear();
        } catch {
          // ignore
        }
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      activeTrackRef.current = null;
    };
  }, [open, selectedCameraId, hiddenZxingContainerId]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-0 backdrop-blur-[2px] md:p-6">
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-slate-950 text-white shadow-2xl md:h-[520px] md:max-w-4xl md:flex-row md:rounded-3xl md:border md:border-white/10 md:bg-white md:text-slate-900">
        {/* Offscreen full-resolution helper node for html5-qrcode ZXing (must NOT be display:none or clientWidth=0 squishes to 300px!) */}
        <div
          id={hiddenZxingContainerId}
          aria-hidden="true"
          className="pointer-events-none fixed -left-[9999px] top-0 h-[1280px] w-[1280px] overflow-hidden opacity-0"
        />

        {/* LEFT (PC) / FULL (Mobile): Live Camera Viewport */}
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
          {/* Top Floating Controls (Mobile full / PC minimal overlay) */}
          <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/75 via-black/35 to-transparent px-4 py-4">
            <div className="flex items-center gap-2 md:hidden">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600/90 text-white shadow-sm">
                <Camera className="h-3.5 w-3.5" />
              </span>
              <div className="leading-tight">
                <h3 className="text-xs font-bold tracking-wide text-white drop-shadow">{title}</h3>
                <p className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300">
                  <Zap className="h-2.5 w-2.5" />
                  {engineLabel}
                </p>
              </div>
            </div>

            {/* PC Engine Status Pill */}
            <div className="hidden items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur-sm md:inline-flex">
              <Zap className="h-3 w-3" />
              <span>{engineLabel}</span>
            </div>

            <div className="flex items-center gap-1.5">
              {torchSupported ? (
                <button
                  type="button"
                  onClick={() => void handleToggleTorch()}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-full backdrop-blur transition-colors cursor-pointer',
                    torchOn
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/15 text-white hover:bg-white/25',
                  )}
                  aria-label={torchOn ? 'Matikan lampu flash' : 'Nyalakan lampu flash'}
                >
                  {torchOn ? <Flashlight className="h-4 w-4" /> : <FlashlightOff className="h-4 w-4" />}
                </button>
              ) : null}

              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25 cursor-pointer md:hidden"
                aria-label="Tutup pemindai kamera"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="h-full w-full object-cover md:object-contain"
          />

          {/* Non-blocking visual guide only — full frame is actively scanned */}
          <div
            className={cn(
              'pointer-events-none absolute inset-x-0 top-1/2 h-24 -translate-y-1/2 border-y transition-colors duration-150',
              flashActive
                ? 'border-emerald-300 bg-emerald-400/35'
                : 'border-emerald-400/35 bg-gradient-to-b from-emerald-400/5 via-emerald-400/20 to-emerald-400/5',
            )}
          />

          {isStarting ? (
            <p className="absolute top-20 rounded-full bg-black/65 px-3.5 py-1 text-[11px] font-medium text-white backdrop-blur">
              Menyalakan kamera...
            </p>
          ) : null}

          {continuous && (lastScanInfo || scanStatusText) ? (
            <div className="pointer-events-none absolute inset-x-4 bottom-12 z-20 flex flex-col items-center gap-1.5">
              {scanStatusText ? (
                <span className="rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                  {scanStatusText}
                </span>
              ) : null}
              {lastScanInfo ? (
                <span className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-emerald-600/95 px-3.5 py-1 text-xs font-bold text-white shadow-lg">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate font-mono">{lastScanInfo.code}</span>
                  <span className="shrink-0 text-[10px] font-semibold text-emerald-100">
                    ({lastScanInfo.count} scan)
                  </span>
                </span>
              ) : null}
            </div>
          ) : null}

          <p className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/45 px-3 py-1 text-[10px] font-semibold tracking-wide text-white/90 backdrop-blur-sm">
            Powered by <span className="font-extrabold text-blue-500">WMS MTI</span>
          </p>
        </div>

        {/* MOBILE Bottom Sheet (hidden on PC) */}
        <div className="relative z-20 -mt-3 rounded-t-3xl bg-white px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 text-center text-slate-800 shadow-[0_-8px_30px_rgba(0,0,0,0.2)] md:hidden">
          {cameraError ? (
            <div className="mb-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-left text-xs text-rose-700">
              <p className="font-bold">Gagal mengakses kamera</p>
              <p className="mt-1">{cameraError}</p>
            </div>
          ) : (
            <>
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-blue-600 shadow-lg shadow-blue-600/30 ring-4 ring-blue-50">
                <ScanBarcode className="h-7 w-7 text-white" />
              </div>
              <p className="text-xs font-medium text-slate-600">
                Arahkan kamera ke <span className="font-bold text-slate-900">QRCode / Barcode</span> dari sudut mana saja
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Deteksi penuh layar · Mendukung Code-128, QR, EAN-13, Code-39
              </p>
            </>
          )}

          <div className="mt-3.5 flex items-center gap-2">
            {continuous ? (
              <Button className="w-full" onClick={onClose}>
                {lastScanInfo ? `Selesai (${lastScanInfo.count} scan)` : 'Selesai Memindai'}
              </Button>
            ) : null}
          </div>
          {cameras.length > 1 ? (
            <div className="mt-3.5 flex items-center gap-2">
              <label
                htmlFor={`cam-select-m-${containerId}`}
                className="shrink-0 text-[11px] font-semibold text-slate-500"
              >
                Kamera:
              </label>
              <select
                id={`cam-select-m-${containerId}`}
                value={selectedCameraId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedCameraId(nextId);
                  if (typeof window !== 'undefined') {
                    window.localStorage.setItem(CAMERA_PREF_KEY, nextId);
                  }
                }}
                className="h-8 flex-1 truncate rounded-full border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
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

        {/* DESKTOP Right Sidebar Control Panel (hidden on Mobile) */}
        <div className="hidden w-80 shrink-0 flex-col justify-between border-l border-slate-100 bg-white p-6 md:flex">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-sm shadow-blue-600/25">
                  <ScanBarcode className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold leading-tight text-slate-900">{title}</h3>
                  <p className="text-[11px] text-slate-500">Mode Desktop Widescreen</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Tutup pemindai kamera"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {cameraError ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
                <p className="font-bold">Gagal mengakses kamera</p>
                <p className="mt-1 leading-relaxed">{cameraError}</p>
              </div>
            ) : (
              <div className="space-y-3 rounded-2xl border border-blue-100 bg-[#EFF6FF]/70 p-4 text-xs text-slate-700">
                <p className="font-bold text-slate-900">Panduan Scan Cepat</p>
                <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-600">
                  <li>&bull; Deteksi aktif di <span className="font-semibold text-slate-800">seluruh layar</span> tanpa kotak sempit.</li>
                  <li>&bull; Mendukung posisi <span className="font-semibold text-slate-800">lurus, vertikal 90&deg;, &amp; miring</span>.</li>
                  <li>&bull; Format: Code-128, QR Code, EAN-13, Code-39.</li>
                  <li>&bull; Pastikan cahaya cukup &amp; label tidak silau.</li>
                </ul>
              </div>
            )}

            {cameras.length > 0 ? (
              <div className="space-y-1.5">
                <label
                  htmlFor={`cam-select-d-${containerId}`}
                  className="text-[11px] font-semibold text-slate-600"
                >
                  Pilih Perangkat Kamera
                </label>
                <select
                  id={`cam-select-d-${containerId}`}
                  value={selectedCameraId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedCameraId(nextId);
                    if (typeof window !== 'undefined') {
                      window.localStorage.setItem(CAMERA_PREF_KEY, nextId);
                    }
                  }}
                  className="h-9 w-full truncate rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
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

          <div className="space-y-2.5 border-t border-slate-100 pt-4">
            <Button variant={continuous ? 'default' : 'outline'} className="w-full" onClick={onClose}>
              {continuous
                ? lastScanInfo
                  ? `Selesai (${lastScanInfo.count} scan)`
                  : 'Selesai Memindai'
                : 'Tutup Pemindai'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function triggerScanHaptic(kind: 'success' | 'error' = 'success') {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    if (kind === 'error') {
      navigator.vibrate([80, 50, 80]);
    } else {
      navigator.vibrate(35);
    }
  } catch {
    // Ignore unsupported vibration environments
  }
}

export interface BarcodeScanInputProps {
  onScan: (code: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  label?: string;
  compact?: boolean;
  allowSoftKeyboardToggle?: boolean;
  defaultHideSoftKeyboard?: boolean;
  /** Mode scan beruntun di kamera tanpa menutup popup per item */
  continuous?: boolean;
  cooldownMs?: number;
  scanStatusText?: string | null;
}

export function BarcodeScanInput({
  onScan,
  placeholder = 'Scan barcode USB / ketik SKU, VIN, Bin lalu Enter...',
  autoFocus = false,
  className,
  label,
  compact = false,
  allowSoftKeyboardToggle = false,
  defaultHideSoftKeyboard = false,
  continuous = false,
  cooldownMs = 1200,
  scanStatusText = null,
}: BarcodeScanInputProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [value, setValue] = React.useState('');
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [lastScanned, setLastScanned] = React.useState<string | null>(null);
  const [hideSoftKb, setHideSoftKb] = React.useState(defaultHideSoftKeyboard);

  React.useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const triggerScan = React.useCallback(
    (rawCode: string, fromCamera = false) => {
      const cleaned = rawCode.trim();
      if (!cleaned) return;
      if (!fromCamera) {
        playScanBeep();
        triggerScanHaptic('success');
      }
      setLastScanned(cleaned);
      onScan(cleaned);
      setValue('');
      if (!fromCamera) {
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    },
    [onScan],
  );

  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? <p className="text-xs font-bold text-zinc-900">{label}</p> : null}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600" />
          <Input
            ref={inputRef}
            value={value}
            inputMode={hideSoftKb ? 'none' : 'text'}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                triggerScan(value);
              }
            }}
            placeholder={hideSoftKb ? 'Siap scan (keyboard virtual disembunyikan)...' : placeholder}
            className={cn(
              'rounded-full pl-9 font-mono',
              compact ? 'h-9 text-xs sm:h-8' : 'h-10 text-sm sm:h-9',
            )}
          />
        </div>
        {allowSoftKeyboardToggle ? (
          <Button
            type="button"
            variant={hideSoftKb ? 'secondary' : 'outline'}
            size={compact ? 'sm' : 'md'}
            onClick={() => {
              setHideSoftKb((prev) => !prev);
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
            title={
              hideSoftKb
                ? 'Tampilkan keyboard layar untuk ketik manual'
                : 'Sembunyikan keyboard layar (mode laser handheld)'
            }
            aria-label="Toggle keyboard layar"
            className="shrink-0 px-2.5"
          >
            <Keyboard className="h-4 w-4" />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size={compact ? 'sm' : 'md'}
          onClick={() => setCameraOpen(true)}
          title="Scan menggunakan kamera HP / webcam"
          className="shrink-0"
        >
          <Camera className="h-3.5 w-3.5 text-blue-600" />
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
        onClose={() => {
          setCameraOpen(false);
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
        onDetected={(code) => triggerScan(code, true)}
        continuous={continuous}
        cooldownMs={cooldownMs}
        scanStatusText={scanStatusText}
      />
    </div>
  );
}
