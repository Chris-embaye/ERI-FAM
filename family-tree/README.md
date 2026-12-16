# Eri-Fam Family Tree

A family tree app where people find relatives, childhood friends and old neighbors.
Zero dependencies — Node 18+ only.

```bash
cd family-tree
npm start            # http://localhost:3000
npm test             # API tests (test.js + test-social.js)
```

## Features by phase

| Phase | What you get |
|---|---|
| **1 · Tree** | Email/password accounts, add/edit/delete people, add parent/spouse/child/sibling, zoomable SVG tree, invite links (`/join/<token>`) that let a relative join and claim their node |
| **2 · Merge** | Duplicate detection inside a tree (fuzzy names, handles patronymic names like "Tesfay Habte Gebre"), one-click merge that rewires all relationships; cross-tree matching ("Relatives already on Eri-Fam") and tree-merge requests that need the other family's approval |
| **3 · Discovery** | Add schools/neighborhoods with years; search by school/place/city/years (typo tolerant); "people you may know" from overlapping history; connection requests (friend / classmate / neighbor); 1-to-1 chat with family and connections; notifications and unread badges |
| **4 · Memories** | Stories and photos on any person (PNG/JPEG/WebP, validated by file signature, auth-checked when served, shrunk in the browser before upload) |
| **5 · Safety & launch** | Everyone is **not discoverable by default**; only name + city are ever shown; block, report, delete account (erases messages/history, keeps the tree node); login/signup rate limit; CSP + security headers; `/healthz`; Dockerfile; admin report list (`ADMIN_EMAIL`) |

## Facebook-style app shell
Light/dark theme, top bar with search, **Home feed** (posts with photos, family or friends audience, likes, comments), **profiles** (avatar, about, mutual schools, posts), Messenger-style chat, notification badges, phone layout with a bottom tab bar, and three languages — **English, Tigrinya (ትግርኛ), Arabic (RTL)**.

## More features
- **Email verification & password reset** — unverified accounts can use the app but can't become discoverable or send requests (anti-fake-account). Emails go to `MAIL_WEBHOOK_URL` (JSON POST) if set; otherwise they're printed to the console and `data/outbox.log`, and in dev (`NODE_ENV` ≠ `production`) the API also returns the token so you can test without email.
- **Onboarding** for new accounts: parents → where you grew up → privacy choice.
- **How are we related?** Every person in the tree shows their relationship to you (grandfather, 1st cousin, wife of your uncle…).
- **GEDCOM import / export** (menu → *Export / Import tree*) — compatible with Ancestry, MyHeritage, FamilySearch.
- **Download the tree as an image or print/PDF** from the tree toolbar.
- **Global search** for people (family, plus discoverable members) and for people inside your tree.

## Family life, growth & safety extras
- **Birthdays** card (next 14 days, ages), **family events** with Going / Maybe / Can't go, and an **On this day** card for old posts and memories. Relatives can hide their own birthday.
- **Memorial pages** for relatives who have passed away: candles, tributes, photos. Per-person **photo albums** in the tree panel.
- **WhatsApp invites**: one tap on any relative sends a ready message with their join link (also *Share…* on phones).
- **Installable app (PWA)** with offline shell and an *Install app* menu item (iOS: Share → Add to Home Screen).
- **Live chat**: messages and alerts arrive instantly over a Server-Sent Events stream; browser/phone notifications show while the app is open in the background (*Settings → Turn on alerts*). True push when the app is fully closed needs Web Push with VAPID keys — not built yet.
- **Privacy rules**: people with an account are the only ones who can edit their own details; families you might share relatives with see only a name and decade of birth.
- **Backups**: `BACKUP_DIR=./backups node backup.js` or set `BACKUP_DIR` when starting the server for a daily automatic copy of `db.json` + photos (keeps the newest `BACKUP_KEEP`, default 14). To restore, stop the server and copy a backup folder's contents back into `DATA_DIR`.
- **Terms & Privacy pages** (`/terms.html`, `/privacy.html`) — plain-language *templates*; fill in the bracketed items and have them legally reviewed before launch.

## Configuration
| Env var | Default | Purpose |
|---|---|---|
| `PORT` | 3000 | HTTP port |
| `DATA_DIR` | `./data` | where `db.json` and `uploads/` live — mount a volume here |
| `ADMIN_EMAIL` | — | account allowed to read `GET /api/admin/reports` |
| `NODE_ENV` | — | set to `production` to stop returning dev tokens from the API |
| `BASE_URL` | request host | public URL used in verification / reset emails |
| `MAIL_WEBHOOK_URL` | — | where outgoing emails are POSTed as `{to, subject, text}` |
| `COOKIE_SECURE` | auto | `1` forces the `Secure` cookie flag (it's also set automatically when `X-Forwarded-Proto: https`) |
| `BACKUP_DIR` | — | turns on daily automatic backups into this folder |
| `BACKUP_KEEP` | 14 | how many backups to keep |
| `TRUST_PROXY` | — | `1` to rate-limit by `X-Forwarded-For` behind a proxy |

## Deploy
```bash
docker build -t eri-fam . && docker run -p 8080:8080 -v erifam-data:/data eri-fam
```
Put it behind HTTPS (Caddy, nginx, Cloud Run, Fly.io…) and set `NODE_ENV=production`, `BASE_URL`, `TRUST_PROXY=1` and `MAIL_WEBHOOK_URL`. The session cookie is marked `Secure` automatically when the proxy sends `X-Forwarded-Proto: https`.

## Known limits (honest list)
- Storage is still a single JSON file: fine for a pilot (hundreds of families). `schema.sql` is the planned Postgres/Supabase layout, **but the app is not yet connected to it** — that migration needs a real database and credentials.
- Tigrinya and Arabic cover the main screens only (the rest falls back to English) and are first drafts that need native-speaker review.
- Chat is polled every 8 s (no websockets or push); no mobile-store app (the site is responsive and can be wrapped later).
- Rate limiting is per-process and in-memory.
