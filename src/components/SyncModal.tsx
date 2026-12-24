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
  WifiOff,
  X,
} from 'lucide-react';
import { computeImportDiff } from '../lib/diffEngine';
import { createLocalWebRTCSession, type LocalWebRTCSession } from '../lib/webrtcSync';
import type {
  AppMeta,
  AppSettings,
  ImportDiffSummary,
  Machine,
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
  settings: AppSettings;
  meta: AppMeta;
  onClose: () => void;
  onApplySyncDiff: (summary: ImportDiffSummary, settings?: Partial<AppSettings>) => Promise<void>;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  open,
  parts,
  machines,
  dimensionRefs,
  settings,
  meta,
  onClose,
  onApplySyncDiff,
}) => {
  const [tab, setTab] = useState<'webrtc' | 'json'>('webrtc');
  const [role, setRole] = useState<'host' | 'join' | null>(null);
  const [status, setStatus] = useState('Pilih peran perangkat untuk mulai sinkronisasi lokal tanpa internet.');
  const [error, setError] = useState('');
  const [myToken, setMyToken] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [peerToken, setPeerToken] = useState('');
  const [connected, setConnected] = useState(false);
  const [txProgress, setTxProgress] = useState(0);
  const [rxProgress, setRxProgress] = useState(0);
  const [copied, setCopied] = useState(false);

  // Incoming diff review
  const [incomingBundle, setIncomingBundle] = useState<SyncBundle | null>(null);
  const [syncMode, setSyncMode] = useState<'update' | 'replace'>('update');
  const [diffSummary, setDiffSummary] = useState<ImportDiffSummary | null>(null);

  // Offline QR scanner
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number>(0);

  const sessionRef = useRef<LocalWebRTCSession | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    window.clearInterval(scanTimerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      sessionRef.current?.close();
      sessionRef.current = null;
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

  // Render QR code offline whenever myToken updates
  useEffect(() => {
    if (!myToken) {
      setQrDataUrl('');
      return;
    }
    // Note: if compressed SDP token exceeds single QR capacity (~2.9KB), skip QR image gracefully & highlight copyable text
    if (myToken.length > 2600) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(myToken, { width: 220, margin: 1, errorCorrectionLevel: 'L' })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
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
        sourceLabel: incomingBundle.sourceLabel || 'Perangkat Pasangan (LAN P2P)',
        currentParts: parts,
        incomingParts: incomingBundle.parts,
        currentMachines: machines,
        incomingMachines: incomingBundle.machines,
        currentDimRefs: dimensionRefs,
        incomingDimRefs: incomingBundle.dimensionRefs || [],
      }),
    );
  }, [incomingBundle, syncMode, parts, machines, dimensionRefs]);

  if (!open) return null;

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

  const buildBundle = (): SyncBundle => ({
    version: 1,
    exportedAt: new Date().toISOString(),
    sourceLabel: `GudangPart (${navigator.platform || 'Perangkat'})`,
    parts,
    machines,
    dimensionRefs,
    settings: {
      colorRules: settings.colorRules,
      warehouseLayout: settings.warehouseLayout,
      dimensionTypes: settings.dimensionTypes,
    },
    meta,
  });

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

  const startCameraScan = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        scanTimerRef.current = window.setInterval(() => {
          const vid = videoRef.current;
          if (!vid || !ctx || vid.readyState < 2) return;
          canvas.width = vid.videoWidth;
          canvas.height = vid.videoHeight;
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(img.data, img.width, img.height);
          if (code?.data?.startsWith('GP1:')) {
            setPeerToken(code.data);
            stopCamera();
          }
        }, 250);
      }, 150);
    } catch {
      setError('Tidak dapat mengakses kamera (pastikan izin kamera & HTTPS aktif). Gunakan salin-tempel kode.');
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
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  const handleImportJson = async (file: File | null) => {
    if (!file) return;
    setError('');
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as SyncBundle;
      if (!Array.isArray(parsed.parts) || !Array.isArray(parsed.machines)) {
        throw new Error('Format file sync JSON tidak valid.');
      }
      setIncomingBundle(parsed);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membaca file JSON.');
    }
  };

  const confirmApply = async () => {
    if (!diffSummary) return;
    await onApplySyncDiff(diffSummary, incomingBundle?.settings);
    setIncomingBundle(null);
    setStatus('Sinkronisasi berhasil diterapkan ke perangkat ini.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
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

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('webrtc')}
              className={`rounded px-3 py-1.5 font-medium cursor-pointer ${
                tab === 'webrtc'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              P2P WebRTC Lokal (QR / Kode)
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
              File Sinkron Cadangan (.json)
            </button>
          </div>

          {error && (
            <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
              {error}
            </div>
          )}

          {tab === 'webrtc' ? (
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
                      <div className="mb-2 flex justify-center rounded bg-white p-2">
                        <img src={qrDataUrl} alt="QR Code Pairing Lokal" className="h-44 w-44" />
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

                  {/* Peer input + offline QR camera */}
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="mb-2 flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
                      <span>{role === 'host' ? 'Tempel / Scan Answer' : 'Tempel / Scan Offer'}</span>
                      <button
                        type="button"
                        onClick={scanning ? stopCamera : startCameraScan}
                        className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] text-white cursor-pointer"
                      >
                        <Camera className="h-3 w-3" />
                        {scanning ? 'Tutup Kamera' : 'Scan QR'}
                      </button>
                    </div>
                    {scanning && (
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        className="mb-2 h-40 w-full rounded bg-black object-cover"
                      />
                    )}
                    <textarea
                      rows={4}
                      value={peerToken}
                      onChange={(e) => setPeerToken(e.target.value)}
                      placeholder="Tempel kode GP1:... dari perangkat pasangan"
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
          ) : (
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
    </div>
  );
};
