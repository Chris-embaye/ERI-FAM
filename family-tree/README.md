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
| `DATA_DIR` | `./data` | where `db.json` and `uploads/` live (file mode) — mount a volume here. Not needed with `DATABASE_URL` |
| `ADMIN_EMAIL` | — | account(s) allowed to moderate; separate several addresses with commas |
| `NODE_ENV` | — | set to `production` to stop returning dev tokens from the API |
| `BASE_URL` | request host | public URL used in verification / reset emails |
| `SMTP_URL` | — | send email through any SMTP provider: `smtps://user:pass@smtp.example.com:465` or `smtp://user:pass@host:587` (STARTTLS is required before credentials are sent). URL-encode special characters in the password |
| `MAIL_FROM` | `Eri-Fam <no-reply@localhost>` | the From address used with `SMTP_URL` (must be allowed by your provider) |
| `MAIL_WEBHOOK_URL` | — | alternative to SMTP: outgoing emails are POSTed as JSON `{to, subject, text}` (used only if `SMTP_URL` is not set) |
| `DATABASE_URL` | — | use PostgreSQL instead of files, e.g. `postgres://user:pass@host:5432/db` (Supabase: use the **Session pooler** address, port 5432; see DEPLOY.md). Hosted databases are encrypted automatically; `DATABASE_SSL` (`off` or `verify`) and `DATABASE_CA` change that. Tables are created automatically; photos are stored in the database too |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | — | keep photos, voice notes and videos in an S3-compatible bucket (Cloudflare R2, Amazon S3, Backblaze B2, MinIO) instead of the database or disk. Also `S3_REGION` (default `auto`) and `S3_PREFIX`. See DEPLOY.md section 2c; copy existing files with `node migrate-files-to-s3.js` |
| `VAPID_SUBJECT` | `mailto:admin@example.com` | contact address sent to push services — set it to a real address of yours |
| `COOKIE_SECURE` | auto | `1` forces the `Secure` cookie flag (it's also set automatically when `X-Forwarded-Proto: https`) |
| `BACKUP_DIR` | — | turns on daily automatic backups into this folder |
| `BACKUP_KEEP` | 14 | how many backups to keep |
| `TRUST_PROXY` | — | `1` to rate-limit by `X-Forwarded-For` behind a proxy |

## Deploy
```bash
docker build -t eri-fam . && docker run -p 8080:8080 -v erifam-data:/data eri-fam
```
Put it behind HTTPS (Caddy, nginx, Cloud Run, Fly.io…) and set `NODE_ENV=production`, `BASE_URL`, `TRUST_PROXY=1`, `SMTP_URL`/`MAIL_FROM` and (recommended) `DATABASE_URL`. Phone/background push needs HTTPS. The session cookie is marked `Secure` automatically when the proxy sends `X-Forwarded-Proto: https`.

**One-click hosts** (config files are in this folder, not yet tried on a live account):
- **Render:** New → Blueprint → pick the repo (`render.yaml`). It mounts a persistent disk at `/data`, so file storage survives restarts. Fill in `BASE_URL`, `SMTP_URL`, `MAIL_FROM`, `VAPID_SUBJECT` in the dashboard.
- **Fly.io:** `fly launch --no-deploy --copy-config`, `fly volumes create eri_fam_data --size 1`, `fly secrets set BASE_URL=… SMTP_URL=… MAIL_FROM=…`, `fly deploy` (`fly.toml`).
- Keep **one instance** only: live chat and file storage assume a single server (with `DATABASE_URL` the database lock enforces it).

## Storage modes
- **Files (default):** `DATA_DIR/db.json` + `DATA_DIR/uploads/`. Zero setup; back up with `node backup.js` or `BACKUP_DIR`.
- **PostgreSQL (`DATABASE_URL`):** each data collection is stored as a JSONB row in `eri_state` and photos in `eri_files`; the app creates both tables itself. This survives redeploys on hosts with throw-away disks. Back it up with `pg_dump` or your provider's managed backups (`BACKUP_DIR` is ignored in this mode).
  - The app keeps its working data in memory and writes changes back within ~50 ms, and on shutdown (SIGTERM/SIGINT). It takes a Postgres advisory lock at startup, so **run exactly one instance per database** — a second one refuses to start rather than overwrite data. This is built for thousands of users, not for horizontal scaling; `schema.sql` is the fully relational layout to migrate to if you outgrow it.
  - Moving existing data: stop the app, then `DATABASE_URL=postgres://… DATA_DIR=./data node migrate-to-pg.js` copies `db.json` and all photos into Postgres.

## Email and push
- **Email:** with `SMTP_URL` set, verification and reset emails are sent for real (header-injection safe, UTF-8, TLS enforced for logins). Without it they are printed to the console and `outbox.log` for testing.
- **Push notifications:** *Settings → Turn on alerts* subscribes the device with standard Web Push (VAPID keys are generated on first use and stored with your data, so subscriptions survive restarts). People with the app open get the instant live update; everyone else gets a push on their phone/desktop. Only the real push services (Google, Mozilla, Apple, Microsoft) are accepted as endpoints, and dead subscriptions are removed automatically. iPhone requires installing the site to the Home Screen first. Needs HTTPS.

## Tree, photos and getting started
- **Tree:** a *Find in tree* box jumps to anyone; the selected person gets a floating **+ Parent / Spouse / Child / Sibling** bar; every person with descendants has a **−/+** button that hides or shows their branch (remembered per browser); pictures appear in the boxes (a person with an account uses their own profile photo, for everyone else you can upload one).
- **Profiles:** profile photo and **cover photo**. **Settings → Preview how others see me** shows exactly what a stranger sees.
- **New accounts** get a *Get started* checklist on the home feed; the feed shows loading placeholders and a friendly empty state. Every post has a **Report** button.
- Emails follow the language chosen at sign-up (or later in the menu).

## Languages (English, Tigrinya, Arabic)
- Short labels live in `public/i18n.js`. Everything else is translated by `public/translate.js` from the phrase book in `public/phrases.js`: exact phrases, templates with names/numbers (`{0}`), kinship labels ("Your uncle", "2nd cousin, 1× removed"), pop-up dialogs, server error messages and notifications. Switching language is instant and switching back restores the English.
- **Adding or changing a phrase:** add a row `['English text', 'العربية', 'ትግርኛ']` to `PHRASES` (or a template to `PATTERNS`). `npm test` fails if a server error/notification message has no translation, if a row is missing a language, or if the placeholders don't match — so new server messages can't ship untranslated.
- People's own words (posts, comments, chat messages, names, bios) are never translated. Emails are still sent in English.
- Arabic is right-to-left; the Tigrinya font (Noto Sans Ethiopic, SIL Open Font License, in `public/fonts/`) is bundled so it displays on devices that have no Ethiopic font. Tigrinya dates use the Ge'ez month names.
- All Tigrinya and Arabic wording is a first draft written without a native-speaker review — please have one review `phrases.js`, especially the kinship terms (Arabic distinguishes paternal/maternal uncles and aunts, which the tree doesn't record, so it shows "عم/خال").

## Tests
`npm test` runs everything. The Postgres test is skipped unless `TEST_DATABASE_URL` is set (it **drops** the `eri_state`/`eri_files` tables there, so point it at a scratch database): `TEST_DATABASE_URL=postgres://user:pw@localhost:5432/scratch npm run test:pg`.

## Known limits (honest list)
- The email, push and Postgres code is tested against local mock servers and a local Postgres, not against a real mail provider, real Google/Apple push services or a hosted database — do one real end-to-end check after deploying.
- The Terms and Privacy pages are templates with `[bracketed]` gaps: fill them in and have them reviewed by a lawyer before launch.
- Tigrinya and Arabic now cover every screen and message but are first drafts that need native-speaker review (see *Languages*). Emails (verification and password reset) are sent in the language each person chose, but that wording is also a first draft (`mailtext.js`).
- No mobile-store app (the site is responsive and installable from the browser; it can be wrapped later).
- Rate limiting is per-process and in-memory.

## More features (v4)

| Feature | Where | Notes |
|---|---|---|
| Village / region of origin | person form, Settings, Find People → "Village / region of origin" | Also used for "People you may know". Spelling variants ("Adi Keih" / "Adi Keyh") still match. |
| Eritrean / Ethiopian calendar | Settings → Calendar for dates | Display only; dates are stored as normal calendar dates. Month names in English, Tigrinya and Arabic. Tested against known dates in `test-i18n.js`. |
| View-only share link | Settings → Share your tree | `/s/<token>`, one link per tree, can be turned off at any time. Shows names and relationships only; living people show no dates, places, photos or notes. Not indexed by search engines. |
| Undo | toast after deleting a person or merging duplicates, and Settings → Recently deleted | Kept 30 days, then removed (including photos) by a background purge. |
| How are we connected? | person panel | Pick any two people in the tree. |
| Photos in downloads | Download image / Print | Photos are embedded in the PNG and PDF. |
| Account security | Settings → Login and security | Change password (signs out other devices), change email (must be verified again), list devices, log out everywhere else. |
| Moderation | menu → Moderation | Only for the account whose email equals `ADMIN_EMAIL`. Review reports, delete a post, suspend or allow back in. A suspended account is signed out and cannot log in. |
| Weekly email digest | Settings → weekly email | Birthdays, events and unread items for the coming week, in each person's language, with a one-click unsubscribe link. Only runs when `NODE_ENV=production` or `DIGEST=1` (set `DIGEST=0` to turn it off). Needs working email (`SMTP_URL`). |
| Keyboard / screen reader | family tree | Tab into the tree, arrow keys move between relatives, Enter opens a person. Each person has a spoken label. |

New environment variables: `ADMIN_EMAIL`, `DIGEST` (`1` to force the digest on, `0` to force it off), `BASE_URL` (used for links in emails).

## Social features (v5)

- **Richer posts:** up to 6 photos or one video (mp4/webm, max 20 MB) per post, edit after posting, clickable `#hashtags`, `@mentions` of family and connections (they get a notification), five reactions (like, love, celebrate, sad, candle), and sharing a public post to your own feed. Audience is Family, Friends or Public.
- **Groups:** public or private groups (village, school, neighborhood). Roles are owner, admin and member. Private groups are invisible to non-members; people join by admin invitation or by asking and being approved. Group posts are only visible to members.
- **Stories:** photo, video or text stories that disappear after 24 hours, with a viewer list and per-story audience.
- **Follow and Explore:** follow anyone with a public post. Explore shows public posts, trending hashtags from the last 7 days and people to follow.
- **Limits:** no new environment variables. Uploads go through `/api/upload/photo` and `/api/upload/video` and unused uploads are purged after 24 hours. Videos are stored as-is (no transcoding or thumbnails) in the same file store as photos, so for many videos use object storage. No group chat yet. Still a single-instance app.
- Tests: `node test-v5.js`.

## Editing the tree (drag and drop)

- **Connect by dragging:** drag a person onto another and choose how they relate (parent, child, spouse or sibling). On a phone, press and hold a person first, then drag. Dragging on empty space still pans the tree.
- **Rename in place:** double-click a name in the tree.
- **Connections list:** the side panel lists a person's father, mother, spouse and children, with a button to disconnect each, and a form to connect them to someone without dragging.
- **Safe by design:** every change can be undone from the message that appears, a person can never become their own ancestor, a parent slot that is already taken is refused, and people who have their own account keep control of their own entry. Tests: `node test-dnd.js`.

## Places, settings and conversations (v6)

- **Place suggestions:** type a city, town or village and pick from a list. It covers every place with 5,000+ people worldwide (about 70,000, 250 countries) plus about 1,400 places in Eritrea, including Tigrinya and Arabic spellings (search "ኣስመራ" or "مصوع"). Places not in the list can still be typed freely. Data is from [GeoNames](https://www.geonames.org) (CC BY 4.0, credited in Settings). Rebuild it with `python3 tools/build-places.py <folder with the GeoNames dumps>`. Country names are English only.
- **Settings:** profile (name, work, country, hometown, languages), privacy (who sees your profile, who can request, who can @mention you, default post audience, show city, allow shares), notifications per type for in-app, push and email, appearance (theme, text size, reduce motion), muted people, and a "Download my data" export. Email notifications are English only and limited to one per 10 minutes.
- **Conversations:** threaded replies, edit and delete comments, like comments, "view earlier comments", `@mention` alerts in comments, see who reacted, save posts, copy or WhatsApp a post link (`/post/<id>`), emoji picker, clickable links, and infinite scrolling.
- **Search** also finds groups and hashtags. Tests: `node test-v6.js`.

## Polls and group chat (v7)
- **Polls.** In the composer, tap **Poll**: what you type is the question; add 2–6 options, allow several answers, and optionally close it after 1, 3 or 7 days. Anyone who can see the post can vote, change or remove their vote. Everyone sees counts; only the author (or a group admin) sees who voted, and can close the poll early. Works in group posts too.
- **Group chat.** Every group has a **Posts | Chat** tab for its members. Messages arrive live (same live stream as direct messages), unread counts show on the Chat tab and on the Messages badge, and a group can be muted per person. Members delete their own messages; owners and admins can delete anyone's. People you've blocked are hidden. Limits: 2,000 characters per message, 30 messages a minute per person, the latest 1,000 messages per group are kept. Leaving or being removed from a group ends access; deleting a group deletes its chat.
- API: `POST /api/posts` accepts `poll: {options, multi, hours}`; `POST /api/posts/:id/vote`, `…/poll/close`, `GET …/poll/voters`; `GET|POST /api/groups/:id/messages`, `DELETE /api/groups/:gid/messages/:mid`, `POST /api/groups/:id/chat/read|mute`, `GET /api/group-chat/unread`. Code: `v7.js` (server), `public/v7.js` (browser). Tests: `test-v7.js`.
- Not built: reactions or replies on chat messages, photos in chat, @mentions in chat, message search, and the chat is not end-to-end encrypted (admins of the server can read it).

## Missing people (v8)
- **In the family tree.** When you add or edit a person you can mark them **"I don't know their name yet"** (they get a stand-in name such as "Unknown father", shown with a dashed outline and a "?") or **"We lost contact (missing)"** with the place and year they were last heard from (shown with a gold dashed outline). A missing person's panel has **Look for them** (opens a prefilled notice) and **Mark as found**. Stand-ins are never flagged as duplicates of each other, so you can add several unknown relatives to hold a place until someone fills in the details.
- **Missing people board** (menu → Missing people). Post a notice for a relative, friend, neighbor or classmate you lost touch with: name, other spellings, birth year, last known place and year, a description and an optional photo. Everyone signed in can search it (spelling-tolerant, by name, alias or place, with a year window). People with news use **I have information**, which opens a private conversation visible only to them and the poster; the poster's email and phone are never shown. The poster can reply, edit, mark **Found** (with a note, which also thanks the helpers and clears "missing" on the linked tree person), close, reopen or delete.
- **Safeguards.** Only verified accounts can post or send information. Limits: 10 open notices and 3 new ones a day per person. Someone whose name matches a new notice is told privately and sees a **"Someone may be looking for you"** card where they choose: *That is me — open to contact* (the poster is told and can write), *I am safe — please do not contact me* (the notice closes as found and the poster is told only that the person is safe, never who they are), or *This is not me*. Every notice has **Report**; reports appear in the moderation page (`ADMIN_EMAIL`) with a **Remove notice** action. Blocked people cannot see each other's notices. Deleting an account deletes its notices and messages.
- API: `GET|POST /api/missing`, `GET /api/missing/about-me`, `GET|PUT|DELETE /api/missing/:id`, `POST …/status|respond|report|tips`, `GET …/tips`, `POST /api/missing/tips/:tid/reply`. Code: `v8.js`, `public/v8.js`. Tests: `test-v8.js`.
- Limits: notices are visible to every signed-in person (not only family), so the form warns people not to include phone numbers or exact addresses; there is no automatic matching against the tree beyond name similarity; no map, no police or Red Cross integration.

## v9: one clear structure (five tabs)

The top bar is now **Home · Family · Community · Messages · Me**, plus a **Create** button and the alerts bell. Everything that used to live in a long menu is a tile on one of three hub pages (Family, Community, Me). Home opens with a **Today** card: birthdays, events, Eritrean/Ethiopian and Islamic holidays, a story prompt of the week and one next step for new accounts. **Easy mode** (Me → Easy mode) makes text and buttons bigger and hides side content. Escape closes any pop-up.

## v9: QR invites, village communities and voice notes

- **QR codes:** every invite (Family → Invite relatives) can be shown as a QR code to scan or print, for weddings, funerals and reunions. The code library (`public/qrcode.js`, MIT) runs in the browser; nothing is sent anywhere.
- **Villages and towns:** Community → Villages and towns. Search any place from the bundled GeoNames list; each place has one public community that the first person to arrive creates. Places in your profile (hometown, neighborhoods) are suggested. A community with other members can't be deleted by its first member.
- **Voice notes:** a mic button in direct chat, group chat and the post box. Recording happens in the browser (`MediaRecorder`), is uploaded once (max 5 MB, up to 5 minutes), and is only playable by the people who can see the message or post. Deleting a message, post, group or account deletes the file. Browsers that can't record simply don't show the buttons.

## v9: Who is this?

Family → Who is this? Post an old photo with what you know (year, place). Relatives in the same tree suggest names, agree with each other's guesses, and the person who posted it confirms the right one. Confirming thanks everyone who helped and can copy the photo onto that relative's page as a memory. Only people in the same tree can see the photo; blocked people are hidden; you can have 5 photos waiting at a time. Deleting the photo or your account deletes the file.

## v10: link previews, name matching, invite tracker, usage numbers

- **Link previews.** `/join/<token>`, `/s/<token>` and `/` carry Open Graph tags, so a pasted WhatsApp link shows a card ("Tesfay invited you…"). Set `BASE_URL` (for example `https://eri.fam`) so the preview image URL is absolute; behind a proxy that sets `X-Forwarded-Proto`, set `TRUST_PROXY=1`. Invite pages are `noindex`.
- **Names across scripts.** `names.js` matches Ge'ez (መብራህቱ), Arabic and Latin spellings (Mebrahtu / Mebrahtom). It feeds search, duplicate detection and missing-person matching. It is a similarity score, not a dictionary, so unusual spellings can still be missed; the app always asks "Is this who you're looking for?".
- **Invite tracker.** Family → Invite relatives shows joined / waiting / not invited yet, how long each invitation has been waiting, and a Remind button (WhatsApp). API: `GET /api/invites/status`.
- **Usage numbers (admin only).** Moderation → Usage shows the number to watch: families with two or more members active this week. It also shows daily/weekly/monthly active people, return rates after 7 and 30 days and signups per week. Counts only, no names or content (`GET /api/admin/metrics`). Activity is one date per person per day.
- **Security fixes from the review.** Place communities can't be made private or entered when private; recordings can't be fetched after a block; parallel uploads respect the cap of 30; a rate-limited message no longer loses its recording; "Who is this?" has a daily quota that deleting doesn't reset, a photo can only be confirmed once, and merging trees keeps these photos. Regression tests are in `test-sec.js`.
- **Smaller photos.** The browser shrinks anything over ~500 KB to 1280 px before upload. There is no server-side resizing (no image library is installed), so photos uploaded through other clients are stored as sent. Photo and avatar responses are cached for 7 days.

## v11: chat extras, notification emails, deploy checks

- **Chat photos, reactions and search.** Photos can be sent in direct and group chats (only people in that conversation can open them, and they are deleted with the message or account). Each message takes one emoji reaction per person (👍 ❤️ 🙏 😂 😢). The Messages page has a search box over your own conversations.
- **Notification emails in each person's language.** `servertr.js` runs the same phrase book as the browser, so emails and their subject lines follow the language chosen in the app. Anything without a translation is sent in English.
- **Administrator alerts.** A new report creates an in-app alert for the `ADMIN_EMAIL` account and an email at most every 30 minutes.
- **Deploying.** `npm run check` (or `node check-deploy.js`) verifies the Docker image contents, starts the server in production mode and lists the settings your host still needs. See `DEPLOY.md` for the step-by-step and `MODERATION.md` for the day-to-day routine.
- **Photo privacy.** Every uploaded picture has its hidden metadata (GPS position, camera, time, embedded text) removed on the server before it is stored (`images.js`); picture data and colour profiles are untouched. The browser also always redraws JPEGs before upload. Videos and voice notes are stored as sent, so ask people not to share recordings that reveal where they live.

## v12: photo and video editor

Whenever someone adds a photo or video (to a post, a story or a chat), an editor opens first. They can finish with **Use original**.

- **Filters** (11 looks), **Adjust** (brightness, contrast, colour), **Crop** (rotate, flip, square / 4:5 / 3:4 / 9:16 / 16:9, zoom and drag), **Text** and **Stickers** (emoji, including the Eritrean flag; drag to place, resize, recolour), **Trim** (videos, up to 60 seconds) and **Music**.
- **Music.** Five tracks are generated inside the app (calm, warm strings, upbeat, celebration, remembrance), so there are no licensing worries. People can also add a music file from their own device; the Terms say they must have the right to use it. A photo with music is turned into a 10-second video with a slow zoom.
- **How it works.** Everything runs in the browser, and nothing is uploaded until the person taps Done. Filters are computed pixel by pixel, so they look the same on every phone. A finished video is recorded in the browser while it plays, with the music mixed in, so **saving takes as long as the clip plays** and the screen must stay open. Re-saving a video also drops the original file's hidden metadata. The result is MP4 (Safari) or WebM (Chrome, Firefox) and must stay under 20 MB.
- **Checked** in Chromium: filters, crop, text, stickers, trimming, music mixing and upload. **Not checked:** Safari and iPhone (recording and audio there are the likeliest to differ), and long or high-resolution videos on older phones. Where a browser cannot record video, the editor is skipped and the original is used.
- Code: `public/editor.js`; the maths is covered by `test-editor.js`.


## v13 — video clean-up and several administrators

- **Video clean-up (needs `ffmpeg`).** When `ffmpeg` is installed (the Dockerfile installs it), every uploaded video is re-encoded on the server to a 1280-pixel-wide H.264/AAC MP4 with the faststart flag, cut at 60 seconds, and stripped of all metadata (GPS position, device, titles). Phones can upload up to **80 MB**; the stored result must be **20 MB or less**, otherwise the upload is refused with a message. One video is processed at a time so a few uploads cannot use up the server's CPU. Set `VIDEO_TRANSCODE=0` to turn it off; without `ffmpeg` the app falls back to the old behaviour (20 MB, stored as sent, metadata not removed).
- **Several administrators.** `ADMIN_EMAIL` may now list more than one address, separated by commas (`a@example.com,b@example.com`). Each of them sees the Moderation page and receives the report alerts. Administrators cannot suspend each other.
- Tests: `node test-video.js` (skipped if `ffmpeg` is missing) and `node test-admins.js`.

## v14 — Share buttons everywhere

One Share window (`public/v13.js`) now offers **Share…** (the phone's own menu: WhatsApp, Messages, Telegram and so on), **Copy link** and **WhatsApp**. It is on:

| Where | What is shared | Who can open it |
|---|---|---|
| Family event | title, date, place + link | people in the same family tree |
| Public group (members) | group name + link | anyone signed in; private groups have no Share button |
| Memorial page | name, years + link | people in the same family tree |
| My profile | name + link | anyone signed in, limited by your privacy settings |
| Photo (tree album, and post photos you may share) | the **picture file** on phones that allow it, otherwise it is saved to the device | whoever you send it to |

Links look like `/?event=<id>`, `/?group=<id>`, `/?user=<id>`, `/?memorial=<id>`. A link opened before sign-in is remembered for that tab and opens right after sign-in or sign-up. Link previews for these are the generic Eri-Fam card, so no names leak into WhatsApp previews. The Share window has a **Message language** choice (English, العربية, ትግርኛ) that decides the language of the sentence that is sent (preview, WhatsApp, and the phone's share menu all follow it). It starts at the app language and remembers the last choice. Tigrinya dates use the Ge'ez month names and have no weekday. Test: `node test-share.js`; the browser behaviour was checked with Playwright.

## v15: trust and invites
- **Verified relative:** two relatives in the same tree can vouch for someone; the inviter counts as the first. Two vouches earn a "verified relative" badge. It is a trust signal inside a family, not proof of identity. Limit: 20 vouches a day.
- **Short invite codes:** every invite also has a code like `K7M2-9QXP` that can be sent by SMS or read out. The sign-in page has "I have an invite code". The app opens the person's own SMS or WhatsApp with a ready message; Eri-Fam itself does not send SMS.

## v16: family stories and the migration map
- **Family stories:** guided interviews with a bank of questions in English, Arabic and Tigrinya. Record a voice answer per question, type or fix the transcript by hand (there is no automatic speech-to-text), then listen through, print or download the story. Only the family tree sees it; the person telling the story is told and can remove anything.
- **Migration map:** each person lists the places they lived, with years. Coordinates come from the bundled GeoNames extract in `static-data/coords.json.gz` (town and region first, the country's centre as a marked fallback). The map is an offline world drawing; no map service is called.

## v17: family map and moments
- **Family map:** each person can choose to show their city (never anything more precise) to their own family. Trips ("I am going to Toronto from … to …") tell relatives who live within 80 km.
- **Emergency alert:** one tap tells the whole tree. Relatives answer "I am safe", "I can help" or "I will call". Two alerts a day per person; verified email required. These notifications ignore the family-notification setting on purpose.
- **Announcing a passing:** for relatives who do not have an account. Funeral date, time and place, a pasted live-stream link (https only, opened in a new tab; Eri-Fam hosts no video), and a link to the memorial page for tributes.

## v18: Ask Eri-Fam
Questions about the family answered from the tree itself, with no AI service: "How am I related to Selam?", "Whose birthday is next?", "Who are my parents?", "Who in my family lives in Sweden?", "Who is the oldest?", "How many people are in my tree?", "Where was Tesfay born?". It works in English, Arabic and Tigrinya, matches names across spellings and scripts, asks "Which one do you mean?" when two people share a name, and respects privacy settings (hidden birthdays, cities people did not share, blocked people). It recognises these question shapes only; anything else gets example questions.

Not built, on purpose: any feature that holds or moves money, a health map, a document vault, automatic transcription and SMS sending (these need outside services).

## School (server: `v18.js`, screens: `public/v18.js`)
Free courses that members teach and learn, inside Eri-Fam (Community → School). No money moves.
- **Teach:** a course has a title, language, subject, level, an optional cover picture and up to 40 lessons. Each lesson can have text, a video, a voice recording and a photo. A course stays a private draft until it is published (it needs at least one lesson). Up to 15 courses per person.
- **Learn:** anyone signed in can find, open and join a published course. Joining tracks progress lesson by lesson. A learner can ask questions under a lesson (only people in the course and the teacher see them), and rate the course once one lesson is done. Finishing every lesson gives a printable "course finished" page. It says plainly that it is a personal record, not an accredited certificate.
- **Safety:** every course has a Report button (it goes to the normal report list, with a link to the course). Administrators can unpublish a course with a reason and put it back later. A teacher cannot republish a course a moderator took down. Blocked people cannot see each other's courses or files.
- **Privacy and deleting:** deleting a course removes its files, joins, questions and ratings. Deleting an account removes the person's courses, joins, questions and ratings. Leaving a course removes the learner's progress, questions and rating.
- **Share links:** `/?course=<id>` opens a course after sign-in. Share windows send the message in English, Arabic or Tigrinya.
- Test: `node test-v18.js`.
