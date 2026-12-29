import { deflate, inflate } from 'pako';
import type { SyncBundle } from '../types';

const CHUNK_SIZE = 16000;
const MAX_CHUNKS = 8192;

function uint8ToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8(b64: string): Uint8Array {
  const std = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = std.length % 4 === 0 ? '' : '='.repeat(4 - (std.length % 4));
  const binary = atob(std + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function encodeSignalToken(desc: RTCSessionDescriptionInit): string {
  const json = JSON.stringify({ type: desc.type, sdp: desc.sdp });
  const compressed = deflate(new TextEncoder().encode(json), { level: 9 });
  return `GP1:${uint8ToBase64Url(compressed)}`;
}

export function decodeSignalToken(token: string): RTCSessionDescriptionInit {
  const cleaned = token.trim();
  if (!cleaned.startsWith('GP1:')) {
    throw new Error('Format kode pairing tidak dikenali (harus diawali GP1:).');
  }
  const bytes = base64UrlToUint8(cleaned.slice(4));
  const inflated = inflate(bytes);
  const parsed = JSON.parse(new TextDecoder().decode(inflated)) as RTCSessionDescriptionInit;
  if ((parsed.type !== 'offer' && parsed.type !== 'answer') || typeof parsed.sdp !== 'string' || !parsed.sdp.trim()) {
    throw new Error('Data SDP di dalam kode pairing tidak lengkap atau tidak valid.');
  }
  return parsed;
}

function waitIceComplete(pc: RTCPeerConnection, timeoutMs = 4500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(cleanup, timeoutMs);
    function onChange() {
      if (pc.iceGatheringState === 'complete') cleanup();
    }
    function cleanup() {
      window.clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    }
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

export interface LocalWebRTCSession {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  createOfferToken: () => Promise<string>;
  acceptAnswerToken: (token: string) => Promise<void>;
  acceptOfferAndCreateAnswer: (token: string) => Promise<string>;
  sendBundle: (bundle: SyncBundle, onProgress?: (pct: number) => void) => Promise<void>;
  close: () => void;
}

export interface SessionCallbacks {
  onStatus: (state: string) => void;
  onChannelOpen: () => void;
  onReceiveProgress: (pct: number) => void;
  onReceiveBundle: (bundle: SyncBundle) => void;
  onError: (msg: string) => void;
}

/**
 * Pure Offline Local-LAN WebRTC session (iceServers: [] — zero internet STUN/TURN needed).
 * Devices pair directly over local Wi-Fi or mobile hotspot via QR/copyable SDP tokens.
 */
export function createLocalWebRTCSession(callbacks: SessionCallbacks): LocalWebRTCSession {
  const pc = new RTCPeerConnection({ iceServers: [] });
  let dc: RTCDataChannel | null = null;
  let rxChunks: string[] = [];
  let rxSeen: boolean[] = [];
  let rxTotal = 0;
  let rxReceived = 0;

  const resetRx = () => {
    rxChunks = [];
    rxSeen = [];
    rxTotal = 0;
    rxReceived = 0;
  };

  const attachChannel = (channel: RTCDataChannel) => {
    dc = channel;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      callbacks.onStatus('Terhubung LAN P2P');
      callbacks.onChannelOpen();
    };
    channel.onclose = () => {
      resetRx();
      callbacks.onStatus('Koneksi ditutup');
    };
    channel.onerror = () => {
      resetRx();
      callbacks.onError('Terjadi kendala pada saluran data P2P lokal.');
    };
    channel.onmessage = (evt) => {
      try {
        const text = typeof evt.data === 'string' ? evt.data : new TextDecoder().decode(evt.data);
        if (text.startsWith('META:')) {
          const meta = JSON.parse(text.slice(5)) as { totalChunks?: unknown };
          const total = typeof meta?.totalChunks === 'number' ? meta.totalChunks : NaN;
          if (!Number.isInteger(total) || total < 1 || total > MAX_CHUNKS) {
            resetRx();
            throw new Error('Metadata jumlah paket sinkronisasi tidak valid.');
          }
          rxChunks = new Array(total);
          rxSeen = new Array(total).fill(false);
          rxTotal = total;
          rxReceived = 0;
          callbacks.onReceiveProgress(1);
          return;
        }
        if (text.startsWith('CHK:')) {
          if (rxTotal <= 0) {
            throw new Error('Menerima potongan data sebelum metadata sinkronisasi.');
          }
          const sep = text.indexOf('|');
          if (sep <= 4) {
            throw new Error('Format potongan data sinkronisasi tidak valid.');
          }
          const idxStr = text.slice(4, sep);
          if (!/^\d+$/.test(idxStr)) {
            throw new Error('Indeks potongan data sinkronisasi tidak valid.');
          }
          const idx = Number.parseInt(idxStr, 10);
          if (idx < 0 || idx >= rxTotal) {
            throw new Error('Indeks potongan data berada di luar rentang.');
          }
          if (!rxSeen[idx]) {
            rxChunks[idx] = text.slice(sep + 1);
            rxSeen[idx] = true;
            rxReceived++;
          }
          callbacks.onReceiveProgress(Math.min(99, Math.round((rxReceived / rxTotal) * 100)));
          if (rxReceived === rxTotal) {
            const combinedB64 = rxChunks.join('');
            resetRx();
            const deflated = base64UrlToUint8(combinedB64);
            const jsonStr = new TextDecoder().decode(inflate(deflated));
            const bundle = JSON.parse(jsonStr) as Partial<SyncBundle>;
            if (
              !bundle ||
              typeof bundle !== 'object' ||
              !Array.isArray(bundle.parts) ||
              !Array.isArray(bundle.machines)
            ) {
              throw new Error('Struktur paket sinkronisasi yang diterima tidak valid.');
            }
            const normalized: SyncBundle = {
              version: typeof bundle.version === 'number' ? bundle.version : 2,
              exportedAt:
                typeof bundle.exportedAt === 'string' ? bundle.exportedAt : new Date().toISOString(),
              sourceLabel:
                typeof bundle.sourceLabel === 'string' ? bundle.sourceLabel : 'Sinkronisasi P2P',
              parts: bundle.parts,
              machines: bundle.machines,
              dimensionRefs: Array.isArray(bundle.dimensionRefs) ? bundle.dimensionRefs : [],
              partOverrides: Array.isArray(bundle.partOverrides) ? bundle.partOverrides : [],
              settings: bundle.settings,
              meta: bundle.meta,
            };
            callbacks.onReceiveProgress(100);
            callbacks.onReceiveBundle(normalized);
          }
        }
      } catch (e) {
        resetRx();
        callbacks.onError(e instanceof Error ? e.message : 'Gagal membaca paket sinkronisasi.');
      }
    };
  };

  pc.oniceconnectionstatechange = () => {
    const s = pc.iceConnectionState;
    if (s === 'connected' || s === 'completed') callbacks.onStatus('Terhubung LAN P2P');
    else if (s === 'failed')
      callbacks.onError(
        'Koneksi P2P gagal. Pastikan HP & PC di Wi-Fi/hotspot yang sama (AP Isolation mati), atau gunakan QR 1-Arah / File Sinkron (.json).',
      );
    else if (s === 'disconnected') callbacks.onStatus('Terputus sementara');
  };

  pc.ondatachannel = (ev) => {
    attachChannel(ev.channel);
  };

  return {
    pc,
    get dc() {
      return dc;
    },
    async createOfferToken() {
      const channel = pc.createDataChannel('gudangpart-sync', { ordered: true });
      attachChannel(channel);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      callbacks.onStatus('Mengumpulkan alamat lokal LAN...');
      await waitIceComplete(pc);
      if (!pc.localDescription) throw new Error('Gagal membuat Offer lokal.');
      callbacks.onStatus('Menunggu kode Answer dari perangkat pasangan');
      return encodeSignalToken(pc.localDescription);
    },
    async acceptAnswerToken(token: string) {
      const answer = decodeSignalToken(token);
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
      callbacks.onStatus('Menghubungkan ke perangkat pasangan...');
    },
    async acceptOfferAndCreateAnswer(token: string) {
      const offer = decodeSignalToken(token);
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      callbacks.onStatus('Mengumpulkan alamat lokal LAN...');
      await waitIceComplete(pc);
      if (!pc.localDescription) throw new Error('Gagal membuat Answer lokal.');
      callbacks.onStatus('Kirim kode/QR Answer ini kembali ke perangkat pengirim');
      return encodeSignalToken(pc.localDescription);
    },
    async sendBundle(bundle: SyncBundle, onProgress?: (pct: number) => void) {
      if (!dc || dc.readyState !== 'open') {
        throw new Error('Saluran P2P belum terhubung.');
      }
      const rawBytes = new TextEncoder().encode(JSON.stringify(bundle));
      const compressed = deflate(rawBytes, { level: 6 });
      const b64 = uint8ToBase64Url(compressed);
      const totalChunks = Math.ceil(b64.length / CHUNK_SIZE);
      if (totalChunks > MAX_CHUNKS) {
        throw new Error('Ukuran data terlalu besar untuk dikirim melalui saluran P2P.');
      }
      dc.send(`META:${JSON.stringify({ totalChunks, bytes: b64.length })}`);
      for (let i = 0; i < totalChunks; i++) {
        // Basic backpressure handling for large 20k-row payloads
        while (dc.bufferedAmount > 256 * 1024) {
          if (dc.readyState !== 'open') {
            throw new Error('Koneksi P2P terputus saat mengirim data.');
          }
          await new Promise((r) => setTimeout(r, 20));
        }
        if (dc.readyState !== 'open') {
          throw new Error('Koneksi P2P terputus saat mengirim data.');
        }
        const slice = b64.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        dc.send(`CHK:${i}|${slice}`);
        if (onProgress && (i % 4 === 0 || i === totalChunks - 1)) {
          onProgress(Math.round(((i + 1) / totalChunks) * 100));
        }
      }
    },
    close() {
      resetRx();
      try {
        dc?.close();
        pc.close();
      } catch {
        // ignore
      }
    },
  };
}
