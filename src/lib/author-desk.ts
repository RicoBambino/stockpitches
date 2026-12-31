import { z } from 'zod';
import type { CallDirection } from '@/lib/types';

/** What an author can add to a call. Nothing here is read when a call is scored. */
export const NOTE_LIMIT = 600;
/** Claims a reader can have open at once, so nobody can sit on every publication. */
export const MAX_OPEN_CLAIMS = 3;
export const EDITOR_EMAIL = 'editorial@stockpitches.com';

export type NoteKind = 'reply' | 'exit' | 'claim';
export type Verdict = 'right' | 'wrong';

export interface AuthorNote {
  callId: string;
  kind: NoteKind;
  /** Empty unless the note is about one claim. */
  claimId: string;
  body: string;
  verdict: Verdict | null;
  soldOn: string | null;
  /** When the author last told us. Shown beside anything they say about the past. */
  toldOn: string;
  /** Taken off the page by the editor. Only its author is shown this. */
  hidden?: true;
}

export interface AuthorVoice {
  verified: boolean;
  notes: AuthorNote[];
}
export const SILENT: AuthorVoice = { verified: false, notes: [] };

export const notesFor = (voice: AuthorVoice, callId: string) => voice.notes.filter((n) => n.callId === callId);

export interface DeskCall {
  id: string;
  ticker: string;
  companyName: string;
  direction: CallDirection;
  publishedAt: string;
  headline: string;
  claims: { id: string; statement: string }[];
}

export interface DeskPublication {
  slug: string;
  firm: string;
  code: string;
  feedHost: string;
  verified: boolean;
  /** Empty until we know the publication is theirs. */
  calls: DeskCall[];
  notes: AuthorNote[];
}

const CODE = 'stockpitches-verify-';
export const newProofCode = () =>
  CODE + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

const body = z
  .string()
  .max(NOTE_LIMIT * 2)
  .transform((s) =>
    s
      .replace(/\r\n?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  )
  .pipe(z.string().max(NOTE_LIMIT));
const callId = z.string().min(1).max(200);

export const NoteSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('reply'), callId, body: body.pipe(z.string().min(1)) }),
  z.object({ kind: z.literal('exit'), callId, soldOn: z.iso.date(), body: body.default('') }),
  z.object({
    kind: z.literal('claim'),
    callId,
    claimId: z.string().min(1).max(200),
    verdict: z.enum(['right', 'wrong']),
    body: body.default(''),
  }),
]);
export type NoteInput = z.infer<typeof NoteSchema>;

export const RemoveSchema = z.object({
  callId,
  kind: z.enum(['reply', 'exit', 'claim']),
  claimId: z.string().max(200).default(''),
});

/** Nobody sells before they publish, or tomorrow. */
export const possibleExit = (soldOn: string, publishedAt: string, today: string) =>
  soldOn >= publishedAt.slice(0, 10) && soldOn <= today;
