/**
 * A new story, full screen: the picture as it will be posted (9:16, fitted or filling), text on it that drags, people,
 * a song, a caption and one clear button. Photo and text are drawn into one JPEG on the way out (storyImage.ts).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { emitWithAck } from '@/lib/socket';
import { useT } from '@/store/langStore';
import { useOverlay } from '@/components/ui/kit/hooks';
import { Icon, type IconName } from '@/components/ui/kit/icons';
import type { Res } from '@/types/index';
import { StoryTagSheet, MAX_TAGS, type TagPerson } from '@/components/community/StoryTagSheet';
import {
  loadPhoto, renderStory, textLines, clampCentre, shadowFor, TEXT_COLORS, TEXT_FONT, TEXT_SIZE, TEXT_LINE,
  type LoadedPhoto, type StoryFit, type StoryText,
} from '@/components/community/storyImage';
import './stories.css';

interface Song { videoId: string; title: string; author: string; duration: number }
type Sheet = 'tags' | 'music' | null;
const MAX_TEXTS = 5;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** The part of the screen that is not under the keyboard. */
function useVisibleBox() {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const on = () => setBox({ top: Math.round(vv.offsetTop), height: Math.round(vv.height) });
    on();
    vv.addEventListener('resize', on);
    vv.addEventListener('scroll', on);
    return () => { vv.removeEventListener('resize', on); vv.removeEventListener('scroll', on); };
  }, []);
  return box;
}

export function StoryComposer({ file, onClose, onPosted }: { file: File; onClose: () => void; onPosted: () => void }) {
  const t = useT();
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null);
  const [loading, setLoading] = useState(true);
  const [fit, setFit] = useState<StoryFit>('fit');
  const [texts, setTexts] = useState<StoryText[]>([]);
  const [editing, setEditing] = useState<StoryText | null>(null);
  const [tags, setTags] = useState<TagPerson[]>([]);
  const [music, setMusic] = useState<Song | { videoId: string; title: string } | null>(null);
  const [caption, setCaption] = useState('');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirm, setConfirm] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'uploading' | 'done'>('idle');
  const [err, setErr] = useState('');
  const [typing, setTyping] = useState(false); // the caption has the keyboard: the tools step aside
  const [fontsReady, setFontsReady] = useState(false);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const busy = phase !== 'idle';
  const box = useVisibleBox();

  const open = useCallback(async (f: File) => {
    setLoading(true); setErr('');
    try { setPhoto(await loadPhoto(f)); }
    catch { setErr(t.stories.imageLoadError); }
    setLoading(false);
  }, [t]);
  useEffect(() => { void open(file); }, [file]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // text is measured with the real font once it is here
    let alive = true;
    (document.fonts?.load(`700 40px "Noto Sans Georgian"`, 'ა') ?? Promise.resolve([])).catch(() => []).then(() => { if (alive) setFontsReady(true); });
    return () => { alive = false; };
  }, []);

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) void open(f);
  };

  // Leaving: a sheet closes first; anything already made asks before it is thrown away.
  const requestClose = () => {
    if (busy) return;
    if (editing) { commitText(); return; }
    if (sheet) { setSheet(null); return; }
    if (confirm) { setConfirm(false); return; }
    if (photo) setConfirm(true); else onClose();
  };
  const ref = useOverlay(true, requestClose);

  // ── The frame: the largest 9:16 that fits the room there is ──
  const stageRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(Math.min(el.clientWidth, (el.clientHeight * 9) / 16));
      setFrame({ w, h: Math.floor((w * 16) / 9) });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ── Text ──
  const addText = () => {
    if (texts.length >= MAX_TEXTS) return;
    setEditing({ id: nextId.current++, text: '', color: TEXT_COLORS[0]!, x: 0.5, y: 0.4 });
  };
  const commitText = () => {
    if (!editing) return;
    const done = editing;
    setTexts(prev => {
      const rest = prev.filter(x => x.id !== done.id);
      if (!done.text.trim()) return rest;
      return prev.some(x => x.id === done.id) ? prev.map(x => (x.id === done.id ? done : x)) : [...prev, done];
    });
    setEditing(null);
  };

  const drag = useRef<{ id: number; px: number; py: number; x: number; y: number; w: number; h: number; moved: boolean } | null>(null);
  const onDown = (e: React.PointerEvent, tx: StoryText) => {
    if (busy) return;
    const el = e.currentTarget as HTMLElement;
    try { el.setPointerCapture(e.pointerId); } catch { /* not every browser */ }
    drag.current = { id: tx.id, px: e.clientX, py: e.clientY, x: tx.x, y: tx.y, w: el.offsetWidth / frame.w, h: el.offsetHeight / frame.h, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.px, dy = e.clientY - d.py;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    const x = clampCentre(d.x + dx / frame.w, d.w), y = clampCentre(d.y + dy / frame.h, d.h);
    setTexts(prev => prev.map(v => (v.id === d.id ? { ...v, x, y } : v)));
  };
  const onUp = (tx: StoryText) => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) setEditing(tx); // a tap edits
  };

  // ── Posting ──
  const post = async () => {
    if (!photo || busy) return;
    setErr(''); setPhase('preparing');
    try {
      const imageUrl = await renderStory(photo, fit, texts);
      setPhase('uploading');
      const payload: Record<string, unknown> = { imageUrl, caption: caption.trim(), tags };
      if (music) { payload.musicVideoId = music.videoId; payload.musicTitle = music.title; }
      const res = await emitWithAck<any, Res<unknown>>('community:story_create', payload, 60_000);
      if (!res.ok) throw new Error(res.error || t.stories.shareError);
      setPhase('done');
      onPosted(); onClose();
    } catch (e: any) {
      setPhase('idle');
      setErr(e?.message || t.stories.connectionError);
    }
  };

  const toggleTag = (p: TagPerson) => setTags(prev => (prev.some(x => x.id === p.id) ? prev.filter(x => x.id !== p.id) : prev.length < MAX_TAGS ? [...prev, p] : prev));

  const tool = (id: string, icon: IconName | null, label: string, onClick: () => void, on = false) => (
    <button type="button" className="st-tool" data-testid={`story-tool-${id}`} onClick={onClick} disabled={busy || (!photo && id !== 'gallery' && id !== 'camera')} data-on={on || undefined}>
      <span className="st-tool-ico">{icon ? <Icon name={icon} size={20} /> : 'Aა'}</span>
      <span className="st-tool-label">{label}</span>
    </button>
  );

  const stop = (e: React.SyntheticEvent) => e.stopPropagation(); // a drag here is not a swipe on the page behind

  return createPortal(
    <div ref={ref} className="st-compose vg-noselect" data-testid="story-composer" role="dialog" aria-modal="true" aria-label={t.stories.newStory} tabIndex={-1}
      style={box ? { top: box.top, height: box.height } : undefined}
      onClick={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onPointerDown={stop}>
      <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onPick} data-testid="story-file-gallery" />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onPick} data-testid="story-file-camera" />

      <header className="st-head">
        <button type="button" className="st-icon" onClick={requestClose} disabled={busy} aria-label={t.stories.close} data-testid="story-close"><Icon name="close" /></button>
        <h2>{t.stories.newStory}</h2>
        <span className="st-icon" aria-hidden />
      </header>

      <div className="st-stage" ref={stageRef}>
        <div className="st-frame" data-testid="story-frame" style={{ width: frame.w, height: frame.h }}>
          {photo && <img src={photo.url} alt="" draggable={false} style={{ objectFit: fit === 'fit' ? 'contain' : 'cover' }} data-testid="story-preview" data-fit={fit} />}
          {!photo && !loading && (
            <button type="button" className="st-empty" onClick={() => galleryRef.current?.click()}><Icon name="image" size={30} /><span>{t.stories.chooseImage}</span></button>
          )}
          {loading && <span className="st-loading">…</span>}
          {photo && texts.map(tx => tx.id !== editing?.id && (
            <div key={tx.id} className="st-text" data-testid="story-text" data-fonts={fontsReady || undefined}
              style={{ left: `${tx.x * 100}%`, top: `${tx.y * 100}%`, color: tx.color, fontFamily: TEXT_FONT, fontSize: frame.w * TEXT_SIZE, lineHeight: TEXT_LINE, textShadow: `0 1px 6px ${shadowFor(tx.color)}` }}
              onPointerDown={e => { e.stopPropagation(); onDown(e, tx); }} onPointerMove={onMove} onPointerUp={() => onUp(tx)} onPointerCancel={() => { drag.current = null; }}>
              {textLines(tx.text.trim()).join('\n')}
            </div>
          ))}
        </div>
      </div>

      {!typing && (
        <div className="st-tools">
          {tool('text', null, t.stories.textTool, addText, texts.length > 0)}
          {tool('fit', 'expand', fit === 'fit' ? t.stories.fill : t.stories.fit, () => setFit(f => (f === 'fit' ? 'fill' : 'fit')), fit === 'fill')}
          {tool('tag', 'userPlus', t.stories.tagTool, () => setSheet('tags'), tags.length > 0)}
          {tool('music', 'music', t.stories.musicTool, () => setSheet('music'), !!music)}
          {tool('gallery', 'image', t.stories.gallery, () => galleryRef.current?.click())}
          {tool('camera', 'camera', t.stories.camera, () => cameraRef.current?.click())}
        </div>
      )}

      {(tags.length > 0 || music) && !typing && (
        <div className="st-chips">
          {music && (
            <button type="button" className="st-chip" data-kind="music" onClick={() => !busy && setMusic(null)} aria-label={`${t.stories.remove}: ${music.title}`}>
              <Icon name="music" size={14} /><span>{music.title}</span><Icon name="close" size={13} />
            </button>
          )}
          {tags.map(p => (
            <button type="button" key={p.id} className="st-chip" data-testid="story-chip" onClick={() => !busy && toggleTag(p)} aria-label={`${t.stories.remove}: ${p.username}`}>
              <span>@{p.username}</span><Icon name="close" size={13} />
            </button>
          ))}
        </div>
      )}

      <footer className="st-foot">
        {err && <p className="st-err" role="alert" data-testid="story-error">{err}</p>}
        {busy && (
          <div className="st-progress" role="progressbar" aria-label={t.stories.uploading} data-testid="story-progress">
            <i data-phase={phase} />
          </div>
        )}
        <input className="st-caption" value={caption} onChange={e => setCaption(e.target.value)} maxLength={200} placeholder={t.stories.captionPlaceholder}
          aria-label={t.stories.captionPlaceholder} disabled={busy} data-testid="story-caption" enterKeyHint="done"
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        <button type="button" className="st-share" data-testid="story-share" onClick={post} disabled={!photo || loading || busy}>
          {phase === 'preparing' ? t.stories.preparing : phase === 'uploading' || phase === 'done' ? t.stories.uploading : err ? t.stories.retry : t.stories.share}
        </button>
      </footer>

      {editing && (
        <div className="st-editor" data-testid="story-text-editor">
          <div className="st-editor-head">
            <button type="button" className="st-done" data-ghost onClick={() => { setTexts(prev => prev.filter(x => x.id !== editing.id)); setEditing(null); }}>{t.stories.remove}</button>
            <button type="button" className="st-done" data-testid="story-text-done" onClick={commitText}>{t.stories.done}</button>
          </div>
          <textarea autoFocus value={editing.text} maxLength={120} rows={3} placeholder={t.stories.textPlaceholder} aria-label={t.stories.textPlaceholder}
            data-testid="story-text-input" style={{ color: editing.color, textShadow: `0 1px 6px ${shadowFor(editing.color)}`, fontFamily: TEXT_FONT }}
            onChange={e => setEditing({ ...editing, text: e.target.value })} />
          <div className="st-colors">
            {TEXT_COLORS.map(c => (
              <button type="button" key={c} className="st-color" aria-label={c} aria-pressed={editing.color === c}
                onMouseDown={e => e.preventDefault()} onClick={() => setEditing({ ...editing, color: c })}><i style={{ background: c }} /></button>
            ))}
          </div>
        </div>
      )}

      {sheet === 'tags' && <StoryTagSheet tags={tags} onToggle={toggleTag} onClose={() => setSheet(null)} />}
      {sheet === 'music' && <MusicSheet onPick={s => { setMusic(s); setSheet(null); }} onClose={() => setSheet(null)} />}

      {confirm && (
        <div className="st-confirm" onClick={() => setConfirm(false)}>
          <div role="alertdialog" aria-label={t.stories.discardTitle} onClick={e => e.stopPropagation()}>
            <p>{t.stories.discardTitle}</p>
            <button type="button" className="st-danger" data-testid="story-discard" onClick={onClose}>{t.stories.discard}</button>
            <button type="button" className="st-keep" onClick={() => setConfirm(false)}>{t.stories.keepEditing}</button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

function MusicSheet({ onPick, onClose }: { onPick: (s: Song) => void; onClose: () => void }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [busy, setBusy] = useState(false);
  const search = () => {
    if (!q.trim() || busy) return;
    setBusy(true);
    emitWithAck<{ query: string }, { ok: boolean; data?: any }>('space:yt-search', { query: q.trim() })
      .then(res => setSongs(res.ok && Array.isArray(res.data) ? res.data : []))
      .catch(() => setSongs([]))
      .finally(() => setBusy(false));
  };
  return (
    <div className="st-sheet" data-testid="story-music-sheet" role="dialog" aria-label={t.stories.addMusic}>
      <div className="st-sheet-head">
        <b>{t.stories.addMusic}</b>
        <button type="button" className="st-done" onClick={onClose}>{t.stories.done}</button>
      </div>
      <form className="st-search" onSubmit={e => { e.preventDefault(); search(); }}>
        <Icon name="music" size={18} />
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} maxLength={100} placeholder={t.stories.songNamePlaceholder} aria-label={t.stories.songNamePlaceholder} enterKeyHint="search" />
        <button type="submit" disabled={!q.trim() || busy} aria-label={t.stories.searchPlaceholder}>{busy ? '…' : <Icon name="search" size={18} />}</button>
      </form>
      <div className="st-list">
        {songs?.map(s => (
          <button type="button" key={s.videoId} className="st-person" onClick={() => onPick(s)}>
            <span className="st-face"><Icon name="play" size={16} /></span>
            <span className="st-who"><b>{s.title}</b><small>{s.author}{s.duration > 0 ? ` · ${clock(s.duration)}` : ''}</small></span>
          </button>
        ))}
        {songs?.length === 0 && !busy && <p className="st-note">{t.stories.notFound}</p>}
      </div>
    </div>
  );
}
