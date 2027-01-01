import { deflate } from 'pako';
import {
  inflateWithLimit,
  isPlainObject,
  MAX_SIGNAL_SDP_BYTES,
  MAX_SYNC_BUNDLE_BYTES,
  safeJsonParse,
} from './safeData';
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

const IPV4_RX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function parseIpv4Bytes(ip: string): number[] | null {
  const m = IPV4_RX.exec(ip);
  if (!m) return null;
  const parts = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts;
}

function isSkippableIpv4(parts: number[]): boolean {
  // Skip loopback (127.x.x.x), unspecified (0.x.x.x), and link-local (169.254.x.x)
  if (parts[0] === 127 || parts[0] === 0) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  return false;
}

function encodeLegacySignalToken(desc: RTCSessionDescriptionInit): string {
  const json = JSON.stringify({ type: desc.type, sdp: desc.sdp });
  const compressed = deflate(new TextEncoder().encode(json), { level: 9 });
  return `GP1:${uint8ToBase64Url(compressed)}`;
}

interface ParsedCompactCandidate {
  kind: 0 | 1 | 2 | 3 | 4; // 0=ipv4 udp, 1=ipv4 tcp, 2=host udp, 3=host tcp, 4=raw
  ip?: number[];
  host?: string;
  port?: number;
  raw?: string;
}

function encodeCompactSignalToken(desc: RTCSessionDescriptionInit): string | null {
  if ((desc.type !== 'offer' && desc.type !== 'answer') || typeof desc.sdp !== 'string') {
    return null;
  }
  const lines = desc.sdp.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let ufrag = '';
  let pwd = '';
  let fpHex = '';
  let setup: 'actpass' | 'active' | 'passive' = desc.type === 'offer' ? 'actpass' : 'active';
  let hasLite = false;
  let mid: string | null = null;
  let sctpPort: string | null = null;
  const ipv4Udp: ParsedCompactCandidate[] = [];
  const mdnsUdp: ParsedCompactCandidate[] = [];
  const otherUdp: ParsedCompactCandidate[] = [];
  const tcpFallback: ParsedCompactCandidate[] = [];

  for (const line of lines) {
    if (line.startsWith('a=ice-ufrag:')) ufrag = line.slice(12).trim();
    else if (line.startsWith('a=ice-pwd:')) pwd = line.slice(10).trim();
    else if (line.startsWith('a=ice-lite')) hasLite = true;
    else if (line.startsWith('a=mid:')) mid = line.slice(6).trim();
    else if (line.startsWith('a=sctp-port:')) sctpPort = line.slice(12).trim();
    else if (line.startsWith('a=setup:')) {
      const s = line.slice(8).trim();
      if (s === 'actpass' || s === 'active' || s === 'passive') setup = s;
    } else if (line.startsWith('a=fingerprint:')) {
      const parts = line.slice(14).trim().split(/\s+/);
      if (parts.length !== 2 || parts[0].toLowerCase() !== 'sha-256') return null;
      fpHex = parts[1].replace(/:/g, '').toLowerCase();
    } else if (line.startsWith('a=candidate:')) {
      const attr = line.slice(12).trim();
      const parts = attr.split(/\s+/);
      // Standard format: foundation component proto priority ip port typ type ...
      if (parts.length >= 8 && parts[1] === '1' && parts[6] === 'typ' && parts[7] === 'host') {
        const proto = parts[2].toLowerCase();
        const host = parts[4];
        const port = Number.parseInt(parts[5], 10);
        if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
        const ipBytes = parseIpv4Bytes(host);
        if (ipBytes) {
          if (isSkippableIpv4(ipBytes)) continue;
          if (proto === 'udp') {
            ipv4Udp.push({ kind: 0, ip: ipBytes, port });
          } else if (proto === 'tcp') {
            tcpFallback.push({ kind: 1, ip: ipBytes, port });
          }
        } else if (host.endsWith('.local') || !host.includes(':')) {
          if (proto === 'udp') {
            mdnsUdp.push({ kind: 2, host, port });
          } else if (proto === 'tcp') {
            tcpFallback.push({ kind: 3, host, port });
          }
        } else if (proto === 'udp' && attr.length <= 250) {
          otherUdp.push({ kind: 4, raw: attr });
        }
      }
    }
  }

  // Fallback to legacy GP1 if SDP deviates from standard WebRTC DataChannel defaults
  if (!ufrag || !pwd || !/^[0-9a-f]{64}$/.test(fpHex)) return null;
  if (mid !== null && mid !== '0') return null;
  if (sctpPort !== null && sctpPort !== '5000') return null;

  const encoder = new TextEncoder();
  const ufragBytes = encoder.encode(ufrag);
  const pwdBytes = encoder.encode(pwd);
  if (ufragBytes.length > 255 || pwdBytes.length > 255) return null;

  // Prefer concise IPv4 LAN UDP host candidates first; fall back to mDNS/IPv6/TCP only when needed
  let picked: ParsedCompactCandidate[] = [];
  if (ipv4Udp.length > 0) {
    picked = ipv4Udp.slice(0, 2);
  } else if (mdnsUdp.length > 0) {
    picked = mdnsUdp.slice(0, 2);
  } else if (otherUdp.length > 0) {
    picked = otherUdp.slice(0, 2);
  } else if (tcpFallback.length > 0) {
    picked = tcpFallback.slice(0, 2);
  }

  // Avoid duplicate host/port entries
  const seenKey = new Set<string>();
  const uniquePicked = picked.filter((c) => {
    const k = `${c.kind}:${c.ip ? c.ip.join('.') : c.host || c.raw}:${c.port ?? 0}`;
    if (seenKey.has(k)) return false;
    seenKey.add(k);
    return true;
  });

  const out: number[] = [];
  const setupBits = setup === 'actpass' ? 0 : setup === 'active' ? 1 : 2;
  const flags = (desc.type === 'answer' ? 1 : 0) | (setupBits << 1) | (hasLite ? 8 : 0);
  out.push(flags);

  out.push(ufragBytes.length);
  for (let i = 0; i < ufragBytes.length; i++) out.push(ufragBytes[i]);

  out.push(pwdBytes.length);
  for (let i = 0; i < pwdBytes.length; i++) out.push(pwdBytes[i]);

  for (let i = 0; i < 64; i += 2) {
    out.push(Number.parseInt(fpHex.slice(i, i + 2), 16));
  }

  out.push(uniquePicked.length);
  for (const c of uniquePicked) {
    out.push(c.kind);
    if (c.kind === 0 || c.kind === 1) {
      out.push(c.ip![0], c.ip![1], c.ip![2], c.ip![3]);
      out.push((c.port! >> 8) & 0xff, c.port! & 0xff);
    } else if (c.kind === 2 || c.kind === 3) {
      const hostBytes = encoder.encode(c.host!);
      if (hostBytes.length > 255) return null;
      out.push(hostBytes.length);
      for (let i = 0; i < hostBytes.length; i++) out.push(hostBytes[i]);
      out.push((c.port! >> 8) & 0xff, c.port! & 0xff);
    } else {
      const rawBytes = encoder.encode(c.raw!);
      if (rawBytes.length > 255) return null;
      out.push(rawBytes.length);
      for (let i = 0; i < rawBytes.length; i++) out.push(rawBytes[i]);
    }
  }

  return `GP2:${uint8ToBase64Url(new Uint8Array(out))}`;
}

function decodeCompactSignalToken(payloadB64: string): RTCSessionDescriptionInit {
  const bytes = base64UrlToUint8(payloadB64);
  const decoder = new TextDecoder();
  let pos = 0;
  const need = (n: number) => {
    if (pos + n > bytes.length) {
      throw new Error('Kode pairing ringkas terpotong atau tidak valid.');
    }
  };

  need(1);
  const flags = bytes[pos++];
  const type: RTCSdpType = (flags & 1) === 1 ? 'answer' : 'offer';
  const setupCode = (flags >> 1) & 3;
  const setup = setupCode === 1 ? 'active' : setupCode === 2 ? 'passive' : 'actpass';
  const hasLite = (flags & 8) === 8;

  need(1);
  const ufragLen = bytes[pos++];
  need(ufragLen);
  const ufrag = decoder.decode(bytes.subarray(pos, pos + ufragLen));
  pos += ufragLen;

  need(1);
  const pwdLen = bytes[pos++];
  need(pwdLen);
  const pwd = decoder.decode(bytes.subarray(pos, pos + pwdLen));
  pos += pwdLen;

  need(32);
  const fpParts: string[] = [];
  for (let i = 0; i < 32; i++) {
    fpParts.push(bytes[pos++].toString(16).toUpperCase().padStart(2, '0'));
  }
  const fingerprint = fpParts.join(':');

  need(1);
  const candCount = bytes[pos++];
  if (candCount > 16) {
    throw new Error('Jumlah kandidat jaringan di dalam kode pairing tidak valid.');
  }

  const candLines: string[] = [];
  for (let i = 0; i < candCount; i++) {
    need(1);
    const kind = bytes[pos++];
    const foundation = i + 1;
    const priority = Math.max(1000, 2122260223 - i * 100);
    if (kind === 0 || kind === 1) {
      need(6);
      const ip = `${bytes[pos]}.${bytes[pos + 1]}.${bytes[pos + 2]}.${bytes[pos + 3]}`;
      pos += 4;
      const port = (bytes[pos] << 8) | bytes[pos + 1];
      pos += 2;
      const proto = kind === 0 ? 'udp' : 'tcp';
      const tcpSuffix = kind === 1 ? ' tcptype passive' : '';
      candLines.push(
        `a=candidate:${foundation} 1 ${proto} ${priority} ${ip} ${port} typ host${tcpSuffix} generation 0`,
      );
    } else if (kind === 2 || kind === 3) {
      need(1);
      const hostLen = bytes[pos++];
      need(hostLen + 2);
      const host = decoder.decode(bytes.subarray(pos, pos + hostLen));
      pos += hostLen;
      const port = (bytes[pos] << 8) | bytes[pos + 1];
      pos += 2;
      const proto = kind === 2 ? 'udp' : 'tcp';
      const tcpSuffix = kind === 3 ? ' tcptype passive' : '';
      candLines.push(
        `a=candidate:${foundation} 1 ${proto} ${priority} ${host} ${port} typ host${tcpSuffix} generation 0`,
      );
    } else if (kind === 4) {
      need(1);
      const rawLen = bytes[pos++];
      need(rawLen);
      const raw = decoder.decode(bytes.subarray(pos, pos + rawLen));
      pos += rawLen;
      candLines.push(`a=candidate:${raw}`);
    } else {
      throw new Error('Jenis kandidat jaringan di dalam kode pairing tidak dikenali.');
    }
  }

  if (!ufrag || !pwd) {
    throw new Error('Kredensial ICE di dalam kode pairing tidak lengkap.');
  }

  const sdpLines = [
    'v=0',
    'o=- 0 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    ...(hasLite ? ['a=ice-lite'] : []),
    'a=group:BUNDLE 0',
    'a=extmap-allow-mixed',
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    'a=ice-options:trickle',
    `a=fingerprint:sha-256 ${fingerprint}`,
    `a=setup:${setup}`,
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    ...candLines,
  ];
  return { type, sdp: `${sdpLines.join('\r\n')}\r\n` };
}

export function encodeSignalToken(desc: RTCSessionDescriptionInit): string {
  const compact = encodeCompactSignalToken(desc);
  if (compact) return compact;
  return encodeLegacySignalToken(desc);
}

export function decodeSignalToken(token: string): RTCSessionDescriptionInit {
  const cleaned = token.trim();
  if (cleaned.startsWith('GP2:')) {
    return decodeCompactSignalToken(cleaned.slice(4));
  }
  if (!cleaned.startsWith('GP1:')) {
    throw new Error('Format kode pairing tidak dikenali (harus diawali GP2: atau GP1:).');
  }
  const bytes = base64UrlToUint8(cleaned.slice(4));
  const inflated = inflateWithLimit(bytes, MAX_SIGNAL_SDP_BYTES);
  const parsed = safeJsonParse<RTCSessionDescriptionInit>(new TextDecoder().decode(inflated));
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
          const meta = safeJsonParse<{ totalChunks?: unknown }>(text.slice(5));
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
            const jsonStr = new TextDecoder().decode(
              inflateWithLimit(deflated, MAX_SYNC_BUNDLE_BYTES),
            );
            const bundle = safeJsonParse<Partial<SyncBundle>>(jsonStr);
            if (
              !isPlainObject(bundle) ||
              !Array.isArray(bundle.parts) ||
              !Array.isArray(bundle.machines) ||
              !bundle.parts.every(isPlainObject) ||
              !bundle.machines.every(isPlainObject)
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
