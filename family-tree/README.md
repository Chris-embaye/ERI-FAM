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

## Configuration
| Env var | Default | Purpose |
|---|---|---|
| `PORT` | 3000 | HTTP port |
| `DATA_DIR` | `./data` | where `db.json` and `uploads/` live — mount a volume here |
| `ADMIN_EMAIL` | — | account allowed to read `GET /api/admin/reports` |

## Deploy
```bash
docker build -t eri-fam . && docker run -p 8080:8080 -v erifam-data:/data eri-fam
```
Put it behind HTTPS (Caddy, nginx, Cloud Run, Fly.io…). Behind a proxy that terminates TLS, the session cookie should also be marked `Secure` — set that before going public.

## Known limits (honest list)
- Storage is a single JSON file: fine for a pilot (hundreds of families), move to Postgres/Supabase before real growth. All data access is in `server.js`/`social.js`, so the swap is contained.
- Chat is polled every 8 s (no websockets/push yet); no email verification or password reset yet; no mobile app store build (the site is responsive and can be wrapped later).
- Rate limiting is per-process and in-memory.
