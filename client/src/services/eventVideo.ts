/**
 * A meetup's camera, on lines of its own (server/src/eventVideo.ts): the voice is never moved or restarted by it.
 *   sfu: the speaker sends one copy up, each viewer pulls it.
 *   p2p: the speaker's phone sends a copy to each viewer (the server lets only a few ask).
 * One small picture (480×360, 20 fps, ≤300 kbit/s ≈ 135 MB per viewer per hour).
 */
import { socket } from '@/lib/socket';
import { getSfuIceServers } from '@/services/voiceIce';
import { evAsk } from '@/store/eventStore';

export const EVENT_VIDEO_KBPS = 300;
const CONSTRAINTS = (facing: 'user' | 'environment'): MediaStreamConstraints => ({ video: { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 }, facingMode: facing }, audio: false });

async function limit(sender: RTCRtpSender): Promise<void> {
  try {
    const p = sender.getParameters();
    if (!p.encodings?.length) p.encodings = [{}];
    p.encodings[0]!.maxBitrate = EVENT_VIDEO_KBPS * 1000;
    p.encodings[0]!.maxFramerate = 20;
    await sender.setParameters(p);
  } catch { /* the browser's own limit applies */ }
}
function gathered(pc: RTCPeerConnection, ms = 2500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(res => {
    const done = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', on); res(); };
    const on = () => { if (pc.iceGatheringState === 'complete') done(); };
    const t = setTimeout(done, ms);
    pc.addEventListener('icegatheringstatechange', on);
  });
}

// ── publishing ──
let cam: { eventId: string; stream: MediaStream; mode: 'sfu' | 'p2p'; pc: RTCPeerConnection | null; viewers: Map<string, RTCPeerConnection> } | null = null;

export const localCamera = (): MediaStream | null => cam?.stream ?? null;

/** Call inside the tap: the phone gives the camera only to a finger. */
export async function startCamera(eventId: string, facing: 'user' | 'environment' = 'user'): Promise<MediaStream> {
  stopCamera(false);
  bind();
  const stream = await navigator.mediaDevices.getUserMedia(CONSTRAINTS(facing));
  try {
    const { video: mode } = await evAsk<{ video: 'sfu' | 'p2p' }>('ev:cam', { id: eventId, on: true });
    const me = cam = { eventId, stream, mode, pc: null as RTCPeerConnection | null, viewers: new Map<string, RTCPeerConnection>() };
    if (mode === 'p2p') { await evAsk('ev:cam_ready', { id: eventId }); return stream; }
    const pc = new RTCPeerConnection({ iceServers: await getSfuIceServers(), bundlePolicy: 'max-bundle' });
    me.pc = pc;
    const tr = pc.addTransceiver(stream.getVideoTracks()[0]!, { direction: 'sendonly' });
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    const { sdp } = await evAsk<{ sdp: string }>('ev:cam_push', { id: eventId, sdp: pc.localDescription!.sdp, mid: tr.mid }, 20_000);
    await pc.setRemoteDescription({ type: 'answer', sdp });
    await limit(tr.sender);
    const announce = () => { if (cam === me && pc.connectionState === 'connected') void evAsk('ev:cam_pushed', { id: eventId }).catch(() => {}); };
    pc.addEventListener('connectionstatechange', announce);
    announce();
    return stream;
  } catch (e) {
    stream.getTracks().forEach(t => t.stop());
    if (cam?.stream === stream) stopCamera();
    throw e;
  }
}
export function stopCamera(tell = true): void {
  const c = cam;
  if (!c) return;
  cam = null;
  c.stream.getTracks().forEach(t => t.stop());
  c.pc?.close();
  c.viewers.forEach(p => p.close());
  if (tell) void evAsk('ev:cam', { id: c.eventId, on: false }).catch(() => {});
}

// ── watching ──
interface Watch { eventId: string; userId: string; mode: 'sfu' | 'p2p'; pc: RTCPeerConnection | null; pending: RTCIceCandidateInit[]; on: (s: MediaStream | null) => void; full: () => void }
const watching = new Map<string, Watch>();

const signal = (eventId: string, to: string, data: object) => evAsk('ev:cam_signal', { id: eventId, to, data });

/** Watch somebody's camera until the returned function is called. */
export function watchCamera(eventId: string, userId: string, mode: 'sfu' | 'p2p', on: (s: MediaStream | null) => void, full: () => void): () => void {
  bind();
  const w: Watch = { eventId, userId, mode, pc: null, pending: [], on, full };
  watching.set(userId, w);
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const pull = async (): Promise<void> => {
    try {
      if (mode === 'p2p') { await signal(eventId, userId, { t: 'want' }); return; }
      const d = await evAsk<{ sessionId: string; sdp: string }>('ev:cam_pull', { id: eventId, userId }, 20_000);
      if (watching.get(userId) !== w) return;
      const pc = new RTCPeerConnection({ iceServers: await getSfuIceServers(), bundlePolicy: 'max-bundle' });
      w.pc?.close(); w.pc = pc;
      pc.ontrack = e => on(e.streams[0] ?? new MediaStream([e.track]));
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' && watching.get(userId) === w) retry(); };
      await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      await evAsk('ev:cam_answer', { id: eventId, sessionId: d.sessionId, sdp: pc.localDescription!.sdp });
    } catch (e: any) {
      if (watching.get(userId) !== w) return;
      if (mode === 'p2p' && /შეივსო/.test(e?.message ?? '')) full(); else retry();
    }
  };
  const retry = () => { if (timer) clearTimeout(timer); if (tries++ < 4) timer = setTimeout(() => void pull(), 1500 * tries); };
  void pull();
  return () => {
    if (timer) clearTimeout(timer);
    if (watching.get(userId) === w) watching.delete(userId);
    w.pc?.close();
    on(null);
  };
}

let bound = false;
function bind(): void {
  if (bound) return;
  bound = true;
  socket.on('ev:cam_signal' as any, (m: { id: string; from: string; data: any }) => { void onSignal(m).catch(() => {}); });
}
/** p2p handshakes. `r` says which side sent it: the camera's ('pub') or a viewer's ('view'). */
async function onSignal({ id, from, data }: { id: string; from: string; data: any }): Promise<void> {
  if (data?.t === 'want') {
    const me = cam;
    if (!me || me.eventId !== id || me.mode !== 'p2p') return;
    me.viewers.get(from)?.close();
    const pc = new RTCPeerConnection({ iceServers: await getSfuIceServers() });
    me.viewers.set(from, pc);
    const sender = pc.addTrack(me.stream.getVideoTracks()[0]!, me.stream);
    pc.onicecandidate = e => { if (e.candidate) void signal(id, from, { t: 'ice', r: 'pub', c: e.candidate.toJSON() }).catch(() => {}); };
    await pc.setLocalDescription(await pc.createOffer());
    await signal(id, from, { t: 'offer', r: 'pub', sdp: pc.localDescription!.sdp });
    await limit(sender);
    return;
  }
  if (data?.r === 'view') {
    const pc = cam?.viewers.get(from);
    if (!pc) return;
    if (data.t === 'answer') await pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
    else if (data.t === 'ice') await pc.addIceCandidate(data.c).catch(() => {});
    return;
  }
  const w = watching.get(from);
  if (!w || w.eventId !== id) return;
  if (data?.t === 'offer') {
    const pc = new RTCPeerConnection({ iceServers: await getSfuIceServers() });
    w.pc?.close(); w.pc = pc;
    pc.ontrack = e => w.on(e.streams[0] ?? new MediaStream([e.track]));
    pc.onicecandidate = e => { if (e.candidate) void signal(id, from, { t: 'ice', r: 'view', c: e.candidate.toJSON() }).catch(() => {}); };
    await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
    for (const c of w.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    await pc.setLocalDescription(await pc.createAnswer());
    await signal(id, from, { t: 'answer', r: 'view', sdp: pc.localDescription!.sdp });
  } else if (data?.t === 'ice') {
    if (w.pc?.remoteDescription) await w.pc.addIceCandidate(data.c).catch(() => {}); else w.pending.push(data.c);
  }
}
