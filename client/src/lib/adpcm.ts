/**
 * IMA ADPCM, 4 bits a sample: the voice that travels through our own server when two phones cannot reach each other
 * directly (services/p2pRelay.ts). 16 000 samples a second become 8 000 bytes a second — speech quality, a few times
 * lighter than raw sound, and simple enough to need no library.
 *
 * A chunk carries its own starting state (the predictor and the step index), so a chunk that is lost on the way costs
 * 40 ms of sound and nothing after it: the next one decodes on its own.
 */
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];

export const SAMPLE_RATE = 16_000;
/** 40 ms of sound a chunk. */
export const CHUNK = 640;
/** The header: predictor (int16) + step index (uint8). */
export const HEADER = 3;
export const CHUNK_BYTES = HEADER + CHUNK / 2;

export interface AdpcmState { pred: number; idx: number }
export const newState = (): AdpcmState => ({ pred: 0, idx: 0 });

const clamp16 = (v: number): number => (v > 32767 ? 32767 : v < -32768 ? -32768 : v);

/** `CHUNK` samples (−1…1) → one packet. The state is carried on to the next chunk. */
export function encodeChunk(samples: Float32Array, st: AdpcmState): Uint8Array {
  const out = new Uint8Array(CHUNK_BYTES);
  const dv = new DataView(out.buffer);
  dv.setInt16(0, st.pred, true);
  out[2] = st.idx;
  let hi = false, byte = 0, o = HEADER;
  for (let i = 0; i < CHUNK; i++) {
    const s = clamp16(Math.round((samples[i] ?? 0) * 32767));
    let diff = s - st.pred, sign = 0;
    if (diff < 0) { sign = 8; diff = -diff; }
    let step = STEP[st.idx]!, code = 0, vp = step >> 3;
    if (diff >= step) { code |= 4; diff -= step; vp += step; }
    step >>= 1;
    if (diff >= step) { code |= 2; diff -= step; vp += step; }
    step >>= 1;
    if (diff >= step) { code |= 1; vp += step; }
    st.pred = clamp16(st.pred + (sign ? -vp : vp));
    code |= sign;
    st.idx = Math.max(0, Math.min(88, st.idx + IDX[code]!));
    if (!hi) { byte = code; hi = true; } else { out[o++] = byte | (code << 4); hi = false; }
  }
  return out;
}

/** One packet → `CHUNK` samples, or null when it is not one of ours. */
export function decodeChunk(bytes: Uint8Array): Float32Array | null {
  if (bytes.length !== CHUNK_BYTES) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pred = dv.getInt16(0, true), idx = Math.min(88, bytes[2]!);
  const out = new Float32Array(CHUNK);
  for (let i = 0; i < CHUNK; i++) {
    const b = bytes[HEADER + (i >> 1)]!;
    const code = i & 1 ? b >> 4 : b & 15;
    const step = STEP[idx]!;
    let vp = step >> 3;
    if (code & 4) vp += step;
    if (code & 2) vp += step >> 1;
    if (code & 1) vp += step >> 2;
    pred = clamp16(pred + (code & 8 ? -vp : vp));
    idx = Math.max(0, Math.min(88, idx + IDX[code]!));
    out[i] = pred / 32768;
  }
  return out;
}
