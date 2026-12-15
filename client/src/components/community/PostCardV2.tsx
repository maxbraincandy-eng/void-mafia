import { useState, useEffect, useRef, memo } from 'react';
import { mentionsToPlain } from '@/utils/mentions';
import { preparePlayback } from '@/lib/voiceCapture';
import { copyText } from '@/lib/clipboard';
import { FX_LABEL, type VoiceFx } from '@/lib/voiceFx';
import { AnimatePresence, motion } from 'framer-motion';
import { useT } from '@/store/langStore';
import { useAuthStore } from '@/store/authStore';
import { useCommunityStore } from '@/store/communityStore';
import { emitWithAck } from '@/lib/socket';
import type { CommunityPostV2, CommunityComment, Res } from '@/types/index';
import { Avatar, BadgeRow, MrMaxGlow, timeAgo, ModalShell, TextArea, TextInput, PillButton, Spinner } from '@/components/community/shared';
import { PollDisplay } from '@/components/community/PollDisplay';
import { VideoEmbed } from '@/components/community/VideoEmbed';
import { parseVideoLink, isVideo } from '@/lib/videoLink';
import { ReactionPicker } from './ReactionPicker';
import { PlayerName } from '@/components/ui/PlayerName';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { ImageStack } from '@/components/community/ImageStack';
import { useVerifiedTier } from '@/store/verifiedStore';
import { useMyLimits } from '@/store/vipStore';
import { GifPicker } from './GifPicker';
import { useSocialStore } from '@/store/socialStore';
import { OfficialBar, OfficialRing, OfficialMark, OFFICIAL_CARD } from './OfficialPost';

// ── Confirm dialog (კი/არა) ────────────────────────────────────────────
export function ConfirmDialog({ question, onYes, onNo }: { question: string; onYes: () => void; onNo: () => void }) {
  return (
    <ModalShell onClose={onNo} accent="purple">
      <p className="font-display font-bold text-white text-base mb-5 text-center leading-relaxed">{question}</p>
      <div className="flex gap-2.5">
        <button
          onClick={onYes}
          className="flex-1 py-3 rounded-xl font-display font-bold text-sm uppercase tracking-wider transition-all active:scale-[0.97]"
          style={{ background: 'linear-gradient(135deg, rgba(155,0,255,0.5), rgba(192,38,211,0.4))', border: '1px solid rgba(155,0,255,0.5)', color: '#fff' }}
        >
          კი
        </button>
        <button
          onClick={onNo}
          className="flex-1 py-3 rounded-xl font-display font-bold text-sm uppercase tracking-wider transition-all active:scale-[0.97]"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.6)' }}
        >
          არა
        </button>
      </div>
    </ModalShell>
  );
}

// ── Share-to-Story canvas render ───────────────────────────────────────
function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('img'));
    img.src = src;
  });
}

/** Renders a post as a 720×1280 story card (dark void bg, author, text, optional image). */
async function renderPostToStoryImage(post: CommunityPostV2): Promise<string> {
  const W = 720, H = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#160b2a'); g.addColorStop(0.5, '#0b0518'); g.addColorStop(1, '#05030e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // subtle orbs
  ctx.fillStyle = 'rgba(155,0,255,0.09)';
  ctx.beginPath(); ctx.arc(W - 60, 120, 220, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(0,229,255,0.05)';
  ctx.beginPath(); ctx.arc(40, H - 140, 260, 0, Math.PI * 2); ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(192,132,252,0.9)';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`@${post.authorName}`, W / 2, 170);

  let y = 240;
  // Post image (data URLs draw fine; skip external if it fails)
  if (post.imageUrl) {
    try {
      const img = await loadImg(post.imageUrl);
      const maxW = W - 120, maxH = 560;
      const sc = Math.min(maxW / img.width, maxH / img.height, 1);
      const dw = img.width * sc, dh = img.height * sc;
      ctx.save();
      const rx = (W - dw) / 2, ry = y, r = 24;
      ctx.beginPath();
      ctx.moveTo(rx + r, ry);
      ctx.arcTo(rx + dw, ry, rx + dw, ry + dh, r);
      ctx.arcTo(rx + dw, ry + dh, rx, ry + dh, r);
      ctx.arcTo(rx, ry + dh, rx, ry, r);
      ctx.arcTo(rx, ry, rx + dw, ry, r);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(img, rx, ry, dw, dh);
      ctx.restore();
      y += dh + 60;
    } catch { /* text-only fallback */ }
  }

  // Wrapped post text
  const text = mentionsToPlain(post.content ?? '').trim();
  if (text) {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '34px sans-serif';
    const maxWidth = W - 140;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const probe = line ? line + ' ' + w : w;
      if (ctx.measureText(probe).width > maxWidth && line) { lines.push(line); line = w; }
      else line = probe;
      if (lines.length >= 14) break;
    }
    if (line && lines.length < 14) lines.push(line);
    if (lines.length === 14) lines[13] = lines[13] + '…';
    const lh = 50;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i]!, W / 2, y + i * lh);
    }
  }

  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.font = '22px monospace';
  ctx.fillText('VOID MAFIA · COMMUNITY', W / 2, H - 70);

  let q = 0.82;
  let out = canvas.toDataURL('image/jpeg', q);
  while (out.length > 600_000 && q > 0.4) {
    q -= 0.12;
    out = canvas.toDataURL('image/jpeg', q);
  }
  return out;
}

const URL_RE = /(https?:\/\/[^\s]+)/g;
void URL_RE;

// ── Comments (threaded, likes, GIFs) ───────────────────────────────────
function CommentsSection({ postId, onOpenProfile, myProfileId }: { postId: string; onOpenProfile: (id: string) => void; myProfileId: string | undefined }) {
  const myLimits = useMyLimits();
  const t = useT();
  const { fetchComments, addComment, deleteComment } = useCommunityStore();
  // Admins and the owner can remove anybody's comment.
  const isStaff = useAuthStore(s => ['admin', 'owner'].includes(s.profile?.moderatorLevel ?? ''));
  const [comments, setComments] = useState<CommunityComment[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<CommunityComment | null>(null);
  const [showGif, setShowGif] = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const fetched = await fetchComments(postId);
      setComments(fetched);
      setLoading(false);
    })();
  }, [postId, fetchComments]);

  async function send(gifUrl?: string) {
    const content = draft.trim();
    if ((!content && !gifUrl) || sending) return;
    setSending(true);
    try {
      const comment = await addComment(postId, content, { parentId: replyTo?.id ?? null, gifUrl: gifUrl ?? null });
      setComments(prev => (prev ? [...prev, comment] : [comment]));
      setDraft('');
      setReplyTo(null);
    } finally { setSending(false); }
  }

  async function handleDelete(commentId: string) {
    try {
      await deleteComment(postId, commentId);
      setComments(prev => prev ? prev.filter(c => c.id !== commentId && c.parentId !== commentId) : prev);
    } catch {}
  }

  const { reactComment } = useCommunityStore();

  async function handleCommentReact(c: CommunityComment, emoji: string) {
    const wasMyReaction = c.myReaction;
    const oldReactions = { ...(c.reactions ?? {}) };
    const newReactions = { ...oldReactions };
    if (wasMyReaction) {
      newReactions[wasMyReaction] = Math.max(0, (newReactions[wasMyReaction] ?? 1) - 1);
      if (newReactions[wasMyReaction] === 0) delete newReactions[wasMyReaction];
    }
    const newMyReaction = wasMyReaction === emoji ? null : emoji;
    if (newMyReaction) newReactions[newMyReaction] = (newReactions[newMyReaction] ?? 0) + 1;
    setComments(prev => prev ? prev.map(x => x.id === c.id
      ? { ...x, reactions: newReactions, myReaction: newMyReaction }
      : x) : prev);
    try {
      const result = await reactComment(c.id, emoji);
      setComments(prev => prev ? prev.map(x => x.id === c.id
        ? { ...x, reactions: result.reactions, myReaction: result.myReaction }
        : x) : prev);
    } catch {}
  }

  const roots = (comments ?? []).filter(c => !c.parentId);
  const childrenOf = (id: string) => (comments ?? []).filter(c => c.parentId === id);

  const renderComment = (c: CommunityComment, isReply: boolean) => (
    <div key={c.id} className={`flex items-start gap-2 ${isReply ? 'ml-8' : ''}`}>
      <button onClick={() => onOpenProfile(c.authorId)} className="flex-shrink-0 active:scale-95 transition-transform">
        <Avatar avatar={c.authorAvatar} avatarUrl={c.authorAvatarUrl} size={isReply ? 20 : 24} />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <button onClick={() => onOpenProfile(c.authorId)} className="hover:opacity-80 transition-opacity">
            <PlayerName profileId={c.authorId} name={c.authorName} className="font-mono text-[12px] text-white/50" />
          </button>
          <span className="font-mono text-[12px] text-white/20">· {timeAgo(c.createdAt)}</span>
          {(c.authorId === myProfileId || isStaff) && (
            <button
              data-testid="comment-delete"
              onClick={() => { if (c.authorId !== myProfileId && !window.confirm('ამ კომენტარის წაშლა? (პასუხებიც წაიშლება)')) return; void handleDelete(c.id); }}
              className="ml-auto font-mono text-[12px] text-red-400/50 hover:text-red-400 transition-colors"
            >
              ✕
            </button>
          )}
        </div>
        {c.content && <p className="font-mono text-xs text-white/70 break-words">{renderContent(c.content, [], () => {}, name => {
            const n = name.toLowerCase();
            if (n === 'virtual-space') useSocialStore.getState().requestOpenSpace();
            else if (GANAB_MENTIONS.includes(n)) useSocialStore.getState().requestOpenGanab();
            else if (IQ_MENTIONS.includes(n)) useSocialStore.getState().requestOpenVoidIQ();
          })}</p>}
        {c.gifUrl && (
          <img src={c.gifUrl} alt="GIF" className="mt-1 rounded-lg max-w-[200px] max-h-[160px] object-cover border border-white/10" loading="lazy" />
        )}
        <div className="flex items-center gap-3 mt-0.5">
          <ReactionPicker
            commentId={c.id}
            myReaction={c.myReaction ?? null}
            reactions={c.reactions ?? {}}
            onReact={(emoji) => handleCommentReact(c, emoji)}
            compact
          />
          {!isReply && (
            <button
              onClick={() => setReplyTo(c)}
              className="font-mono text-[11px] text-white/30 hover:text-white/60 transition-colors"
            >
              ↩ პასუხი
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="mt-3 pt-3 border-t border-white/10 space-y-2.5">
      {loading ? (
        <Spinner color="#9b00ff" />
      ) : !comments || comments.length === 0 ? (
        <p className="font-mono text-[11px] text-white/25 text-center py-2">{t.community.feed.noComments}</p>
      ) : (
        <div className="space-y-2">
          {roots.map(c => (
            <div key={c.id} className="space-y-1.5">
              {renderComment(c, false)}
              {childrenOf(c.id).map(r => renderComment(r, true))}
            </div>
          ))}
        </div>
      )}

      {/* Reply-to bar */}
      {replyTo && (
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg"
          style={{ background: 'rgba(155,0,255,0.08)', borderLeft: '2px solid rgba(192,132,252,0.6)' }}>
          <p className="flex-1 font-mono text-[11px] text-white/45 truncate">↩ {replyTo.authorName}: {replyTo.content || '🎞 GIF'}</p>
          <button onClick={() => setReplyTo(null)} className="font-mono text-[11px] text-white/35">✕</button>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          onClick={() => setShowGif(true)}
          disabled={sending}
          className="flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center font-mono text-[10px] font-bold transition-all active:scale-90 disabled:opacity-40"
          style={{ background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.25)', color: '#00e5ff' }}
          title="GIF"
        >
          GIF
        </button>
        <div className="flex-1">
          <TextInput value={draft} onChange={setDraft} placeholder={replyTo ? `პასუხი ${replyTo.authorName}-ს…` : t.community.feed.commentPh} maxLength={myLimits.commentChars} mentions />
        </div>
        <PillButton onClick={() => send()} disabled={!draft.trim() || sending}>
          {t.community.feed.send}
        </PillButton>
      </div>

      <AnimatePresence>
        {showGif && <GifPicker onSelect={url => { send(url); }} onClose={() => setShowGif(false)} />}
      </AnimatePresence>
    </div>
  );
}

function ReportModal({ postId, onClose }: { postId: string; onClose: () => void }) {
  const t = useT();
  const reportPost = useCommunityStore(s => s.reportPost);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit() {
    if (!reason.trim() || submitting) return;
    setSubmitting(true);
    try { await reportPost(postId, reason.trim()); setSent(true); }
    finally { setSubmitting(false); }
  }

  return (
    <ModalShell onClose={onClose} accent="purple">
      <h3 className="font-display font-bold text-white text-lg mb-4">{t.community.feed.reportTitle}</h3>
      {sent ? (
        <p className="font-mono text-sm text-white/60">{t.community.feed.reportSent}</p>
      ) : (
        <div className="space-y-3">
          <TextArea value={reason} onChange={setReason} placeholder={t.community.feed.reportReasonPh} maxLength={500} rows={4} />
          <button
            onClick={handleSubmit} disabled={!reason.trim() || submitting}
            className="w-full py-3 rounded-xl font-display font-semibold text-sm uppercase tracking-wider transition-all active:scale-[0.98] disabled:opacity-40"
            style={{ background: 'linear-gradient(135deg, rgba(155,0,255,0.4), rgba(0,245,255,0.25))', border: '1px solid rgba(155,0,255,0.4)', color: '#fff' }}
          >
            {submitting ? '…' : t.community.feed.report}
          </button>
        </div>
      )}
    </ModalShell>
  );
}

// Mentions/hashtags may contain Georgian letters (U+10A0–U+10FF), so the
// tokenizer includes that range alongside \w and the hyphen.
const GANAB_MENTIONS = ['ganabsimulator', 'ganab-simulator', 'განაბ-სიმულატორი', 'განაბური-სიმულატორი', 'განაბსიმულატორი'];
// @-mentions that open VOID IQ (typed like @ganabsimulator).
const IQ_MENTIONS = ['voidiq', 'void-iq', 'iqtest', 'iq-test', 'iq', 'ვოიდ-იქ', 'აიქიუ'];

// "Void-IQ" / "VoidIQ" / "IQ test" / "IQtest" → blue link that opens VOID IQ.
const IQ_LINK_RE = /^(void[\s-]?iq|iq[\s-]?test)$/i;

function renderContent(content: string, hashtags: string[], onHashtag: (tag: string) => void, onMention: (name: string) => void) {
  const parts = content.split(/(@\[[^\]]{1,40}\]\([^)\s]{1,64}\)|#[\wႠ-ჿ]+|@[\wႠ-ჿ-]+|https?:\/\/[^\s]+|void[\s-]?iq|iq[\s-]?test)/gi);
  return parts.map((part, i) => {
    if (part && IQ_LINK_RE.test(part)) {
      return (
        <button key={i} onClick={() => useSocialStore.getState().requestOpenVoidIQ()}
          className="font-mono text-xs font-bold transition-colors"
          style={{ color: '#4d9fff', textShadow: '0 0 8px rgba(77,159,255,0.55)' }}>
          {part}
        </button>
      );
    }
    const tok = /^@\[([^\]]{1,40})\]\(([^)\s]{1,64})\)$/.exec(part ?? '');
    if (tok) {
      return (
        <button key={i} data-testid="mention-link" onClick={() => useSocialStore.getState().openProfile(tok[2]!)}
          className="font-mono text-xs transition-colors" style={{ color: '#c084fc', fontWeight: 600 }}>
          @{tok[1]}
        </button>
      );
    }
    if (part.startsWith('#')) {
      const tag = part.slice(1);
      return (
        <button key={i} onClick={() => onHashtag(tag)} className="font-mono text-xs transition-colors" style={{ color: '#00f5ff' }}>
          {part}
        </button>
      );
    }
    if (part.startsWith('@')) {
      const name = part.slice(1);
      const isSpace = name.toLowerCase() === 'virtual-space';
      const isGanab = GANAB_MENTIONS.includes(name.toLowerCase());
      const isIq = IQ_MENTIONS.includes(name.toLowerCase());
      return (
        <button key={i} onClick={() => onMention(name)} className="font-mono text-xs transition-colors"
          style={isSpace
            ? { color: '#00d4ff', textShadow: '0 0 8px rgba(0,212,255,0.7), 0 0 16px rgba(0,212,255,0.4)' }
            : isGanab
            ? { color: '#4d9fff', fontWeight: 700, textShadow: '0 0 8px rgba(77,159,255,0.6)' }
            : isIq
            ? { color: '#4fb8ff', fontWeight: 700, textShadow: '0 0 8px rgba(79,184,255,0.6)' }
            : { color: '#c084fc' }
          }>
          {part}
        </button>
      );
    }
    if (/^https?:\/\//.test(part)) {
      return (
        <a key={i} href={part} target="_blank" rel="noopener noreferrer"
          className="font-mono text-xs underline underline-offset-2 break-all"
          style={{ color: '#60a5fa' }}>
          {part}
        </a>
      );
    }
    return <span key={i}>{part}</span>;
  });
}


export const PostCardV2 = memo(function PostCardV2({
  post: initialPost, onOpenProfile, lazy,
}: {
  post: CommunityPostV2;
  onOpenProfile: (playerId: string) => void;
  /** Below the fold in a long list: the browser may skip rendering it until it nears the viewport. */
  lazy?: boolean;
}) {
  const t = useT();
  // Subscribe directly so like/save/comment updates show instantly without relying on parent re-render
  const post = useCommunityStore(s => s.feedV2Posts.find(p => p.id === initialPost.id) ?? initialPost);
  const profile = useAuthStore(s => s.profile);
  // Actions are stable store functions: picking them one by one keeps this card
  // from re-rendering on every unrelated store change.
  const toggleReaction = useCommunityStore(s => s.toggleReaction);
  const deletePost = useCommunityStore(s => s.deletePost);
  const toggleSave = useCommunityStore(s => s.toggleSave);
  const setActiveHashtag = useCommunityStore(s => s.setActiveHashtag);
  const editPost = useCommunityStore(s => s.editPost);
  const isMrMax = post.authorBadges?.includes('owner');
  // The official account's posts (and any post carrying a kind) get the frame, the bar and the ring.
  const isOfficial = Boolean(post.official);
  const authorTier = useVerifiedTier(post.authorId);
  const myLimits = useMyLimits();
  const isMod = profile?.isModerator ?? false;
  const isOwn = post.authorId === profile?.id;

  const [showComments, setShowComments] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showModMenu, setShowModMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pollVoting, setPollVoting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmShare, setConfirmShare] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [sharedOk, setSharedOk] = useState(false);
  const [hearts, setHearts] = useState<number[]>([]);
  // Post Boost perk. The button is only drawn on your own posts and only when
  // you hold a boost, so nothing here advertises an item to someone who cannot
  // use it on this post anyway.
  const [boosts, setBoosts] = useState(0);
  const [boosting, setBoosting] = useState(false);
  const [boostedUntil, setBoostedUntil] = useState<number | null>(post.boostedUntil ?? null);
  useEffect(() => {
    if (!isOwn) return;
    let alive = true;
    emitWithAck<undefined, any>('perks:get')
      .then(r => { if (alive && r?.ok) setBoosts(Number(r.data?.perks?.postBoosts ?? 0)); })
      .catch(() => { /* no button */ });
    return () => { alive = false; };
  }, [isOwn]);

  const boostThisPost = async () => {
    if (boosting) return;
    setBoosting(true);
    try {
      const r = await emitWithAck<{ postId: string }, any>('community:boost_post', { postId: post.id });
      if (r?.ok) { setBoostedUntil(r.data.boostedUntil); setBoosts(r.data.left); }
    } catch { /* the count simply stays as it was */ }
    finally { setBoosting(false); }
  };
  const boostActive = boostedUntil != null && boostedUntil > Date.now();
  const lastImgTapRef = useRef(0);
  const heartIdRef = useRef(0);
  const votePoll = useCommunityStore(s => s.votePoll);

  async function handleVote(optionId: string) {
    setPollVoting(true);
    try { await votePoll(post.id, optionId); } finally { setPollVoting(false); }
  }

  // Double-tap post media → ❤️ reaction with a floating heart burst
  function handleMediaTap() {
    const now = Date.now();
    if (now - lastImgTapRef.current < 320) {
      lastImgTapRef.current = 0;
      if (post.myReaction !== '❤️') toggleReaction(post.id, '❤️');
      const id = heartIdRef.current++;
      setHearts(h => [...h, id]);
      navigator.vibrate?.(30);
      setTimeout(() => setHearts(h => h.filter(x => x !== id)), 900);
    } else {
      lastImgTapRef.current = now;
    }
  }

  async function handleShareToStory() {
    setConfirmShare(false);
    setSharing(true);
    try {
      const imageUrl = await renderPostToStoryImage(post);
      const res = await emitWithAck<{ imageUrl: string; caption: string }, Res<unknown>>('community:story_create', { imageUrl, caption: '' });
      if ((res as any).ok) {
        setSharedOk(true);
        setTimeout(() => setSharedOk(false), 2500);
      }
    } catch { /* ignore */ }
    finally { setSharing(false); }
  }

  async function handleSaveEdit() {
    if (!editDraft.trim() || savingEdit) return;
    setSavingEdit(true);
    try {
      await editPost(post.id, editDraft.trim());
      setEditing(false);
    } catch { /* keep editing open */ }
    finally { setSavingEdit(false); }
  }

  const cardBorder = isMrMax ? 'rgba(214,180,92,0.32)' : 'rgba(255,255,255,0.085)';
  const cardBg = isMrMax ? 'linear-gradient(145deg, rgba(214,180,92,0.055), rgba(21,23,32,0.96) 42%)' : 'linear-gradient(145deg, rgba(255,255,255,0.035), rgba(21,23,32,0.96) 38%)';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border px-3.5 pt-3.5 pb-1.5 space-y-3 shadow-[0_8px_28px_rgba(0,0,0,0.16)]"
      style={{ ...(isOfficial ? { borderColor: cardBorder, background: cardBg, ...OFFICIAL_CARD } : { borderColor: cardBorder, background: cardBg }), ...(lazy && !showModMenu ? { contentVisibility: 'auto', containIntrinsicSize: 'auto 320px' } : null) }}
      data-official={isOfficial ? '1' : undefined}
    >
      {isOfficial && <OfficialBar kind={post.newsKind} />}
      {post.isPinned && (
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[12px] uppercase tracking-widest text-white/40">📌 {t.community.feed.pinned}</span>
        </div>
      )}

      {/* Boosted marker — shown to everyone, so a post at the top of the feed
          explains why it is there instead of looking like favouritism. */}
      {boostActive && (
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[12px] uppercase tracking-widest" style={{ color: 'rgba(34,211,238,0.65)' }}>
            🚀 აწეული
          </span>
        </div>
      )}

      {/* Author row: avatar, name + badges, time — all on one line; the ⋯ menu holds the rest. */}
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => onOpenProfile(post.authorId)} className="flex items-center gap-2.5 min-w-0 active:scale-[0.98] transition-transform">
          <OfficialRing active={isOfficial} size={38}>
            <Avatar avatar={post.authorAvatar} avatarUrl={post.authorAvatarUrl} size={38} userId={post.authorId || undefined} />
          </OfficialRing>
          <div className="flex items-center gap-1.5 min-w-0 text-left">
            {isMrMax ? (
              <MrMaxGlow><span className="font-mono text-[13px] text-yellow-300 font-bold truncate block">{post.authorName}</span></MrMaxGlow>
            ) : (
              // PlayerName draws the badge itself; it is suppressed here so the
              // two branches share ONE badge in one position.
              <PlayerName profileId={post.authorId} name={post.authorName} verified={false} className="font-mono text-[13px] font-semibold text-white/90 truncate" />
            )}
            {isOfficial && !isMrMax && <OfficialMark />}
            {authorTier && <VerifiedBadge size={13} tone={authorTier === 'owner' ? 'owner' : 'staff'} />}
            {post.authorBadges?.length > 0 && <BadgeRow badges={post.authorBadges} />}
            <span className="font-mono text-[11.5px] text-white/35 whitespace-nowrap flex-shrink-0">
              · {timeAgo(post.createdAt)}{post.editedAt && <span className="text-white/25" title="შესწორებულია"> · შესწ.</span>}
            </span>
          </div>
        </button>
        <div className="relative flex-shrink-0 -mr-1.5">
          {copied && <span className="absolute right-full top-1/2 -translate-y-1/2 mr-1 whitespace-nowrap font-mono text-[10px]" style={{ color: 'rgba(74,222,128,0.9)' }}>დაკოპირდა</span>}
          <button onClick={() => setShowModMenu(v => !v)} aria-label="მეტი" aria-expanded={showModMenu}
            className="flex h-10 w-10 items-center justify-center rounded-full text-white/40 hover:text-white/70 active:bg-white/10 transition-colors">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
          </button>
          {showModMenu && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setShowModMenu(false)} />
              <div role="menu" className="absolute right-0 top-full z-30 mt-0.5 w-56 rounded-2xl border border-white/10 p-1.5 backdrop-blur-xl" style={{ background: 'rgba(14,8,30,0.98)', boxShadow: '0 14px 36px rgba(0,0,0,0.6)' }}>
                {([
                  post.content?.trim() ? { k: 'copy', icon: '📋', label: 'ტექსტის კოპირება', run: async () => { setCopied(await copyText(mentionsToPlain(post.content))); setTimeout(() => setCopied(false), 2000); } } : null,
                  { k: 'story', icon: '📤', label: 'Story-ზე გაზიარება', run: () => setConfirmShare(true) },
                  isOwn && boosts > 0 && !boostActive ? { k: 'boost', icon: '🚀', label: `აწევა (${boosts})`, run: () => { void boostThisPost(); } } : null,
                  isOwn ? { k: 'edit', icon: '✏️', label: 'რედაქტირება', run: () => { setEditDraft(post.content); setEditing(true); } } : null,
                  isOwn ? { k: 'del', icon: '🗑', label: t.community.feed.delete.replace(/^[^\p{L}]+/u, ''), danger: true, run: () => { deletePost(post.id); } } : null,
                  isMod ? { k: 'pin', icon: '📌', label: t.community.moderation.pinPost, run: () => {} } : null,
                  isMod ? { k: 'feat', icon: '⭐', label: t.community.moderation.featurePost, run: () => {} } : null,
                  isMod ? { k: 'hide', icon: '🙈', label: t.community.moderation.hidePost, danger: true, run: () => {} } : null,
                  !isOwn ? { k: 'report', icon: '🚩', label: 'რეპორტი', danger: true, run: () => setShowReport(true) } : null,
                ] as ({ k: string; icon: string; label: string; danger?: boolean; run: () => void } | null)[]).filter(Boolean).map(it => (
                  <button key={it!.k} role="menuitem" onClick={() => { setShowModMenu(false); void it!.run(); }}
                    className="flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] active:bg-white/10 hover:bg-white/5"
                    style={{ color: it!.danger ? 'rgba(255,120,130,0.9)' : 'rgba(255,255,255,0.82)' }}>
                    <span className="w-5 text-center text-[15px]">{it!.icon}</span>{it!.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Content — or inline edit mode */}
      {editing ? (
        <div className="space-y-2">
          <TextArea value={editDraft} onChange={setEditDraft} maxLength={myLimits.postChars} rows={4} placeholder="" />
          <div className="flex gap-2 justify-end">
            <button onClick={() => setEditing(false)}
              className="px-3 py-1.5 rounded-lg font-mono text-[11px] text-white/40 border border-white/10">
              გაუქმება
            </button>
            <button onClick={handleSaveEdit} disabled={!editDraft.trim() || savingEdit}
              className="px-4 py-1.5 rounded-lg font-mono text-[11px] font-bold disabled:opacity-40"
              style={{ background: 'rgba(155,0,255,0.25)', border: '1px solid rgba(155,0,255,0.4)', color: '#c084fc' }}>
              {savingEdit ? '…' : '💾 შენახვა'}
            </button>
          </div>
        </div>
      ) : (
        <p className="font-mono text-[15px] leading-[1.5] text-white/85 whitespace-pre-wrap break-words">
          {renderContent(post.content, post.hashtags ?? [], tag => { setActiveHashtag(tag); setShowModMenu(false); }, name => {
            const n = name.toLowerCase();
            if (n === 'virtual-space') useSocialStore.getState().requestOpenSpace();
            else if (GANAB_MENTIONS.includes(n)) useSocialStore.getState().requestOpenGanab();
            else if (IQ_MENTIONS.includes(n)) useSocialStore.getState().requestOpenVoidIQ();
          })}
        </p>
      )}

      {/*
        The video, from the video field or from a link pasted into the text.
        The explicit field wins: somebody who filled it in meant that one, and a
        caption may well mention a second link they did not mean to embed.
      */}
      {(() => {
        const explicit = parseVideoLink(post.videoUrl);
        // A link found in the caption only counts if it is a video. Any other
        // URL somebody happens to mention is not an invitation to embed it.
        const fromText = explicit ? null : parseVideoLink(post.content);
        const link = explicit ?? (isVideo(fromText) ? fromText : null);
        // VideoEmbed falls back to a card of its own when a service cannot be
        // played here, so there is no second branch to keep in step.
        return link ? <VideoEmbed link={link} /> : null;
      })()}

      {/* Media — double-tap to ❤️ */}
      {(post.imageUrl || post.gifUrl) && (
        <div className="relative" onClick={handleMediaTap} onDoubleClick={e => e.preventDefault()}>
          {post.imageUrl && <ImageStack post={post} />}
          {post.gifUrl && (
            <img src={post.gifUrl} alt="GIF" className="w-full rounded-xl border border-white/10 object-cover max-h-60 select-none" loading="lazy" decoding="async" draggable={false} />
          )}
          <AnimatePresence>
            {hearts.map(id => (
              <motion.span
                key={id}
                initial={{ opacity: 0, scale: 0.4, y: 0 }}
                animate={{ opacity: [0, 1, 1, 0], scale: [0.4, 1.5, 1.2], y: -70 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.85, ease: 'easeOut' }}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                style={{ fontSize: 64, filter: 'drop-shadow(0 0 16px rgba(255,45,85,0.8))' }}
              >
                ❤️
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
      )}

      {post.audioUrl && (
        <div style={{ marginTop: 8, borderRadius: 12, overflow: 'hidden' }}>
          <audio src={post.audioUrl} controls onPlay={preparePlayback} style={{ width: '100%', height: 36 }} />
          {/* A changed voice says so. Hiding it would make this a tool for
              sounding like somebody else. */}
          {post.audioFx && (
            <p className="font-mono text-[10px] mt-1" style={{ color: 'rgba(192,132,252,0.85)' }}>
              🎭 შეცვლილი ხმა · {FX_LABEL[post.audioFx as VoiceFx] ?? post.audioFx}
            </p>
          )}
        </div>
      )}

      {/* Recommendation card */}
      {post.recTitle && (
        <div className="rounded-xl border border-white/10 p-3 flex items-center gap-3" style={{ background: 'rgba(155,0,255,0.08)' }}>
          {post.imageUrl && <img src={post.imageUrl} alt="" loading="lazy" decoding="async" className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />}
          <div className="min-w-0">
            {post.recCategory && (
              <span className="font-mono text-[12px] uppercase tracking-widest text-white/35">{post.recCategory}</span>
            )}
            <p className="font-display font-bold text-white text-sm truncate">{post.recTitle}</p>
          </div>
        </div>
      )}

      {/* Poll */}
      {post.poll && <PollDisplay post={post} onVote={handleVote} voting={pollVoting} />}

      {/* Hashtags */}
      {post.hashtags?.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {post.hashtags.map(tag => (
            <button key={tag} onClick={() => setActiveHashtag(tag)}
              className="font-mono text-[12px] px-2 py-0.5 rounded-full transition-colors"
              style={{ color: '#00f5ff', background: 'rgba(0,245,255,0.08)', border: '1px solid rgba(0,245,255,0.2)' }}>
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* Action row: reactions · comments · save, three equal targets. Tap = quick ❤️, hold = picker. */}
      <div className="-mx-1 grid grid-cols-3 border-t border-white/[0.06] pt-1">
        <ReactionPicker
          quick
          postId={post.id}
          myReaction={post.myReaction ?? null}
          reactions={post.reactions ?? (post.likedByMe ? { '❤️': post.likesCount } : {})}
          onReact={(emoji) => toggleReaction(post.id, emoji)}
        />
        <button
          onClick={() => setShowComments(v => !v)}
          aria-label={t.community.feed.comments}
          aria-expanded={showComments}
          className="flex h-10 items-center justify-center gap-1.5 rounded-xl font-mono text-[13px] transition-colors active:bg-white/5 active:scale-95"
          style={{ color: showComments ? '#c4b5fd' : 'rgba(255,255,255,0.5)' }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" /></svg>
          {post.commentsCount > 0 && <span>{post.commentsCount}</span>}
        </button>
        <button
          onClick={() => toggleSave(post.id)}
          aria-label={post.savedByMe ? t.community.feed.saved : t.community.feed.save}
          aria-pressed={!!post.savedByMe}
          className="flex h-10 items-center justify-center rounded-xl transition-colors active:bg-white/5 active:scale-95"
          style={{ color: post.savedByMe ? '#00f5ff' : 'rgba(255,255,255,0.5)' }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill={post.savedByMe ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
        </button>
      </div>
      {(sharing || sharedOk) && <p className="text-center font-mono text-[11px]" style={{ color: sharedOk ? '#00ff88' : 'rgba(255,255,255,0.4)' }}>{sharing ? '…' : '✓ გაზიარდა'}</p>}

      {showComments && <CommentsSection postId={post.id} onOpenProfile={onOpenProfile} myProfileId={profile?.id} />}

      <AnimatePresence>
        {showReport && <ReportModal postId={post.id} onClose={() => setShowReport(false)} />}
        {confirmShare && (
          <ConfirmDialog
            question="დარწმუნებული ხართ რომ გინდათ ამ პოსტის Story-ზე გადაზიარება?"
            onYes={handleShareToStory}
            onNo={() => setConfirmShare(false)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
});
