// Loads the NBA "tonight" page data (data/nba/tonight.json), which nba-local (Projects/nba-local, `tonight.py`) writes on
// slate days. Read at build time, like the scorecard. Never fabricates: a missing, unreadable or wrong-shaped file is
// treated as no data, which the page renders as "No live board right now".
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface TonightGame { game: string; away: string; home: string; tip: string | null; locked: boolean }
export interface TonightChange {
  time: string; player: string; team: string; salary: number | null;
  old: string | null; new: string | null; source: 'DraftKings' | 'ESPN';
}
export interface TonightAbsorber {
  player: string; salary: number | null; avg_min: number | null; exp_min: number | null;
  proj: number | null; value: number | null; confirmed_starter: boolean | null;
}
export interface TonightOut {
  player: string; team: string; salary: number | null; avg_min: number | null;
  spread: { teammates: number; min_gain: number | null; max_gain: number | null };
  absorbers: TonightAbsorber[];
}
export interface TonightBoardRow {
  rank: number; player: string; team: string; position: string | null; salary: number | null;
  avg_min: number | null; exp_min: number | null; proj: number | null; floor: number | null; ceil: number | null;
  value: number | null; status: string | null; starter: boolean | null; flags: string[];
}
export interface TonightPending { player: string; team: string; status: string; avg_min: number | null; salary: number | null }
export interface TonightSwingRow { rank: number; player: string; team: string; salary: number | null; proj: number | null; value: number | null }
export interface TonightDisagree {
  player: string; team: string; salary: number | null; avg_min: number | null;
  draftkings: string | null; espn: string | null; counted_as: string | null;
}
export interface Tonight {
  schema_version: 1;
  generated_at: string;
  slate_date: string;
  draft_group_id: number;
  as_of: { draftkings: string | null; espn: string | null };
  final: boolean;
  games: TonightGame[];
  changes: TonightChange[];
  minutes: TonightOut[];
  board: TonightBoardRow[];
  board_changed_at: string | null;
  pending: TonightPending[];
  swing: { applies: boolean; rows: TonightSwingRow[]; leaves: string[]; enters: string[] };
  // added 12-02; older files don't have it, so the page treats it as optional
  disagree?: TonightDisagree[];
  sources: string[];
}

// Resolved from the project root, not import.meta.url (see nba-record.ts: the Vercel prerender runs a bundled copy).
export const TONIGHT_URL = pathToFileURL(resolve(process.cwd(), 'data/nba/tonight.json'));

const isArr = (v: unknown) => Array.isArray(v);

// Reads one tonight.json-shaped file (the live file, or a night's archive copy under data/nba/tonight/). Null when it is
// missing, unreadable or the wrong shape.
export function readTonightFile(path: string | URL): Tonight | null {
  try {
    if (!existsSync(path)) return null;
    const d = JSON.parse(readFileSync(path, 'utf-8'));
    if (!d || typeof d !== 'object' || d.schema_version !== 1) return null;
    if (typeof d.slate_date !== 'string' || typeof d.generated_at !== 'string' || !d.as_of || !d.swing) return null;
    if (![d.games, d.changes, d.minutes, d.board, d.pending, d.sources, d.swing.rows].every(isArr)) return null;
    if (!d.minutes.every((m: any) => m && m.spread && isArr(m.absorbers))) return null;
    if (d.disagree !== undefined && !isArr(d.disagree)) d.disagree = [];
    return d as Tonight;
  } catch {
    return null;
  }
}

export function loadTonight(): Tonight | null {
  // NBA_TONIGHT_FILE lets you preview the page against another file without touching data/nba/.
  const override = process.env.NBA_TONIGHT_FILE;
  return readTonightFile(override ? override : TONIGHT_URL);
}

const ET = 'America/New_York';

// Today's date in ET (YYYY-MM-DD) when the page is built. NBA_TONIGHT_TODAY overrides it for previews.
export function todayET(now: Date = new Date()): string {
  return process.env.NBA_TONIGHT_TODAY || new Intl.DateTimeFormat('en-CA', { timeZone: ET, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function timeET(iso: string | null | undefined): string {
  if (!iso) return 'n/a';
  return new Date(iso).toLocaleTimeString('en-US', { timeZone: ET, hour: 'numeric', minute: '2-digit' });
}

// "Dec 14, 2026"
export function dateShort(ymd: string): string {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: ET, month: 'short', day: 'numeric', year: 'numeric' });
}

export function dateLong(ymd: string): string {
  // a plain date: noon UTC keeps it on the same calendar day in every US zone
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: ET, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
