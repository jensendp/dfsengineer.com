// T35: each night's tonight page kept as a dated archive page, /nba/tonight/<date>/, with the next morning's results.
// The archive files are the final versions nba-local writes to data/nba/tonight/<slate_date>.json (the same bytes as
// tonight.json's final). The results come from data/nba/scorecard.json (loadRecord), joined by slate_date + player +
// salary. Nothing else: every word on the pages is fixed text or a value from these two files.
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadRecord } from './nba-record';
import { readTonightFile } from './nba-tonight';
import type { Tonight } from './nba-tonight';

// Resolved from the project root, like the other data files (see nba-record.ts).
export const ARCHIVE_DIR = resolve(process.cwd(), 'data/nba/tonight');
const FILE_RE = /^(\d{4}-\d{2}-\d{2})\.json$/;

export interface ScoreRow {
  slate_date: string; player: string; salary: number | null;
  exp_min: number | null; proj_fpts: number | null;
  played: number | boolean | null; actual_min: number | null; actual_fpts: number | null; dnp_reason: string | null;
}

export interface Result {
  played: boolean;
  actual_min: number | null;
  actual_fpts: number | null;
}

export interface Night {
  date: string;
  tonight: Tonight;
  graded: boolean;                       // the scorecard has rows for this slate_date
  result: (player: string, salary: number | null) => Result | null;
  summary: string | null;                // the board's one-line result, or null before grading
}

// 5x salary, the board's target: 5 x salary / 1000.
export const target = (salary: number | null) => (salary == null ? null : (5 * salary) / 1000);

export type Outcome = 'hit' | 'miss' | 'dnp' | 'none';
export function outcome(r: Result | null, salary: number | null): Outcome {
  if (!r) return 'none';
  if (!r.played) return 'dnp';
  const need = target(salary);
  return need != null && r.actual_fpts != null && r.actual_fpts >= need ? 'hit' : 'miss';
}

let byDate: Map<string, ScoreRow[]> | null = null;
function scoreRows(): Map<string, ScoreRow[]> {
  if (byDate) return byDate;
  byDate = new Map();
  for (const r of (loadRecord()?.rows ?? []) as ScoreRow[]) {
    if (!r || typeof r.slate_date !== 'string') continue;
    const d = r.slate_date.slice(0, 10);
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d)!.push(r);
  }
  return byDate;
}

// The board's summary line from joined rows only: "5 of 10 reached 5x salary; 1 did not play". A pick that did not play
// counts as a miss. Picks with no scorecard row are left out of the count and named as "without a result".
export function summaryLine(n: Pick<Night, 'tonight' | 'result'>): string {
  let joined = 0, hits = 0, dnp = 0, missing = 0;
  for (const b of n.tonight.board) {
    const o = outcome(n.result(b.player, b.salary), b.salary);
    if (o === 'none') { missing++; continue; }
    joined++;
    if (o === 'hit') hits++;
    if (o === 'dnp') dnp++;
  }
  const parts = [`${hits} of ${joined} reached 5x salary`];
  if (dnp > 0) parts.push(`${dnp} did not play`);
  if (missing > 0) parts.push(`${missing} without a result`);
  return parts.join('; ');
}

function night(date: string, tonight: Tonight): Night {
  const rows = scoreRows().get(date) ?? [];
  const index = new Map<string, ScoreRow>();
  for (const r of rows) {
    const key = `${r.player}|${r.salary}`;
    if (!index.has(key)) index.set(key, r);
  }
  const result = (player: string, salary: number | null): Result | null => {
    const r = index.get(`${player}|${salary}`);
    if (!r) return null;
    const played = Boolean(r.played);
    return { played, actual_min: played ? r.actual_min : null, actual_fpts: played ? r.actual_fpts : null };
  };
  const n: Night = { date, tonight, graded: rows.length > 0, result, summary: null };
  n.summary = n.graded ? summaryLine(n) : null;
  return n;
}

let cache: Night[] | null = null;
// Every archived night, newest first. A file whose slate_date doesn't match its name, or that doesn't read as a tonight
// file, is left out (and the build logs a warning).
export function loadArchive(): Night[] {
  if (cache) return cache;
  const out: Night[] = [];
  const files = existsSync(ARCHIVE_DIR) ? readdirSync(ARCHIVE_DIR) : [];
  for (const f of files) {
    const m = FILE_RE.exec(f);
    if (!m) continue;
    const t = readTonightFile(resolve(ARCHIVE_DIR, f));
    if (!t || t.slate_date.slice(0, 10) !== m[1]) {
      console.warn(`[nba/tonight archive] ${f}: not a tonight file for ${m[1]}; left out`);
      continue;
    }
    out.push(night(m[1], t));
  }
  out.sort((a, b) => b.date.localeCompare(a.date));
  cache = out;
  return out;
}
