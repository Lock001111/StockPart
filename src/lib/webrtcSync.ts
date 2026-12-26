import { deflate, inflate } from 'pako';
import type { SyncBundle } from '../types';

const CHUNK_SIZE = 16000;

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
  if (!parsed.type || !parsed.sdp) {
    throw new Error('Data SDP di dalam kode pairing tidak lengkap.');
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
  let rxTotal = 0;

  const attachChannel = (channel: RTCDataChannel) => {
    dc = channel;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      callbacks.onStatus('Terhubung LAN P2P');
      callbacks.onChannelOpen();
    };
    channel.onclose = () => {
      callbacks.onStatus('Koneksi ditutup');
    };
    channel.onerror = () => {
      callbacks.onError('Terjadi kendala pada saluran data P2P lokal.');
    };
    channel.onmessage = (evt) => {
      try {
        const text = typeof evt.data === 'string' ? evt.data : new TextDecoder().decode(evt.data);
        if (text.startsWith('META:')) {
          const meta = JSON.parse(text.slice(5)) as { totalChunks: number };
          rxChunks = new Array(meta.totalChunks);
          rxTotal = meta.totalChunks;
          callbacks.onReceiveProgress(1);
          return;
        }
        if (text.startsWith('CHK:')) {
          const sep = text.indexOf('|');
          const idx = Number.parseInt(text.slice(4, sep), 10);
          rxChunks[idx] = text.slice(sep + 1);
          const got = rxChunks.filter(Boolean).length;
          if (rxTotal > 0) {
            callbacks.onReceiveProgress(Math.min(99, Math.round((got / rxTotal) * 100)));
          }
          if (got === rxTotal && rxTotal > 0) {
            const combinedB64 = rxChunks.join('');
            const deflated = base64UrlToUint8(combinedB64);
            const jsonStr = new TextDecoder().decode(inflate(deflated));
            const bundle = JSON.parse(jsonStr) as SyncBundle;
            rxChunks = [];
            rxTotal = 0;
            callbacks.onReceiveProgress(100);
            callbacks.onReceiveBundle(bundle);
          }
        }
      } catch (e) {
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
      try {
        dc?.close();
        pc.close();
      } catch {
        // ignore
      }
    },
  };
}
