/**
 * 🎙 «ხმების ჩაწერა» — the owner records the shouts, the replies and the effects. The server refuses anybody else; this screen is
 * only shown to him. It is opened from the game's front page, where no table voice is running to be disturbed.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { VgShell } from '@/components/voicegames/vgUi';
import { loadClips, playPhrase, playUrl, unlockAudio } from './agAudio';
import { C, Panel, Btn, Mute, Head } from './agUi';

export const MAX_SECONDS = 5;
interface Item { id: string; text: string; version: number | null }
interface Group { group: 'shout' | 'reply' | 'sfx'; items: Item[] }
const GROUP = { shout: 'ბატონის ძახილები', reply: 'გლეხის პასუხები', sfx: 'ხმოვანი ეფექტები' };

const supports = (t: string): boolean => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t);
/** AAC in MP4 plays on every phone: an iPhone records it itself. */
const MP4 = 'audio/mp4;codecs=mp4a.40.2';

/** Anything else (Chrome's WebM) is rewritten as a small mono WAV, which plays on every phone too. */
async function toWav(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const rate = 22050, length = Math.max(1, Math.floor(Math.min(MAX_SECONDS, audio.duration) * rate));
    const off = new OfflineAudioContext(1, length, rate);
    const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
    const data = (await off.startRendering()).getChannelData(0);
    const b = new DataView(new ArrayBuffer(44 + data.length * 2));
    const str = (at: number, s: string) => { for (let i = 0; i < s.length; i++) b.setUint8(at + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); b.setUint32(4, 36 + data.length * 2, true); str(8, 'WAVE'); str(12, 'fmt '); b.setUint32(16, 16, true);
    b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true);
    str(36, 'data'); b.setUint32(40, data.length * 2, true);
    for (let i = 0; i < data.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i]!)) * 0x7fff, true);
    return new Blob([b.buffer], { type: 'audio/wav' });
  } finally { void ctx.close(); }
}

export function AgRecorder({ onBack }: { onBack: () => void }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState<{ id: string; secs: number } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { blob: Blob; url: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const rec = useRef<{ r: MediaRecorder; stream: MediaStream; timer: number } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await emitWithAck<any, any>('ag:voice_admin', {});
      if (r?.ok) setGroups(r.data.groups); else setError(r?.error ?? 'ვერ ჩაიტვირთა.');
    } catch { setError('კავშირი არ არის.'); }
    void loadClips();
  }, []);
  useEffect(() => { void load(); }, [load]);
  const stop = useCallback(() => { const x = rec.current; if (x && x.r.state !== 'inactive') x.r.stop(); }, []);
  useEffect(() => () => { const x = rec.current; if (x) { window.clearInterval(x.timer); x.r.onstop = null; if (x.r.state !== 'inactive') x.r.stop(); x.stream.getTracks().forEach(t => t.stop()); } }, []);

  const record = async (id: string) => {
    if (recording) { stop(); return; }
    unlockAudio(); setError(null);
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setError('მიკროფონზე წვდომა არ არის — ნება დართე ბრაუზერში.'); return; }
    const mime = supports(MP4) ? MP4 : supports('audio/mp4') && !supports('audio/webm') ? 'audio/mp4' : '';
    let r: MediaRecorder;
    try { r = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 96_000 } : undefined); }
    catch { stream.getTracks().forEach(t => t.stop()); setError('ეს ბრაუზერი ჩაწერას ვერ ახერხებს.'); return; }
    const parts: Blob[] = [];
    const started = Date.now();
    const timer = window.setInterval(() => {
      const secs = (Date.now() - started) / 1000;
      setRecording({ id, secs: Math.min(MAX_SECONDS, secs) });
      if (secs >= MAX_SECONDS) stop();
    }, 100);
    r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    r.onstop = async () => {
      window.clearInterval(timer);
      stream.getTracks().forEach(t => t.stop());
      rec.current = null; setRecording(null);
      let blob = new Blob(parts, { type: r.mimeType || mime });
      try { if (!mime) blob = await toWav(blob); } catch { setError('ჩანაწერი ვერ გადამუშავდა — სცადე თავიდან.'); return; }
      setDrafts(d => { if (d[id]) URL.revokeObjectURL(d[id]!.url); return { ...d, [id]: { blob, url: URL.createObjectURL(blob) } }; });
    };
    rec.current = { r, stream, timer };
    setRecording({ id, secs: 0 });
    r.start();
  };

  const drop = (id: string) => setDrafts(d => { const { [id]: gone, ...rest } = d; if (gone) URL.revokeObjectURL(gone.url); return rest; });
  const change = async (id: string, event: 'ag:voice_save' | 'ag:voice_delete') => {
    setBusy(id); setError(null);
    try {
      const data = event === 'ag:voice_save' ? { id, data: await drafts[id]!.blob.arrayBuffer() } : { id };
      const r = await emitWithAck<any, any>(event, data);
      if (!r?.ok) setError(r?.error ?? 'ვერ შესრულდა.'); else { drop(id); await load(); }
    } catch { setError('კავშირი არ არის.'); }
    setBusy(null);
  };
  const preview = (id: string) => { unlockAudio(); const d = drafts[id]; if (d) playUrl(d.url, id, true); else void loadClips().then(() => playPhrase(id, true)); };

  return (
    <VgShell title="ხმების ჩაწერა" sub="მხოლოდ მფლობელი · მაქს. 5 წამი" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto" data-testid="ag-recorder">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 12px 32px', gap: 8 }}>
          {error && <p role="alert" style={{ margin: 0, padding: '8px 12px', borderRadius: 12, fontSize: 13, background: C.red, color: '#fff' }}>{error}</p>}
          <Mute>სადაც ჩანაწერი არ არის, თამაში თვითონ გააჟღერებს ხმას. ▶ გასინჯე, 💾 შეინახე — მერე მთელი მაგიდა მოისმენს.</Mute>
          {!groups && !error && <Mute>იტვირთება…</Mute>}
          {groups?.map(g => (
            <div key={g.group} className="flex flex-col" style={{ gap: 8 }}>
              <Head style={{ marginTop: 8 }}>{GROUP[g.group]}</Head>
              {g.items.map(x => {
                const live = recording?.id === x.id, draft = drafts[x.id];
                return (
                  <Panel key={x.id} testId={`ag-rec-${x.id}`} tone={live ? 'red' : undefined}>
                    <p className="font-display font-bold" style={{ fontSize: 14, lineHeight: 1.45, margin: 0 }}>{x.text}</p>
                    <Mute style={{ fontSize: 12, margin: '2px 0 6px' }}>{live ? `⏺ იწერება… ${recording!.secs.toFixed(1)} წმ` : draft ? '● ახალი ჩანაწერი — ჯერ არ არის შენახული' : x.version ? '✓ შენი ხმა' : 'სინთეზური ხმა'}</Mute>
                    <div className="flex" style={{ gap: 6 }}>
                      <Btn testId={`ag-rec-mic-${x.id}`} label={live ? 'გაჩერება' : 'ჩაწერა'} tone={live ? 'red' : 'wood'} disabled={!!recording && !live} onClick={() => { void record(x.id); }} style={{ flex: 1 }}>{live ? '⏹ გაჩერება' : '🎙'}</Btn>
                      <Btn testId={`ag-rec-play-${x.id}`} label="მოსმენა" disabled={!!recording} onClick={() => preview(x.id)} style={{ flex: 1 }}>▶</Btn>
                      <Btn testId={`ag-rec-save-${x.id}`} label="შენახვა" tone="gold" disabled={!draft || !!recording || busy === x.id} onClick={() => { void change(x.id, 'ag:voice_save'); }} style={{ flex: 1 }}>💾</Btn>
                      <Btn testId={`ag-rec-del-${x.id}`} label="წაშლა" disabled={(!draft && !x.version) || !!recording || busy === x.id} onClick={() => { if (draft) drop(x.id); else void change(x.id, 'ag:voice_delete'); }} style={{ flex: 1 }}>🗑</Btn>
                    </div>
                  </Panel>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </VgShell>
  );
}
