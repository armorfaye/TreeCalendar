/**
 * Builds a small, real index of public *.stanford.edu sites for the Explore / Map / Discover tabs.
 *
 *   pnpm crawl:stanford            -> scripts/out/crawl.json (raw pages)
 *
 * Polite by construction: robots.txt is fetched and obeyed per host (as TreeCalendarBot),
 * at most 1 request per second per host, no logins, HTML only, a per-host page budget.
 * Starts from a seed list of public Stanford hubs and grows by following links to other
 * *.stanford.edu hosts. This is a representative corpus, not a full crawl.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parse } from "node-html-parser";
import { isAllowed } from "../convex/lib/robots.ts";
import { USER_AGENT_STRING } from "./crawlConfig.mts";

const SEEDS = [
  // Money, first-gen / low-income, basic needs
  "https://financialaid.stanford.edu/",
  "https://firstgen.stanford.edu/",
  "https://basicneeds.stanford.edu/",
  "https://fli.stanford.edu/",
  // Accessibility, health, wellbeing
  "https://oae.stanford.edu/",
  "https://vaden.stanford.edu/",
  "https://bewell.stanford.edu/",
  "https://wellbeing.stanford.edu/",
  // Academic support, advising, research funding, fellowships
  "https://undergrad.stanford.edu/",
  "https://undergradresearch.stanford.edu/",
  "https://advising.stanford.edu/",
  "https://tutoring.stanford.edu/",
  "https://hume.stanford.edu/",
  "https://vpge.stanford.edu/",
  "https://vpgea.stanford.edu/",
  "https://fellowships.stanford.edu/",
  "https://knight-hennessy.stanford.edu/",
  "https://library.stanford.edu/",
  "https://careered.stanford.edu/",
  // Community centers, belonging, service
  "https://studentaffairs.stanford.edu/",
  "https://haas.stanford.edu/",
  "https://bechtel.stanford.edu/",
  "https://womenscenter.stanford.edu/",
  "https://queer.stanford.edu/",
  "https://bcsc.stanford.edu/",
  "https://elcentro.stanford.edu/",
  "https://aaac.stanford.edu/",
  "https://nacc.stanford.edu/",
  "https://religiouslife.stanford.edu/",
  "https://ose.stanford.edu/",
  "https://gradlife.stanford.edu/",
  // Research hubs and labs
  "https://hai.stanford.edu/",
  "https://ai.stanford.edu/",
  "https://cs.stanford.edu/",
  "https://engineering.stanford.edu/",
  "https://med.stanford.edu/",
  "https://sustainability.stanford.edu/",
  "https://bioengineering.stanford.edu/",
  "https://ee.stanford.edu/",
  "https://me.stanford.edu/",
  "https://ed.stanford.edu/",
  "https://economics.stanford.edu/",
  "https://humsci.stanford.edu/",
  "https://fsi.stanford.edu/",
  "https://siepr.stanford.edu/",
  "https://dschool.stanford.edu/",
  "https://bio-x.stanford.edu/",
  "https://chemh.stanford.edu/",
  "https://datascience.stanford.edu/",
  "https://cyber.fsi.stanford.edu/",
  "https://sll.stanford.edu/",
  "https://arts.stanford.edu/",
  "https://cardinalservice.stanford.edu/",
  "https://bases.stanford.edu/",
  "https://stvp.stanford.edu/",
  "https://ccrma.stanford.edu/",
];

const MAX_PAGES = Number(process.env.MAX_PAGES ?? 900);
const PER_HOST = Number(process.env.PER_HOST ?? 8);
const MAX_HOSTS = Number(process.env.MAX_HOSTS ?? 220);
const CONCURRENCY = 24;
const INTERVAL_MS = 1100;
const TIMEOUT_MS = 12000;

/** Logins, apps and systems that are not public content. */
const SKIP_HOST = /^(login|weblogin|idp|authn|axess|canvas|mylogin|accounts|email|mail|webmail|cardinalengage|explorecourses|exploredegrees|searchworks|purl|stacks|sul-|web\.stanford\.edu$|ccnet|myvaden|my\.|stanfordwho|uit\.|itservices|news\.|stanforddaily|events\.stanford|giving|alumni|gostanford|profiles)/i;
const SKIP_PATH = /\.(pdf|jpe?g|png|gif|svg|zip|docx?|xlsx?|pptx?|mp[34]|mov|ics|xml|json)$|\/(user|login|search|calendar|node\/add|cas|saml|sso|wp-admin|wp-login|feed|tag|tags|page|share|print)\b|\?/i;
/** Pages worth spending budget on when choosing which links to follow inside a host. */
const PRIORITY = /fund|grant|fellow|scholar|award|aid|resource|support|program|opportunit|research|lab|center|mentor|first-?gen|fli\b|accessib|access|food|pantry|emergency|housing|well|health|community|service|volunteer|club|organization|student|people|faculty|about|apply|deadline/i;

type Page = {
  url: string;
  host: string;
  title: string;
  description: string;
  h1: string;
  text: string;
  links: string[];
  jsonld: unknown[];
  status: number;
};

const robots = new Map<string, Promise<string>>();
const nextAt = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function slot(host: string) {
  const now = Date.now();
  const at = Math.max(now, nextAt.get(host) ?? 0);
  nextAt.set(host, at + INTERVAL_MS);
  if (at > now) await sleep(at - now);
}

async function get(url: string): Promise<Response | null> {
  const host = new URL(url).host;
  await slot(host);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { headers: { "User-Agent": USER_AGENT_STRING, Accept: "text/html,text/plain" }, redirect: "follow", signal: ctl.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function robotsFor(host: string): Promise<string> {
  let p = robots.get(host);
  if (!p) {
    p = (async () => {
      const res = await get(`https://${host}/robots.txt`);
      if (!res) return ""; // unreachable robots.txt: host will likely fail anyway
      if (res.status >= 400 && res.status < 500) return "";
      if (!res.ok) return "User-agent: *\nDisallow: /\n";
      return await res.text();
    })();
    robots.set(host, p);
  }
  return p;
}

const isStanford = (host: string) => host === "stanford.edu" || host.endsWith(".stanford.edu");

function normalize(href: string, base: string): string | null {
  try {
    const u = new URL(href, base);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    u.protocol = "https:";
    u.hash = "";
    if (!isStanford(u.host) || SKIP_HOST.test(u.host)) return null;
    const s = u.toString();
    if (SKIP_PATH.test(u.pathname + u.search)) return null;
    return s.replace(/\/$/, "/");
  } catch {
    return null;
  }
}

function extract(html: string, url: string, status: number): Page {
  const root = parse(html, { comment: false });
  const jsonld: unknown[] = [];
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      jsonld.push(JSON.parse(s.text));
    } catch {
      /* ignore */
    }
  }
  const title = root.querySelector("title")?.text.trim().replace(/\s+/g, " ") ?? "";
  const description =
    root.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ??
    root.querySelector('meta[property="og:description"]')?.getAttribute("content")?.trim() ??
    "";
  const h1 = root.querySelector("h1")?.text.trim().replace(/\s+/g, " ") ?? "";
  const links = new Set<string>();
  for (const a of root.querySelectorAll("a[href]")) {
    const n = normalize(a.getAttribute("href") ?? "", url);
    if (n) links.add(n);
  }
  for (const sel of ["script", "style", "noscript", "nav", "header", "footer", "svg", "form"]) root.querySelectorAll(sel).forEach((n) => n.remove());
  const main = root.querySelector("main") ?? root.querySelector("#main-content") ?? root.querySelector("body") ?? root;
  const text = main.text.replace(/\s+/g, " ").trim().slice(0, 6000);
  return { url, host: new URL(url).host, title, description, h1, text, links: [...links], jsonld, status };
}

async function main() {
  const queue: string[] = [];
  const seen = new Set<string>();
  const perHost = new Map<string, number>();
  const hosts = new Set<string>();
  const pages: Page[] = [];
  const skipped = { robots: 0, error: 0, nonHtml: 0 };
  const robotsBlockedHosts = new Set<string>();

  const enqueue = (u: string, front = false) => {
    if (seen.has(u)) return;
    const host = new URL(u).host;
    if (!hosts.has(host)) {
      if (hosts.size >= MAX_HOSTS) return;
      hosts.add(host);
    }
    seen.add(u);
    if (front) queue.unshift(u);
    else queue.push(u);
  };
  SEEDS.forEach((s) => enqueue(s));

  let active = 0;
  let fetched = 0;
  const work = async () => {
    while (fetched < MAX_PAGES) {
      // Pick the next URL whose host still has budget and is not busy.
      const i = queue.findIndex((u) => (perHost.get(new URL(u).host) ?? 0) < PER_HOST);
      if (i < 0) {
        if (active === 0) return;
        await sleep(300);
        continue;
      }
      const url = queue.splice(i, 1)[0];
      const host = new URL(url).host;
      perHost.set(host, (perHost.get(host) ?? 0) + 1);
      active++;
      fetched++;
      try {
        const rb = await robotsFor(host);
        if (rb && !isAllowed(rb, url)) {
          skipped.robots++;
          robotsBlockedHosts.add(host);
          continue;
        }
        const res = await get(url);
        if (!res || !res.ok) {
          skipped.error++;
          continue;
        }
        const finalUrl = res.url || url;
        if (!isStanford(new URL(finalUrl).host)) {
          skipped.error++;
          continue;
        }
        if (!(res.headers.get("content-type") ?? "").includes("html")) {
          skipped.nonHtml++;
          continue;
        }
        const page = extract(await res.text(), finalUrl, res.status);
        if (page.text.length < 80) continue;
        pages.push(page);
        // Follow: new hosts first (breadth across Stanford), then priority pages on this host.
        const fresh = page.links.filter((l) => !seen.has(l));
        for (const l of fresh) {
          const h = new URL(l).host;
          if (!hosts.has(h) && new URL(l).pathname.split("/").filter(Boolean).length <= 1) enqueue(l);
        }
        for (const l of fresh.filter((l) => new URL(l).host === host && PRIORITY.test(new URL(l).pathname)).slice(0, PER_HOST * 2)) enqueue(l);
        if (pages.length % 25 === 0) console.log(`${pages.length} pages, ${new Set(pages.map((p) => p.host)).size} hosts, queue ${queue.length}`);
      } finally {
        active--;
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, work));

  mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
  const out = {
    crawledAt: new Date().toISOString(),
    userAgent: USER_AGENT_STRING,
    seeds: SEEDS,
    stats: { pages: pages.length, hosts: new Set(pages.map((p) => p.host)).size, requested: fetched, ...skipped, robotsBlockedHosts: [...robotsBlockedHosts] },
    pages,
  };
  writeFileSync(new URL("./out/crawl.json", import.meta.url), JSON.stringify(out));
  console.log("done", out.stats);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
