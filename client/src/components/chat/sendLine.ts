import { emitWithAck } from '@/lib/socket';

/** Sends a chat line: null when it went, else why not (the server's Georgian reason — a frozen room, slow mode — as is). */
export async function sendLine(event: string, data: object): Promise<string | null> {
  try {
    const r = await emitWithAck<any, any>(event, data);
    if (r?.ok) return null;
    return /[\u10A0-\u10FF]/.test(String(r?.error ?? '')) ? String(r.error) : 'ვერ გაიგზავნა';
  } catch { return 'ვერ გაიგზავნა'; }
}
