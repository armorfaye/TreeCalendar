/**
 * Finds event listing pages on *.stanford.edu sites and writes convex/adapters/stanfordSiteFeeds.ts.
 *
 *   pnpm discover:events     (needs scripts/out/crawl.json from `pnpm crawl:stanford`)
 *
 * For every Stanford host seen in the crawl, tries the event-listing links found on it plus
 * /events, checks robots.txt, waits 1.1 s between requests to a host, and keeps pages that
 * yield upcoming events with one of our parsers: Stanford Sites lists (`<time datetime>`),
 * schema.org Event JSON-LD, or a linked .ics feed. Pages that only embed events.stanford.edu
 * (Localist) widgets are skipped: the Localist feed already covers them.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseEventPage } from "../convex/adapters/jsonld.ts";
import { parseStanfordSite } from "../convex/adapters/stanfordSites.ts";
import { isAllowed } from "../convex/lib/robots.ts";
import { USER_AGENT_STRING } from "./crawlConfig.mts";

type Crawl = { pages: { url: string; host: string; title: string; links: string[] }[] };
const crawl = JSON.parse(readFileSync(new URL("./out/crawl.json", import.meta.url), "utf8")) as Crawl;

const SKIP_HOST = /^(login|weblogin|events|calendar|lanecal|cardinalengage|grove|gostanford|canvas|axess|explorecourses|searchworks|purl|stacks|campus-map|ecmform|news|profiles|www\.law|law|live|giving|alumni)\./i;
const LISTING = /\/(events?|upcoming-events?|events\/upcoming[\w-]*|news-events\/events[\w/-]*|calendar|events-calendar|seminars?|seminar-series|colloquia|colloquium|talks|lectures?|workshops?)\/?$/i;
const INTERVAL = 1100;
const now = Date.now();

const hosts = new Map<string, Set<string>>();
const add = (u: string) => {
  try {
    const url = new URL(u);
    if (!url.host.endsWith(".stanford.edu") || SKIP_HOST.test(url.host) || url.search) return;
    if (!hosts.has(url.host)) hosts.set(url.host, new Set([`https://${url.host}/events`]));
    if (LISTING.test(url.pathname)) hosts.get(url.host)!.add(`https://${url.host}${url.pathname.replace(/\/$/, "")}`);
  } catch {
    /* ignore */
  }
};
for (const p of crawl.pages) {
  add(p.url);
  p.links.forEach(add);
}
const siteName = new Map<string, string>();
for (const p of crawl.pages) if (!siteName.has(p.host) || p.url.length < 40) siteName.set(p.host, p.title.split(/\s+[|\-–—]\s+/)[0].trim());

const GENERIC = /^(upcoming |all |past )?(events?|calendar|events? (calendar|list)|home|homepage|stanford( university)?|news (and|&) events|events (and|&) news|upcoming)$|^events from /i;
/** Site name from the listing page's <title> ("Events | Department of Economics" -> "Department of Economics"). */
function pageName(html: string): string {
  const t = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/&amp;/g, "&").replace(/&#039;|&#39;/g, "'").trim();
  const parts = t.split(/\s+[|\-–—:]\s+/).map((x) => x.trim()).filter((x) => x && !GENERIC.test(x));
  return parts[0] && parts[0].length < 70 ? parts[0] : "";
}
// A dropped connection on one site must not end the whole run.
process.on("uncaughtException", (e) => console.error("skip:", (e as Error).message));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function get(url: string): Promise<{ status: number; text: string; finalUrl: string } | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT_STRING, Accept: "text/html,text/plain" }, redirect: "follow", signal: ctl.signal });
    return { status: res.status, text: res.ok ? await res.text() : "", finalUrl: res.url || url };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

type Found = { name: string; url: string; tier: string; upcoming: number };
const found: Found[] = [];
const stats = { hosts: hosts.size, pagesTried: 0, robotsBlocked: 0, localistOnly: 0 };

async function probeHost(host: string, candidates: string[]) {
  const robots = await get(`https://${host}/robots.txt`);
  const rb = robots && robots.status < 400 ? robots.text : robots && robots.status >= 500 ? "User-agent: *\nDisallow: /\n" : "";
  const seenFinal = new Set<string>();
  let best: Found | null = null;
  for (const url of candidates.slice(0, 4)) {
    if (rb && !isAllowed(rb, url)) {
      stats.robotsBlocked++;
      continue;
    }
    await sleep(INTERVAL);
    stats.pagesTried++;
    const res = await get(url);
    if (!res || !res.text || seenFinal.has(res.finalUrl) || !new URL(res.finalUrl).host.endsWith("stanford.edu") || new URL(res.finalUrl).host === "events.stanford.edu") continue;
    seenFinal.add(res.finalUrl);
    const html = res.text;
    const name = pageName(html) || siteName.get(host) || host.split(".")[0];
    const future = (e: { startsAt: string }) => Date.parse(e.startsAt) >= now - 86400000;
    const site = parseStanfordSite(html, res.finalUrl, name).filter(future);
    let ld: { startsAt: string }[] = [];
    try {
      ld = parseEventPage(html, res.finalUrl, { listingPage: true }).filter(future);
    } catch {
      /* ignore */
    }
    const ics = [...html.matchAll(/href="([^"]+?(?:\.ics|\/ical\/?|format=ical|webcal:[^"]+))"/gi)].map((m) => m[1]);
    let cand: Found | null = null;
    if (site.length >= 1) cand = { name, url: res.finalUrl, tier: "stanford-sites", upcoming: site.length };
    else if (ld.length >= 1) cand = { name, url: res.finalUrl, tier: "JSON-LD", upcoming: ld.length };
    else if (ics.length) {
      const icsUrl = new URL(ics[0].replace(/^webcal:/i, "https:"), res.finalUrl).toString();
      if (new URL(icsUrl).host.endsWith("stanford.edu") && !/events\.stanford\.edu/.test(icsUrl)) cand = { name, url: icsUrl, tier: "ical", upcoming: -1 };
    } else if (/localist|events\.stanford\.edu\/widget/i.test(html)) stats.localistOnly++;
    if (cand && (!best || cand.upcoming > best.upcoming)) best = cand;
  }
  if (best && !found.some((f) => f.url === best!.url)) {
    found.push(best);
    console.log(`+ ${best.tier.padEnd(14)} ${String(best.upcoming).padStart(3)}  ${best.url}`);
  }
}

const queue = [...hosts.entries()];
await Promise.all(
  Array.from({ length: 32 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await probeHost(next[0], [...next[1]]);
  }),
);

found.sort((a, b) => b.upcoming - a.upcoming);
const body = `/** Generated by scripts/discover-stanford-events.mts on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand; rerun the script. */
export const STANFORD_SITE_FEEDS: { name: string; url: string; tier: string; upcoming: number }[] = ${JSON.stringify(found, null, 2)};
`;
writeFileSync(new URL("../convex/adapters/stanfordSiteFeeds.ts", import.meta.url), body);
console.log("done", { ...stats, feeds: found.length, upcomingEvents: found.reduce((k, f) => k + Math.max(0, f.upcoming), 0) });
