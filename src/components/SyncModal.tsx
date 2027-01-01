import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Camera,
  Check,
  Copy,
  FileJson,
  FlipHorizontal2,
  ImageUp,
  Maximize2,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  WifiOff,
  X,
} from 'lucide-react';
import { buildBackupBundle } from '../lib/backup';
import { computeImportDiff } from '../lib/diffEngine';
import { isPlainObject, MAX_SYNC_BUNDLE_BYTES, safeJsonParse } from '../lib/safeData';
import {
  decodeTextCodeToBundle,
  encodeBundleToQrFrames,
  encodeBundleToTextCode,
  QrFrameAssembler,
  type QrFrameStatus,
  type QrStreamEncoded,
} from '../lib/qrStreamSync';
import { createLocalWebRTCSession, type LocalWebRTCSession } from '../lib/webrtcSync';
import type {
  AppMeta,
  AppSettings,
  ImportDiffSummary,
  Machine,
  PartOverride,
  SavedDimensionRef,
  SparePart,
  SyncBundle,
} from '../types';
import { IconBtn } from './IconBtn';

interface SyncModalProps {
  open: boolean;
  parts: SparePart[];
  machines: Machine[];
  dimensionRefs: SavedDimensionRef[];
  partOverrides?: PartOverride[];
  settings: AppSettings;
  meta: AppMeta;
  onClose: () => void;
  onApplySyncDiff: (
    summary: ImportDiffSummary,
    settings?: Partial<AppSettings>,
    incomingOverrides?: PartOverride[],
  ) => Promise<void>;
}

const INITIAL_QR_RX: QrFrameStatus = {
  accepted: false,
  isNew: false,
  sessionChanged: false,
  sessionId: null,
  received: 0,
  total: 0,
  missingIndices: [],
  percent: 0,
  complete: false,
};

function scanVideoForQr(
  vid: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): { data: string; wasMirrored: boolean } | null {
  const w = vid.videoWidth;
  const h = vid.videoHeight;
  if (!w || !h) return null;
  canvas.width = w;
  canvas.height = h;

  // First pass: normal orientation
  ctx.drawImage(vid, 0, 0, w, h);
  let img = ctx.getImageData(0, 0, w, h);
  let code = jsQR(img.data, img.width, img.height);
  if (code?.data) return { data: code.data, wasMirrored: false };

  // Second pass: horizontally flipped fallback for mirrored PC webcams
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(vid, 0, 0, w, h);
  ctx.restore();
  img = ctx.getImageData(0, 0, w, h);
  code = jsQR(img.data, img.width, img.height);
  if (code?.data) return { data: code.data, wasMirrored: true };

  return null;
}

async function decodeQrFromImageFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File gambar tidak dapat dibaca.'));
      el.src = objectUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Gagal memproses gambar QR.');
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const code = jsQR(data.data, data.width, data.height);
    if (!code?.data) {
      throw new Error('Kode QR tidak ditemukan pada gambar tersebut. Coba gambar yang lebih jelas/terang.');
    }
    return code.data;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const SyncModal: React.FC<SyncModalProps> = ({
  open,
  parts,
  machines,
  dimensionRefs,
  partOverrides = [],
  settings,
  meta,
  onClose,
  onApplySyncDiff,
}) => {
  const [tab, setTab] = useState<'qr1way' | 'webrtc' | 'json'>('qr1way');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('Pilih peran perangkat untuk mulai sinkronisasi lokal tanpa internet.');

  // 1-Way QR / Text Code Sync state (no Answer code required)
  const [qrMode, setQrMode] = useState<'send' | 'receive'>('send');
  const [qrChunkSize, setQrChunkSize] = useState<number>(700);
  const [qrFps, setQrFps] = useState<number>(2);
  const [qrEncoded, setQrEncoded] = useState<QrStreamEncoded | null>(null);
  const [qrTextCode, setQrTextCode] = useState('');
  const [qrFrameIdx, setQrFrameIdx] = useState(0);
  const [qrPlaying, setQrPlaying] = useState(true);
  const [qrStreamImg, setQrStreamImg] = useState('');
  const [qrTextCopied, setQrTextCopied] = useState(false);
  const [qrPasteInput, setQrPasteInput] = useState('');
  const [qrRxStatus, setQrRxStatus] = useState<QrFrameStatus>(INITIAL_QR_RX);
  const [autoFlippedNote, setAutoFlippedNote] = useState(false);
  const assemblerRef = useRef<QrFrameAssembler>(new QrFrameAssembler());

  // WebRTC LAN state
  const [role, setRole] = useState<'host' | 'join' | null>(null);
  const [myToken, setMyToken] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [peerToken, setPeerToken] = useState('');
  const [connected, setConnected] = useState(false);
  const [txProgress, setTxProgress] = useState(0);
  const [rxProgress, setRxProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [qrZoom, setQrZoom] = useState<{ url: string; title: string; subtitle?: string } | null>(null);

  // Incoming diff review
  const [incomingBundle, setIncomingBundle] = useState<SyncBundle | null>(null);
  const [syncMode, setSyncMode] = useState<'update' | 'replace'>('update');
  const [diffSummary, setDiffSummary] = useState<ImportDiffSummary | null>(null);

  // Camera scanner (strictly user-triggered, never on mount) + mirror toggle for PC webcam
  const [scanningTarget, setScanningTarget] = useState<'qr1way' | 'webrtc' | null>(null);
  const [videoMirrored, setVideoMirrored] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number>(0);
  const isOpenRef = useRef<boolean>(open);
  const cameraReqIdRef = useRef<number>(0);

  const sessionRef = useRef<LocalWebRTCSession | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const qrImageInputRef = useRef<HTMLInputElement | null>(null);
  const qrImageTargetRef = useRef<'qr1way' | 'webrtc'>('webrtc');

  const stopCamera = () => {
    cameraReqIdRef.current += 1;
    window.clearInterval(scanTimerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScanningTarget(null);
  };

  useEffect(() => {
    isOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      sessionRef.current?.close();
      sessionRef.current = null;
      assemblerRef.current.reset();
      setQrRxStatus(INITIAL_QR_RX);
      setQrEncoded(null);
      setQrTextCode('');
      setQrStreamImg('');
      setQrFrameIdx(0);
      setQrPasteInput('');
      setAutoFlippedNote(false);
      setRole(null);
      setConnected(false);
      setMyToken('');
      setQrDataUrl('');
      setPeerToken('');
      setIncomingBundle(null);
      setDiffSummary(null);
      setTxProgress(0);
      setRxProgress(0);
      setError('');
    }
    return () => {
      stopCamera();
    };
  }, [open]);

  // Stop camera if switching tabs or QR mode
  useEffect(() => {
    if (scanningTarget && ((tab === 'qr1way' && scanningTarget !== 'qr1way') || (tab === 'webrtc' && scanningTarget !== 'webrtc') || tab === 'json')) {
      stopCamera();
    }
    if (tab === 'qr1way' && qrMode === 'send' && scanningTarget === 'qr1way') {
      stopCamera();
    }
  }, [tab, qrMode, scanningTarget]);

  // Animate 1-way QR stream frames
  useEffect(() => {
    if (!open || tab !== 'qr1way' || qrMode !== 'send' || !qrEncoded || qrEncoded.frames.length <= 1 || !qrPlaying) {
      return;
    }
    const intervalMs = Math.max(120, Math.round(1000 / Math.max(1, qrFps)));
    const timer = window.setInterval(() => {
      setQrFrameIdx((prev) => (prev + 1) % qrEncoded.frames.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [open, tab, qrMode, qrEncoded, qrPlaying, qrFps]);

  // Render current 1-way QR frame image offline
  useEffect(() => {
    if (!qrEncoded || qrEncoded.frames.length === 0) {
      setQrStreamImg('');
      return;
    }
    const safeIdx = Math.min(qrFrameIdx, qrEncoded.frames.length - 1);
    const frameStr = qrEncoded.frames[safeIdx];
    let cancelled = false;
    QRCode.toDataURL(frameStr, { width: 340, margin: 4, errorCorrectionLevel: 'L' })
      .then((url) => {
        if (!cancelled) setQrStreamImg(url);
      })
      .catch(() => {
        if (!cancelled) setQrStreamImg('');
      });
    return () => {
      cancelled = true;
    };
  }, [qrEncoded, qrFrameIdx]);

  // Render QR code offline for WebRTC SDP token (large sharp image + spec-compliant margin 4)
  useEffect(() => {
    if (!myToken || myToken.length > 2600) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    const ecLevel = myToken.length <= 260 ? 'M' : 'L';
    QRCode.toDataURL(myToken, { width: 340, margin: 4, errorCorrectionLevel: ecLevel })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [myToken]);

  // Recompute diff when mode or incoming bundle changes
  useEffect(() => {
    if (!incomingBundle) {
      setDiffSummary(null);
      return;
    }
    setDiffSummary(
      computeImportDiff({
        mode: syncMode,
        sourceLabel: incomingBundle.sourceLabel || 'Perangkat Pasangan',
        currentParts: parts,
        incomingParts: incomingBundle.parts,
        currentMachines: machines,
        incomingMachines: incomingBundle.machines,
        currentDimRefs: dimensionRefs,
        incomingDimRefs: incomingBundle.dimensionRefs || [],
        partOverrides: incomingBundle.partOverrides || partOverrides,
      }),
    );
  }, [incomingBundle, syncMode, parts, machines, dimensionRefs, partOverrides]);

  if (!open) return null;

  const buildBundle = (): SyncBundle =>
    buildBackupBundle({
      sourceLabel: `GudangPart (${navigator.platform || 'Perangkat'})`,
      parts,
      machines,
      dimensionRefs,
      partOverrides,
      settings: {
        colorRules: settings.colorRules,
        warehouseLayout: settings.warehouseLayout,
        dimensionTypes: settings.dimensionTypes,
        searchSynonyms: settings.searchSynonyms,
        customLocationRules: settings.customLocationRules,
      },
      meta,
    });

  const handleGenerateQrStream = (chunkSizeOverride?: number) => {
    setError('');
    try {
      const size = chunkSizeOverride ?? qrChunkSize;
      const bundle = buildBundle();
      const encoded = encodeBundleToQrFrames(bundle, size);
      setQrEncoded(encoded);
      setQrFrameIdx(0);
      setQrPlaying(true);
      setQrTextCode(encodeBundleToTextCode(bundle));
      setStatus(`Paket QR siap (${encoded.frames.length} frame · sesi ${encoded.sessionId}).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat paket QR 1-arah.');
    }
  };

  const handleCopyTextCode = async () => {
    if (!qrTextCode) return;
    try {
      await navigator.clipboard.writeText(qrTextCode);
      setQrTextCopied(true);
      setTimeout(() => setQrTextCopied(false), 1800);
    } catch {
      setError('Gagal menyalin otomatis. Salin manual dari kotak teks kode paket.');
    }
  };

  const handleDecodePastedCode = () => {
    setError('');
    try {
      const bundle = decodeTextCodeToBundle(qrPasteInput);
      setIncomingBundle(bundle);
      setStatus('Kode paket berhasil dibaca. Tinjau perbedaan sebelum menerapkan.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kode paket tidak valid.');
    }
  };

  const handleResetQrRx = () => {
    assemblerRef.current.reset();
    setQrRxStatus(INITIAL_QR_RX);
    setAutoFlippedNote(false);
    setError('');
  };

  const startCameraScan = async (target: 'qr1way' | 'webrtc') => {
    setError('');
    setAutoFlippedNote(false);
    const reqId = ++cameraReqIdRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      // If modal closed or scan cancelled while awaiting permission, immediately stop camera tracks
      if (!isOpenRef.current || reqId !== cameraReqIdRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setScanningTarget(target);
      setTimeout(() => {
        if (!isOpenRef.current || reqId !== cameraReqIdRef.current || !streamRef.current) return;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        scanTimerRef.current = window.setInterval(() => {
          const vid = videoRef.current;
          if (!vid || !ctx || vid.readyState < 2) return;
          const result = scanVideoForQr(vid, canvas, ctx);
          if (!result) return;

          if (result.wasMirrored) {
            setAutoFlippedNote(true);
          }

          if (target === 'webrtc') {
            if (result.data.startsWith('GP2:') || result.data.startsWith('GP1:')) {
              setPeerToken(result.data);
              stopCamera();
              setStatus('Kode QR berhasil dipindai.');
            }
            return;
          }

          // target === 'qr1way'
          if (result.data.startsWith('GPQ1:')) {
            const st = assemblerRef.current.addFrame(result.data);
            setQrRxStatus(st);
            if (st.error) {
              setError(st.error);
              return;
            }
            setError('');
            if (st.complete && st.bundle) {
              setIncomingBundle(st.bundle);
              stopCamera();
              setStatus('Seluruh frame QR berhasil diterima! Tinjau perbedaan sebelum menerapkan.');
            }
          } else if (result.data.startsWith('GPB1:')) {
            try {
              const bundle = decodeTextCodeToBundle(result.data);
              setIncomingBundle(bundle);
              stopCamera();
              setStatus('Kode paket QR berhasil dibaca! Tinjau perbedaan sebelum menerapkan.');
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Kode QR tidak valid.');
            }
          }
        }, 160);
      }, 150);
    } catch {
      setError('Tidak dapat mengakses kamera (pastikan izin kamera & HTTPS aktif). Gunakan upload gambar QR atau salin-tempel kode.');
    }
  };

  const handleUploadQrImage = async (file: File | null) => {
    if (!file) return;
    setError('');
    try {
      const data = await decodeQrFromImageFile(file);
      const target = qrImageTargetRef.current;
      if (target === 'webrtc') {
        if (data.startsWith('GP2:') || data.startsWith('GP1:')) {
          setPeerToken(data);
          stopCamera();
          setStatus('Kode pairing berhasil dibaca dari gambar QR.');
        } else {
          setError('QR pada gambar bukan kode pairing P2P (harus diawali GP2: atau GP1:).');
        }
        return;
      }
      if (data.startsWith('GPQ1:')) {
        const st = assemblerRef.current.addFrame(data);
        setQrRxStatus(st);
        if (st.error) {
          setError(st.error);
          return;
        }
        if (st.complete && st.bundle) {
          setIncomingBundle(st.bundle);
          stopCamera();
          setStatus('Seluruh frame QR berhasil diterima! Tinjau perbedaan sebelum menerapkan.');
        }
      } else if (data.startsWith('GPB1:')) {
        const bundle = decodeTextCodeToBundle(data);
        setIncomingBundle(bundle);
        stopCamera();
        setStatus('Kode paket QR berhasil dibaca dari gambar! Tinjau perbedaan sebelum menerapkan.');
      } else {
        setError('QR pada gambar bukan kode sinkronisasi GudangPart (GPQ1:/GPB1:).');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membaca gambar QR.');
    }
  };

  // WebRTC handlers
  const ensureSession = () => {
    if (sessionRef.current) return sessionRef.current;
    const s = createLocalWebRTCSession({
      onStatus: setStatus,
      onChannelOpen: () => setConnected(true),
      onReceiveProgress: setRxProgress,
      onReceiveBundle: (bundle) => {
        setIncomingBundle(bundle);
        setStatus('Data pasangan diterima. Tinjau perbedaan sebelum menerapkan.');
      },
      onError: setError,
    });
    sessionRef.current = s;
    return s;
  };

  const startHost = async () => {
    setError('');
    setRole('host');
    try {
      const s = ensureSession();
      const offer = await s.createOfferToken();
      setMyToken(offer);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memulai Offer P2P.');
    }
  };

  const handleAcceptAnswer = async () => {
    setError('');
    try {
      await ensureSession().acceptAnswerToken(peerToken);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kode Answer tidak valid.');
    }
  };

  const handleAcceptOffer = async () => {
    setError('');
    try {
      const answer = await ensureSession().acceptOfferAndCreateAnswer(peerToken);
      setMyToken(answer);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kode Offer tidak valid.');
    }
  };

  const handleSendMyData = async () => {
    setError('');
    setTxProgress(1);
    try {
      await ensureSession().sendBundle(buildBundle(), setTxProgress);
      setStatus('Data berhasil dikirim 1 arah ke perangkat pasangan!');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengirim data.');
    }
  };

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(myToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Salin manual dari kotak teks.');
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(buildBundle())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GudangPart_Sync_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  };

  const handleImportJson = async (file: File | null) => {
    if (!file) return;
    setError('');
    try {
      if (file.size > MAX_SYNC_BUNDLE_BYTES) {
        throw new Error('Ukuran file sync melebihi batas aman (maks. 50 MB).');
      }
      const txt = await file.text();
      const parsed = safeJsonParse<Partial<SyncBundle> | null>(txt);
      if (
        !isPlainObject(parsed) ||
        !Array.isArray(parsed.parts) ||
        !Array.isArray(parsed.machines) ||
        !parsed.parts.every(isPlainObject) ||
        !parsed.machines.every(isPlainObject)
      ) {
        throw new Error('Format file sync JSON tidak valid.');
      }
      setIncomingBundle({
        version: typeof parsed.version === 'number' ? parsed.version : 2,
        exportedAt:
          typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
        sourceLabel: typeof parsed.sourceLabel === 'string' ? parsed.sourceLabel : file.name,
        parts: parsed.parts,
        machines: parsed.machines,
        dimensionRefs: Array.isArray(parsed.dimensionRefs) ? parsed.dimensionRefs : [],
        partOverrides: Array.isArray(parsed.partOverrides) ? parsed.partOverrides : [],
        settings: parsed.settings,
        meta: parsed.meta,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membaca file JSON.');
    }
  };

  const confirmApply = async () => {
    if (!diffSummary) return;
    setError('');
    try {
      await onApplySyncDiff(diffSummary, incomingBundle?.settings, incomingBundle?.partOverrides);
      setIncomingBundle(null);
      handleResetQrRx();
      setStatus('Sinkronisasi berhasil diterapkan ke perangkat ini.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan data sinkronisasi.');
    }
  };

  const formatKb = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sinkronisasi Offline HP dan PC"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-xs sm:p-3"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800 sm:px-5 sm:py-3">
          <div className="flex min-w-0 items-center gap-3">
            <h2 className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Sinkronisasi Offline HP ↔ PC
            </h2>
            <span className="hidden items-center gap-1 text-[11px] text-slate-500 sm:inline-flex">
              <WifiOff className="h-3.5 w-3.5" /> 100% Tanpa Internet
            </span>
          </div>
          <IconBtn size="sm" tooltip="Tutup" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconBtn>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-3.5 text-xs sm:p-5">
          {/* Tabs */}
          <div className="flex flex-wrap gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('qr1way')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium cursor-pointer ${
                tab === 'qr1way'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              QR 1-Arah (Tanpa Answer)
            </button>
            <button
              type="button"
              onClick={() => setTab('webrtc')}
              className={`rounded px-3 py-1.5 font-medium cursor-pointer ${
                tab === 'webrtc'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              P2P WebRTC Lokal
            </button>
            <button
              type="button"
              onClick={() => setTab('json')}
              className={`rounded px-3 py-1.5 font-medium cursor-pointer ${
                tab === 'json'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              File Sinkron (.json)
            </button>
          </div>

          {error && (
            <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
              {error}
            </div>
          )}

          {/* TAB 1: 1-WAY QR STREAM / TEXT CODE (NO ANSWER) */}
          {tab === 'qr1way' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                <span>
                  Cukup perangkat sumber menampilkan <strong>QR 1-Arah</strong> (atau Salin Kode Paket), lalu perangkat tujuan memindai tanpa perlu kode Answer balasan.
                </span>
                <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setQrMode('send')}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      qrMode === 'send'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Kirim (Tampilkan QR)
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrMode('receive')}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      qrMode === 'receive'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Terima (Scan / Tempel)
                  </button>
                </div>
              </div>

              {qrMode === 'send' ? (
                <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Buat QR & Kode Paket 1-Arah
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Berisi <strong className="font-mono tabular-nums">{parts.length}</strong> part,{' '}
                        <strong className="font-mono tabular-nums">{machines.length}</strong> mesin, dan{' '}
                        <strong className="font-mono tabular-nums">{dimensionRefs.length}</strong> referensi dimensi.
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                        Ukuran/QR:
                        <select
                          value={qrChunkSize}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            setQrChunkSize(next);
                            if (qrEncoded) handleGenerateQrStream(next);
                          }}
                          className="h-8 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value={500}>500 (Mudah discan)</option>
                          <option value={700}>700 (Standar)</option>
                          <option value={1100}>1100 (Lebih sedikit frame)</option>
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleGenerateQrStream()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3 font-medium text-white hover:bg-blue-700 cursor-pointer"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        {qrEncoded ? 'Buat Ulang QR' : 'Buat QR 1-Arah'}
                      </button>
                    </div>
                  </div>

                  <p className="rounded border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    Catatan kapasitas: untuk data sangat besar (10.000–20.000+ part), QR animasi membutuhkan banyak frame sehingga lebih cepat memakai <strong>P2P WebRTC Lokal</strong> atau <strong>File Sinkron (.json)</strong>. Untuk pengiriman cepat tanpa Answer atau salin-tempel teks, fitur ini langsung siap dipakai.
                  </p>

                  {qrEncoded && qrEncoded.frames.length > 60 && (
                    <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                      Paket menghasilkan <strong>{qrEncoded.frames.length} frame QR</strong> (cukup banyak untuk dipindai kamera). Disarankan memakai tab <strong>P2P WebRTC Lokal</strong> atau <strong>File Sinkron (.json)</strong> agar lebih cepat.
                    </div>
                  )}

                  {qrEncoded && (
                    <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-[auto_1fr]">
                      {/* Animated QR */}
                      <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                        <div className="flex h-[240px] w-full max-w-[240px] items-center justify-center rounded bg-white p-2">
                          {qrStreamImg ? (
                            <img
                              src={qrStreamImg}
                              alt={`QR Frame ${qrFrameIdx + 1} dari ${qrEncoded.frames.length}`}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <span className="text-[11px] text-slate-500">Membuat QR...</span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                          Frame {Math.min(qrFrameIdx + 1, qrEncoded.frames.length)} / {qrEncoded.frames.length} · Sesi {qrEncoded.sessionId}
                        </div>
                        {qrEncoded.frames.length > 1 && (
                          <div className="w-full space-y-2">
                            <input
                              type="range"
                              min={0}
                              max={qrEncoded.frames.length - 1}
                              value={Math.min(qrFrameIdx, qrEncoded.frames.length - 1)}
                              onChange={(e) => {
                                setQrPlaying(false);
                                setQrFrameIdx(Number(e.target.value));
                              }}
                              className="w-full cursor-pointer accent-blue-600"
                              aria-label="Pilih frame QR"
                            />
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setQrPlaying((p) => !p)}
                                className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                              >
                                {qrPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                                {qrPlaying ? 'Jeda' : 'Putar'}
                              </button>
                              <select
                                value={qrFps}
                                onChange={(e) => setQrFps(Number(e.target.value))}
                                className="h-7 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                                aria-label="Kecepatan FPS QR"
                              >
                                <option value={1}>1 FPS</option>
                                <option value={2}>2 FPS</option>
                                <option value={4}>4 FPS</option>
                                <option value={6}>6 FPS</option>
                              </select>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Copyable GPB1 text code */}
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            Kode Paket (Salin / Tempel Langsung)
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyTextCode}
                            className="inline-flex h-7 items-center gap-1 rounded bg-slate-100 px-2.5 text-[11px] font-medium hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            {qrTextCopied ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {qrTextCopied ? 'Disalin' : 'Salin Kode Paket'}
                          </button>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Ukuran terkompresi: {formatKb(qrEncoded.compressedBytes)} ({qrEncoded.base64Length} karakter Base64)
                        </div>
                        <textarea
                          readOnly
                          rows={7}
                          value={qrTextCode}
                          className="w-full flex-1 rounded border border-slate-300 bg-slate-50 p-2 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Camera Scanner with out-of-order reassembly & mirror toggle */}
                  <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        Scan QR Berurutan / Acak
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            qrImageTargetRef.current = 'qr1way';
                            qrImageInputRef.current?.click();
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                        >
                          <ImageUp className="h-3 w-3" />
                          Gambar
                        </button>
                        <button
                          type="button"
                          onClick={scanningTarget === 'qr1way' ? stopCamera : () => startCameraScan('qr1way')}
                          className="inline-flex h-7 items-center gap-1 rounded bg-blue-600 px-2.5 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
                        >
                          <Camera className="h-3 w-3" />
                          {scanningTarget === 'qr1way' ? 'Tutup' : 'Kamera'}
                        </button>
                      </div>
                    </div>

                    <label className="mb-2 inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={videoMirrored}
                        onChange={(e) => setVideoMirrored(e.target.checked)}
                        className="rounded border-slate-300 accent-blue-600"
                      />
                      <FlipHorizontal2 className="h-3.5 w-3.5 text-slate-500" />
                      Mirror Kamera (untuk webcam PC)
                    </label>

                    {scanningTarget === 'qr1way' && (
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        className={`mb-2 h-48 w-full rounded bg-black object-cover ${
                          videoMirrored ? 'scale-x-[-1]' : ''
                        }`}
                      />
                    )}

                    {autoFlippedNote && (
                      <div className="mb-2 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                        QR terdeteksi dalam kondisi ter-mirror & otomatis dibaca dengan benar.
                      </div>
                    )}

                    {/* Progress bar */}
                    <div className="space-y-1.5 rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                          Progres: {qrRxStatus.received} / {qrRxStatus.total || '?'} ({qrRxStatus.percent}%)
                        </span>
                        {qrRxStatus.total > 0 && (
                          <button
                            type="button"
                            onClick={handleResetQrRx}
                            className="inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" /> Reset
                          </button>
                        )}
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full bg-blue-600 transition-all"
                          style={{ width: `${qrRxStatus.percent}%` }}
                        />
                      </div>
                      {qrRxStatus.sessionId && (
                        <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                          Sesi: {qrRxStatus.sessionId}
                          {qrRxStatus.missingIndices.length > 0 && (
                            <>
                              {' '}· Kurang frame:{' '}
                              {qrRxStatus.missingIndices.slice(0, 12).join(', ')}
                              {qrRxStatus.missingIndices.length > 12 ? ` (+${qrRxStatus.missingIndices.length - 12} lagi)` : ''}
                            </>
                          )}
                        </div>
                      )}
                      {qrRxStatus.total === 0 && (
                        <div className="text-[10px] text-slate-500">
                          Arahkan kamera ke QR animasi dari perangkat sumber. Frame dapat terbaca dalam urutan acak.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Paste GPB1 text code */}
                  <div className="flex flex-col rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                    <div className="mb-2 font-semibold text-slate-800 dark:text-slate-200">
                      Tempel Kode Paket (GPB1:...)
                    </div>
                    <textarea
                      rows={6}
                      value={qrPasteInput}
                      onChange={(e) => setQrPasteInput(e.target.value)}
                      placeholder="Tempel kode paket GPB1:... yang disalin dari perangkat sumber"
                      className="w-full flex-1 rounded border border-slate-300 bg-white p-2 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      disabled={!qrPasteInput.trim()}
                      onClick={handleDecodePastedCode}
                      className="mt-2 h-9 w-full rounded-md bg-blue-600 font-medium text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer"
                    >
                      Baca Kode Paket
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: WEBRTC P2P LOCAL */}
          {tab === 'webrtc' && (
            <div className="space-y-4">
              <div className="rounded-md bg-slate-50 px-3 py-2 text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                <strong>Status:</strong> {status} · Pastikan HP & PC terhubung ke satu Wi-Fi atau hotspot yang sama (tidak perlu kuota internet).
              </div>

              {!role && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={startHost}
                    className="rounded-lg border border-slate-300 p-4 text-left hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:hover:border-blue-500 dark:hover:bg-blue-950/20 cursor-pointer"
                  >
                    <div className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      1. Mulai Pairing (Buat Offer)
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Biasanya dilakukan di PC untuk menampilkan QR/kode pairing.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRole('join');
                      setStatus('Tempel atau pindai kode/QR Offer dari perangkat pertama.');
                    }}
                    className="rounded-lg border border-slate-300 p-4 text-left hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:hover:border-blue-500 dark:hover:bg-blue-950/20 cursor-pointer"
                  >
                    <div className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      2. Gabung Pairing (Scan Offer)
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Biasanya dilakukan di HP untuk memindai QR Offer lalu membalas Answer.
                    </p>
                  </button>
                </div>
              )}

              {role && !connected && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* My generated token & QR */}
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="mb-2 flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
                      <span>{role === 'host' ? 'Kode Offer Perangkat Ini' : 'Kode Answer Balasan'}</span>
                      {myToken && (
                        <button
                          type="button"
                          onClick={copyToken}
                          className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-[11px] hover:bg-slate-200 dark:bg-slate-800 cursor-pointer"
                        >
                          {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                          {copied ? 'Disalin' : 'Salin'}
                        </button>
                      )}
                    </div>
                    {qrDataUrl && (
                      <div className="mb-2 flex flex-col items-center gap-1.5 rounded bg-white p-3">
                        <button
                          type="button"
                          onClick={() =>
                            setQrZoom({
                              url: qrDataUrl,
                              title: role === 'host' ? 'QR Offer Pairing Lokal' : 'QR Answer Balasan',
                              subtitle: `${myToken.startsWith('GP2:') ? 'Format ringkas' : 'Format lama'} · ${myToken.length} karakter`,
                            })
                          }
                          title="Klik untuk memperbesar QR layar penuh"
                          className="group relative cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          <img
                            src={qrDataUrl}
                            alt="QR Code Pairing Lokal"
                            className="h-56 w-56 max-w-full [image-rendering:pixelated]"
                          />
                        </button>
                        <div className="flex w-full items-center justify-between gap-2 text-[10px] text-slate-600">
                          <span className="font-mono tabular-nums">
                            {myToken.startsWith('GP2:') ? 'Ringkas' : 'Format lama'} · {myToken.length} karakter
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setQrZoom({
                                url: qrDataUrl,
                                title: role === 'host' ? 'QR Offer Pairing Lokal' : 'QR Answer Balasan',
                                subtitle: `${myToken.startsWith('GP2:') ? 'Format ringkas' : 'Format lama'} · ${myToken.length} karakter`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Maximize2 className="h-3 w-3" />
                            Perbesar
                          </button>
                        </div>
                      </div>
                    )}
                    <textarea
                      readOnly
                      rows={4}
                      value={myToken}
                      placeholder={role === 'host' ? 'Membuat Offer...' : 'Buat Answer setelah menempel Offer'}
                      className="w-full rounded border border-slate-300 bg-slate-50 p-2 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>

                  {/* Peer input + offline QR camera + image upload */}
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                      <span>{role === 'host' ? 'Tempel / Scan Answer' : 'Tempel / Scan Offer'}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            qrImageTargetRef.current = 'webrtc';
                            qrImageInputRef.current?.click();
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
                        >
                          <ImageUp className="h-3 w-3" />
                          Gambar
                        </button>
                        <button
                          type="button"
                          onClick={scanningTarget === 'webrtc' ? stopCamera : () => startCameraScan('webrtc')}
                          className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] text-white cursor-pointer"
                        >
                          <Camera className="h-3 w-3" />
                          {scanningTarget === 'webrtc' ? 'Tutup' : 'Scan QR'}
                        </button>
                      </div>
                    </div>
                    <label className="mb-2 inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={videoMirrored}
                        onChange={(e) => setVideoMirrored(e.target.checked)}
                        className="rounded border-slate-300 accent-blue-600"
                      />
                      <FlipHorizontal2 className="h-3.5 w-3.5 text-slate-500" />
                      Mirror Kamera (webcam PC)
                    </label>
                    {scanningTarget === 'webrtc' && (
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        className={`mb-2 h-40 w-full rounded bg-black object-cover ${
                          videoMirrored ? 'scale-x-[-1]' : ''
                        }`}
                      />
                    )}
                    <textarea
                      rows={4}
                      value={peerToken}
                      onChange={(e) => setPeerToken(e.target.value)}
                      placeholder="Tempel kode GP2:... / GP1:... dari perangkat pasangan"
                      className="w-full rounded border border-slate-300 bg-white p-2 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      disabled={!peerToken.trim()}
                      onClick={role === 'host' ? handleAcceptAnswer : handleAcceptOffer}
                      className="mt-2 h-9 w-full rounded-md bg-blue-600 font-medium text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer"
                    >
                      {role === 'host' ? 'Hubungkan Sekarang' : 'Buat Kode Answer'}
                    </button>
                  </div>
                </div>
              )}

              {connected && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50/70 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
                  <div className="mb-3 font-display text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                    Perangkat Terhubung LAN P2P! Pilih Arah Sinkronisasi 1 Arah:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSendMyData}
                      className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-600 px-4 font-medium text-white hover:bg-blue-700 cursor-pointer"
                    >
                      <ArrowUpFromLine className="h-4 w-4" />
                      Kirim Data Perangkat Ini ke Pasangan
                    </button>
                  </div>
                  {txProgress > 0 && (
                    <div className="mt-2 text-[11px] text-slate-700 dark:text-slate-300">
                      Progres kirim: <strong className="font-mono">{txProgress}%</strong>
                    </div>
                  )}
                  {rxProgress > 0 && (
                    <div className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">
                      Progres terima: <strong className="font-mono">{rxProgress}%</strong>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: JSON FILE */}
          {tab === 'json' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <FileJson className="mb-2 h-6 w-6 text-blue-600 dark:text-blue-400" />
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Ekspor Paket Sinkron (.json)
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Berisi stok barang, daftar mesin, catatan, hashtag, arsip referensi dimensi, layout rak, dan aturan warna.
                </p>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-600 px-3 text-white hover:bg-blue-700 cursor-pointer"
                >
                  <ArrowUpFromLine className="h-3.5 w-3.5" />
                  Unduh File Sync
                </button>
              </div>
              <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <ArrowDownToLine className="mb-2 h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Muat Paket Sinkron (.json)
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Akan menampilkan daftar perbedaan (diff) sebelum data diterapkan.
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => handleImportJson(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Pilih File JSON
                </button>
              </div>
            </div>
          )}

          {/* Shared Diff Preview Before Applying Sync */}
          {diffSummary && (
            <div className="rounded-lg border border-blue-300 bg-blue-50/50 p-4 dark:border-blue-800 dark:bg-blue-950/25">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Pratinjau Perbedaan Sinkronisasi
                </h3>
                <select
                  value={syncMode}
                  onChange={(e) => setSyncMode(e.target.value as 'update' | 'replace')}
                  className="h-8 rounded border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="update">Mode Update (Gabung / Pertahankan Catatan)</option>
                  <option value="replace">Mode Replace (Timpa Semua)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-white p-2 dark:bg-slate-900">
                  <div className="text-[10px] text-emerald-600">Part Baru</div>
                  <div className="font-mono font-bold">+{diffSummary.partsAdded.length}</div>
                </div>
                <div className="rounded bg-white p-2 dark:bg-slate-900">
                  <div className="text-[10px] text-blue-600">Part Berubah</div>
                  <div className="font-mono font-bold">~{diffSummary.partsModified.length}</div>
                </div>
                <div className="rounded bg-white p-2 dark:bg-slate-900">
                  <div className="text-[10px] text-red-600">Part Dihapus</div>
                  <div className="font-mono font-bold">-{diffSummary.partsRemoved.length}</div>
                </div>
                <div className="rounded bg-white p-2 dark:bg-slate-900">
                  <div className="text-[10px] text-slate-500">Ref Dimensi Baru</div>
                  <div className="font-mono font-bold">+{diffSummary.dimensionRefsAddedCount}</div>
                </div>
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIncomingBundle(null)}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                >
                  Abaikan
                </button>
                <button
                  type="button"
                  onClick={confirmApply}
                  className="rounded bg-blue-600 px-4 py-1.5 font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  Terapkan ke Perangkat Ini
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hidden QR image file input (used by both WebRTC & 1-way QR receive) */}
      <input
        ref={qrImageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0] || null;
          void handleUploadQrImage(picked);
          e.currentTarget.value = '';
        }}
      />

      {/* Fullscreen zoomed QR modal for effortless scanning */}
      {qrZoom && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={qrZoom.title}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setQrZoom(null)}
        >
          <div
            className="flex w-full max-w-md flex-col items-center gap-3 rounded-2xl bg-white p-5 text-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-display text-sm font-semibold">{qrZoom.title}</div>
                {qrZoom.subtitle && (
                  <div className="font-mono text-[11px] text-slate-500">{qrZoom.subtitle}</div>
                )}
              </div>
              <button
                type="button"
                aria-label="Tutup perbesaran QR"
                onClick={() => setQrZoom(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={qrZoom.url}
              alt={qrZoom.title}
              className="aspect-square w-full max-w-[360px] rounded bg-white [image-rendering:pixelated]"
            />
            <p className="text-center text-[11px] text-slate-500">
              Arahkan kamera perangkat pasangan ke QR ini (naikkan kecerahan layar jika perlu).
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
