import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel/serverless';
import mdx from '@astrojs/mdx';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// For the sitemap filter (T35): the slate dates the scorecard has graded, and the archived nights.
let graded = null;
const gradedDates = () => {
  if (graded) return graded;
  graded = new Set();
  try {
    const path = process.env.NBA_SCORECARD_FILE || resolve(process.cwd(), 'data/nba/scorecard.json');
    if (existsSync(path)) {
      for (const r of JSON.parse(readFileSync(path, 'utf-8')).rows ?? []) {
        if (r && typeof r.slate_date === 'string') graded.add(r.slate_date.slice(0, 10));
      }
    }
  } catch {
    graded = new Set();
  }
  return graded;
};
const archivedDates = () => {
  const dir = resolve(process.cwd(), 'data/nba/tonight');
  return existsSync(dir) ? readdirSync(dir).map((f) => /^(\d{4}-\d{2}-\d{2})\.json$/.exec(f)?.[1]).filter(Boolean) : [];
};

// https://astro.build/config
export default defineConfig({
  site: 'https://www.dfsengineer.com',
  // 'hybrid': every page is static by default, same as before. Only
  // src/pages/api/* opts into server rendering (see `prerender = false`
  // in that route) so it can call Brevo with a server-side-only API key.
  output: 'hybrid',
  adapter: vercel(),
  // mdx lets a handful of blog posts (the ones that embed a live
  // component, like the optimizer waitlist form) use .mdx instead of
  // .md. Existing .md posts are untouched.
  integrations: [
    sitemap({
      // /tools/* is unlisted beta work (gated behind a cookie, noindex'd
      // on the page itself too) — keep it out of the sitemap as well.
      // T35: an archived night (/nba/tonight/<date>/) is noindex'd until
      // the scorecard has rows for that date, so it stays out of the
      // sitemap until then; the archive list needs one graded night. The
      // graded dates come from data/nba/scorecard.json (or
      // NBA_SCORECARD_FILE), the same file the pages read.
      filter: (page) => {
        if (page.includes('/tools/')) return false;
        const night = /\/nba\/tonight\/(\d{4}-\d{2}-\d{2})\/$/.exec(page);
        if (night) return gradedDates().has(night[1]);
        if (/\/nba\/tonight\/archive\/$/.test(page)) return archivedDates().some((d) => gradedDates().has(d));
        return true;
      },
    }),
    mdx(),
  ],
});
