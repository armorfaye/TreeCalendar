# Canopy (formerly TreeCalendar)

Everything happening at Stanford, for Stanford students. Canopy pulls public campus calendars into one feed: talks, concerts, games, study breaks, and free food. Students sign in with their Stanford account, save events, add them to their calendar, see which friends are going, and can just ask ("free food tonight near Gates").

A student project. Not affiliated with Stanford University.

## What it does

| Feature | How |
| - | - |
| **Stanford-only sign-in** | "Sign in with Stanford" opens Google sign-in limited to `stanford.edu`. Google hands Stanford accounts to Stanford Login (SUNet ID + password + Duo). The server accepts the token only when Google marks it `hd=stanford.edu` with a verified `@stanford.edu` address (`convex/lib/stanford.ts`), so personal Gmail and alumni addresses are rejected server-side. |
| **Feed** | Today / Tonight / Tomorrow / Weekend / This week / Upcoming, plus Free food and category chips (Talks, Workshops, Arts & Music, Sports, Social, Career, Wellness, Community). "For you" ranks by your interests, soonness, friends going, and free food. |
| **Ask** | A sentence becomes a filter (`convex/ask.ts`). The open model (gpt-oss-20b on Groq, ~1,000 tokens/s) returns structured JSON; a keyword parser is the fallback when no key is set or the model fails. The app shows the parsed filter so a wrong guess is easy to spot. |
| **Save + calendar** | Bookmark events; "Add to calendar" opens the phone's own add-event sheet (Google Calendar link on web). |
| **Friends going** | Add friends by SUNet ID. "I'm going" is visible to accepted friends only. |
| **My calendars** | Students add their own calendars by subscribe link (Stanford Outlook "Publish calendar" ICS, Canvas calendar feed, Google "secret address", iCloud public link, any `.ics`/`webcal://`). Events show in the Calendar tab next to campus events, visible only to that student (`convex/myCalendars.ts`). Refreshed hourly; the link is never sent back to the app. |

## Sources

| Source | Format | Notes |
| - | - | - |
| events.stanford.edu | Localist JSON API (`/api/2/events`, 100 days ahead) | Campus-wide; most departments, Cantor, CS, Libraries. robots.txt allows `/api/` with `Crawl-Delay: 1`. |
| Grove | `grove.stanford.edu/events` (events embedded in the page) | Undergrad clubs, class councils, GSC. Public items only; RSVP links aren't followed. |
| CardinalEngage | Public RSS (`/rss_events`) | Student org events that groups publish publicly. Members-only items (`privacyLevel` ≠ 0) are skipped. |
| Stanford Athletics | gostanford.com schedule API | Home and neutral-site games at Stanford. |
| Luma (nearby) | Luma discover API centered on campus | Bay Area-wide, so only events on campus (≤1.2 km, or geocoded to the city of Stanford) or that name Stanford are kept. |
| StartX, BASES + discovered Luma calendars | Luma public iCal | Stanford club calendars seen hosting nearby events are subscribed automatically. |
| Eventbrite | "Events in Stanford, CA" search pages (JSON-LD) | Only events on campus or at a Stanford venue. |
| Partiful, Luma, Eventbrite links | Event page JSON-LD | Pages linked from a Stanford listing are followed. Pages marked `noindex` (private) are skipped; a linked page is retired once its event is over. Partiful has no public directory, so this is the only way in. |
| GSB, HAI, FSI | Listing page read by the model | No feed or structured data. Runs only with `MODEL_API_KEY`, and only when the page text changes. |
| Mailing lists | Announcement emails to `events@<INBOUND_EMAIL_DOMAIN>`, read by the model | Only lists added with `pnpm email:add-list`, and only open lists anyone can join. Mail that fails SPF/DMARC is dropped. See [Email](#email). |

Skipped on purpose: the logged-in parts of CardinalEngage, Stanford Live (robots.txt disallows all), Stanford Law events (`/events/` disallowed), Stanford Libraries' own calendar (disallowed; its events are on Localist anyway). Add sources in `convex/adapters/index.ts`.

Every fetch checks robots.txt, waits at least 1 second per domain, and identifies as `TreeCalendarBot`. The exception is a student's own subscribed calendar (My calendars): that's a link they gave us to their own calendar, read the way a calendar app would, so robots.txt isn't consulted; the per-domain throttle still applies, and redirects to IP addresses or internal hosts are refused. Only public listings are read and no attendee data is stored (guest counts and ticket data in Luma/CardinalEngage responses are ignored).

The public **Data sources** page (`/sources` in the app, no sign-in needed) lists every source above, how it's read, and when it was last updated, so the website can link to it. It's built from the `feeds` table (`convex/sources.ts`), so new sources show up on their own. Students' own calendars and forwarding addresses never appear there.

### Keeping cost down

- **Unchanged listings are skipped.** Each raw listing is stored with a content fingerprint (`raw_listings.contentHash`). On the next run, listings with the same fingerprint just get their `fetchedAt` bumped; only new or edited ones are normalized and sent to the model. In steady state that's a few events per run instead of ~1,000.
- **Unchanged pages are skipped.** Model-read pages (GSB, HAI, FSI) are hashed after stripping; if the text is the same as last time, the model isn't called at all.
- **Rules first.** Listings the rules drop (billing dates, research studies) never reach the model, and the model tags in batches of 15.
- **Check source health with `pnpm coverage`.** Lists each feed with its upcoming events (next 14 days) and flags feeds that are `skipped` (e.g. no `MODEL_API_KEY`), `failing`, `empty` (3 runs with 0 listings) or `stale`.
- **Bump `PIPELINE_VERSION`** in `convex/lib/fingerprint.ts` when tagging logic changes, to reprocess everything once.

## Layout

```
app/                    Expo app (expo-router): sign-in, onboarding, Events / Saved / Friends / Me tabs, event detail
convex/
  schema.ts             feeds, fetch_log, raw_listings, events, users, saves, going, friendships, corrections, my_calendars, my_events, rate_limits (+ auth tables)
  auth.ts               Google provider limited to stanford.edu; redirect allowlist
  events.ts             feed (filters + ranking) and event detail
  ask.ts                plain-English ask -> filter (model, then rules)
  saves.ts going.ts friends.ts users.ts
  myCalendars.ts        a student's own subscribed calendars (Outlook, Canvas, Google, ICS): add, sync, private range query
  ingest.ts             cron-driven feed runs -> normalize -> tag -> dedupe -> store
  adapters/             localist, ical, jsonld, llm (one Adapter per source; contract in lib/adapter.ts + lib/rawEvent.ts)
  lib/                  stanford (identity rules), categories, tagger, modelTagger, when (Pacific-time windows), http/robots
  seed.ts               registers feeds; demo events for local development only
fixtures/<source>/      saved responses for offline adapter tests
```

## Setup

Requires Node 22+ and pnpm 10.

```bash
pnpm install
npx convex dev                        # pushes functions; writes root .env.local
pnpm seed                             # register Stanford feeds + demo events (dev only)
pnpm ingest                           # fetch every feed now (the cron checks every 5 min)
cp app/.env.example app/.env.local    # set EXPO_PUBLIC_CONVEX_URL
pnpm app
```

### Stanford sign-in (Google OAuth)

1. In Google Cloud Console, create an OAuth client (type **Web application**). Authorized redirect URI: `https://<deployment>.convex.site/api/auth/callback/google`.
2. Set Convex env vars (`npx convex env set ...`):

| Variable | Value |
| - | - |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | From the OAuth client |
| `SITE_URL` | Web origin of the app (e.g. `http://localhost:8081` in dev) |
| `JWT_PRIVATE_KEY`, `JWKS` | Run `npx @convex-dev/auth` once to generate |
| `APP_REDIRECT_SCHEMES` | Optional, comma-separated extra redirect prefixes, e.g. `exp://` for Expo Go. `treecalendar://` is always allowed. |

3. Sign in with a real `@stanford.edu` account early. Stanford's Google Workspace admins can restrict third-party apps; if the consent screen is blocked, the fallback is registering an OIDC client with Stanford Login (SPDB, `login.stanford.edu`, needs a Stanford workgroup) and swapping the provider in `convex/auth.ts`.

### Open model (Groq)

| Variable | Default | Purpose |
| - | - | - |
| `MODEL_API_KEY` | — | Groq API key. Without it, tagging and Ask use rules only. |
| `MODEL_BASE_URL` | `https://api.groq.com/openai/v1` | Any OpenAI-compatible endpoint. For Claude use `https://api.anthropic.com/v1` with `MODEL_NAME=claude-haiku-5-5` (the client switches to strict schemas and drops `temperature` for Anthropic). |
| `MODEL_NAME` | `openai/gpt-oss-20b` | |
| `MODEL_FALLBACK_BASE_URL`, `MODEL_FALLBACK_API_KEY`, `MODEL_FALLBACK_NAME` | — | Optional second provider (e.g. Cerebras) used on rate limits |

### Email

Two ways events arrive by email (`convex/inbound.ts`). Both need `MODEL_API_KEY`; the email is read once and thrown away, and only the extracted events are kept.

- **Forwarding address (private).** In My calendars, a student taps "Get my forwarding address" and gets `cal-xxxxxxxxxxxx@<domain>`. Club emails they forward there (by hand, or with an Outlook rule) become events in a calendar only they can see. Removing that calendar turns the address off. Limit: 60 emails per student per day.
- **Public mailing lists.** Subscribe `events@<domain>` to open club lists or newsletters, then allow each one: `pnpm email:add-list '{"address": "club@lists.stanford.edu", "name": "Club name"}'` (`pnpm email:remove-list '{"address": "..."}'` to stop). Mail from lists that aren't added is dropped. Their events are public and show on the Data sources page.

Setup: point an inbound-mail provider at `https://<deployment>.convex.site/inbound-email`, authenticated with `Authorization: Bearer <INBOUND_EMAIL_SECRET>` (or `?token=` if the provider can't send headers). Postmark's inbound webhook JSON works as is. Anything else (e.g. a Cloudflare Email Worker) can post `{ to, from, subject, text, html, date, messageId, headers }`.

| Variable | Purpose |
| - | - |
| `INBOUND_EMAIL_DOMAIN` | Domain the provider receives mail for, e.g. `in.treecalendar.app`. Without it, the forwarding option is hidden. |
| `INBOUND_EMAIL_SECRET` | Shared secret the provider sends with each message |

Stanford's Office 365 may block *automatic* forwarding to outside addresses; manual forwarding still works.

### Usage numbers

`pnpm stats` prints sign-ups, students active today / in the last 7 and 30 days, a daily active count, and how features are used (saves, Going, friends, own calendars). Tracking is one row per student per day they open the app (`activity_days`), deleted with their account. No page views, searches, or clicks are recorded, and nothing goes to an analytics company.

## Checks

```bash
pnpm typecheck      # convex, tests, scripts, and app
pnpm test           # vitest + convex-test, fully offline against fixtures/
pnpm lint
```

E2E: the Revyl config in `app/.revyl/` still builds the app, but the old Scout test suite was removed and the PR workflow is disabled. Stanford Login + Duo can't be scripted on a cloud phone, so new flows need a test-account plan first.
