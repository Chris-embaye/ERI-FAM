# Deploying Eri-Fam

Do these in order. Each step says what you need and how to know it worked. Nothing here has been run against a real Render, Fly, Supabase or email account yet, so the first deploy may need small fixes. Send me the error text if it does.

## 0. Before you start

Run the checks on your own computer:

```bash
cd family-tree
npm install
npm test            # every suite should say ✅
npm run check       # lists what your host still needs
```

`npm run check` starts the app the way the host will, and tells you which settings are missing. Run it again on the host with `--strict` once everything is set; it then fails if a required setting is missing.

## 1. Accounts you need

| What | Why | Examples |
|---|---|---|
| A host | runs the app | Render (easiest), Fly.io |
| A database | so data survives redeploys | Supabase, or any Postgres |
| An email service | verification and password-reset emails | any provider that gives you an `smtps://` address (Resend, SendGrid, Mailgun, Brevo, your domain's mail) |
| A domain (optional but recommended) | `eri-fam.yourname.com` instead of `onrender.com` | any registrar |

## 2. The settings (set them on the host, never in chat or in the code)

| Name | Value | Required |
|---|---|---|
| `NODE_ENV` | `production` | yes (already in `render.yaml` / `fly.toml`) |
| `TRUST_PROXY` | `1` | yes (already set) |
| `BASE_URL` | your public address, `https://...` | yes |
| `DATABASE_URL` | Postgres connection string | yes for real use |
| `SMTP_URL` | `smtps://user:password@host:465` | yes |
| `MAIL_FROM` | `Eri-Fam <hello@yourdomain.com>` | yes |
| `ADMIN_EMAIL` | the email(s) you sign up with, to moderate; separate several with commas | yes |
| `VAPID_SUBJECT` | `mailto:you@yourdomain.com` | recommended |

**Database.** With `DATABASE_URL` set, the app stores everything in Postgres. Photos and voice notes are still files in `DATA_DIR`, so keep the disk or volume attached. If you start with the file store and switch later, run `DATABASE_URL=... node migrate-to-pg.js` once, with the app stopped, to move the data.

## 3. Render

1. Push this repo to GitHub and merge pull request #3 so `main` has the app.
2. In Render: **New → Blueprint**, pick the repo. It reads `render.yaml` (a Docker service with a 2 GB disk at `/data`; disks need a paid plan).
3. Fill in the settings from the table above when it asks (`sync: false` ones).
4. Wait for the first deploy, then open `https://<name>.onrender.com/healthz`. It should show `{"ok":true}`.
5. Keep it at **one instance**. Live chat and file storage assume a single server.

## 4. Fly.io (alternative)

```bash
cd family-tree
fly launch --no-deploy --copy-config
fly volumes create eri_fam_data --size 1
fly secrets set BASE_URL=https://<app>.fly.dev SMTP_URL=... MAIL_FROM=... ADMIN_EMAIL=... DATABASE_URL=...
fly deploy
```

## 5. After the first deploy: ten-minute test

Do this with two real phones and two different email addresses.

1. Sign up on phone A. Confirm the verification email arrives and its link works.
2. Add a parent and a child in the tree. Invite the child by WhatsApp and open the link on phone B. Check the preview card looks right when you paste the link into WhatsApp.
3. On phone B, sign up through the invite. Both phones should now show the same tree.
4. Send a chat message, a photo and a voice note each way. Check the other phone gets them without a reload.
5. Post with a photo; react and comment from the other phone.
6. Switch phone B to Arabic and to Tigrinya and look at every tab.
7. Use "Forgot password" and confirm the reset email arrives.
8. Report a post from B. On A (the `ADMIN_EMAIL` account) check the alert arrives and Moderation shows it.
9. Install the app to the home screen on both phones.
10. Settings → Download my data on A.

## 6. Before you tell anyone

- [ ] Native Tigrinya and Arabic speakers have read the app.
- [ ] A lawyer has reviewed `public/terms.html` and `public/privacy.html`, and the `[bracketed]` gaps are filled in (`npm run check` flags them).
- [ ] You have read `MODERATION.md` and know who looks at reports each day.
- [ ] Backups: with Postgres, turn on your provider's daily backups. The disk with photos needs snapshots too (Render: disk snapshots; Fly: `fly volumes snapshots`).
- [ ] You tested restoring a backup at least once.
