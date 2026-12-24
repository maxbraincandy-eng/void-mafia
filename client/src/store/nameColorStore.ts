import { create } from 'zustand';
import { useEffect } from 'react';
import { emitWithAck } from '@/lib/socket';
import { getNameColorById, type OwnerShine } from '@/constants/cosmetics';
import type { Res } from '@/types/index';

export type StaffLevel = 'admin' | 'owner' | 'sr';
// Staff flags age out so a fresh promotion/demotion shows up without a reload.
const STAFF_TTL_MS = 3 * 60_000;

// App-wide resolver for players' equipped name-color ids.
// Names are rendered in many places carrying only a profileId; this store
// batches lookups via `cosmetics:name_colors` and caches the result so a
// player's chosen color shows everywhere (feed, chat, lounge, game, profile).

interface NameColorState {
  // profileId -> equipped color id (e.g. 'nc_gold'), or null once resolved with none
  colors: Record<string, string | null>;
  // profileId -> 'admin'|'owner' for staff only; resolved-with-none = null. `at` drives the TTL.
  staff: Record<string, StaffLevel | null>;
  staffAt: Record<string, number>;
  // owners who chose a moving name
  shine: Record<string, OwnerShine | null>;
  setShine: (profileId: string, shine: OwnerShine | null) => void;
  request: (profileId: string) => void;
  // Set immediately (e.g. when the current user equips a color)
  setLocal: (profileId: string, colorId: string | null) => void;
}

const pending = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export const useNameColorStore = create<NameColorState>((set, get) => ({
  colors: {},
  staff: {},
  staffAt: {},
  shine: {},
  setShine: (profileId, shine) => set(s => ({ shine: { ...s.shine, [profileId]: shine } })),

  request: (profileId: string) => {
    if (!profileId) return;
    const { colors } = get();
    // Already resolved (color id or explicit null) or already queued → skip
    const at = get().staffAt[profileId];
    if ((profileId in colors && at && Date.now() - at < STAFF_TTL_MS) || pending.has(profileId)) return;
    pending.add(profileId);
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      const ids = Array.from(pending);
      pending.clear();
      if (ids.length === 0) return;
      emitWithAck<{ profileIds: string[] }, Res<{ colors: Record<string, string>; staff: Record<string, StaffLevel>; shine?: Record<string, OwnerShine> }>>('cosmetics:name_styles', { profileIds: ids })
        .then(res => {
          const map = res.ok ? res.data.colors : {};
          const staffMap = res.ok ? res.data.staff : {};
          const shineMap = res.ok ? res.data.shine ?? {} : {};
          const now = Date.now();
          set(s => {
            const next = { ...s.colors };
            const nextStaff = { ...s.staff };
            const nextAt = { ...s.staffAt };
            const nextShine = { ...s.shine };
            for (const id of ids) {
              nextShine[id] = shineMap[id] ?? null;
              next[id] = map[id] ?? null; // cache misses as null
              nextStaff[id] = staffMap[id] ?? null;
              nextAt[id] = now;
            }
            return { colors: next, staff: nextStaff, staffAt: nextAt, shine: nextShine };
          });
        })
        .catch(() => {
          // On failure, mark as resolved-null so we don't hammer the server
          set(s => {
            const next = { ...s.colors };
            const nextAt = { ...s.staffAt };
            for (const id of ids) { if (!(id in next)) next[id] = null; nextAt[id] = Date.now(); }
            return { colors: next, staffAt: nextAt };
          });
        });
    }, 60);
  },

  setLocal: (profileId: string, colorId: string | null) => {
    if (!profileId) return;
    set(s => ({ colors: { ...s.colors, [profileId]: colorId } }));
  },
}));

/**
 * Resolve a player's equipped name color to a hex string (or null).
 * Triggers a batched fetch on first use for an unknown profile.
 */
export function useNameColor(profileId?: string | null): string | null {
  const colorId = useNameColorStore(s => (profileId ? s.colors[profileId] : undefined));
  useEffect(() => {
    if (profileId) useNameColorStore.getState().request(profileId);
  }, [profileId]);
  return colorId ? getNameColorById(colorId) : null;
}

/**
 * Admin/owner flag for a profile (null for everybody else, guests and bots
 * included). Shares the batched fetch with the colours and refreshes after a
 * short TTL whenever a name is mounted again.
 */
export function useStaffLevel(profileId?: string | null): StaffLevel | null {
  const level = useNameColorStore(s => (profileId ? s.staff[profileId] : undefined));
  useEffect(() => {
    if (profileId) useNameColorStore.getState().request(profileId);
  }, [profileId]);
  return level ?? null;
}

/** The moving colour an owner picked, or null. Comes with the same batched fetch as the staff flag. */
export function useOwnerShine(profileId?: string | null): OwnerShine | null {
  const shine = useNameColorStore(s => (profileId ? s.shine[profileId] : undefined));
  useEffect(() => {
    if (profileId) useNameColorStore.getState().request(profileId);
  }, [profileId]);
  return shine ?? null;
}
