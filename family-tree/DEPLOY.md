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

## 2b. Supabase (the database)

1. Create a project at supabase.com (pick the region closest to most of your families). Save the **database password** it asks for; Supabase cannot show it again.
2. Click **Connect** at the top of the project page, choose **Session pooler**, and copy the address. It looks like `postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`.
   - Use the **Session pooler** (port **5432**). Do not use the "Transaction pooler" (port 6543): Eri-Fam keeps one connection open to make sure only one copy runs, and the transaction pooler breaks that (the app prints a warning if it sees 6543).
   - The "Direct connection" also works, but it needs IPv6, which many hosts do not have. The session pooler works everywhere.
3. Replace `[YOUR-PASSWORD]` with your password. If the password has symbols such as `@`, `#`, `/` or `%`, change them to `%40`, `%23`, `%2F`, `%25` in the address, or pick a simpler password.
4. Put the finished address into `DATABASE_URL` on your host. Never paste it into chat or into the code.
5. Start the app once. It creates its two tables (`eri_state`, `eri_files`) by itself and turns on Row Level Security on both, so Supabase's public web API cannot read them. In Supabase, **Table Editor** should show both tables marked with RLS on. You do not need Supabase's own sign-in, storage or API: the app only uses the database.
6. Encryption is on automatically for hosted databases. The certificate is not checked by default, because Node does not know Supabase's authority. To check it too, download the CA certificate from Supabase (**Database → Settings → SSL**), set `DATABASE_CA` to its text, and set `DATABASE_SSL=verify`. `DATABASE_SSL=off` switches encryption off.
7. Backups: the free plan has none you can restore from. Turn on daily backups (paid plan) before real families join.
8. Photos, voice notes and videos are stored in the same database (the `eri_files` table), so the database size grows with them. The free plan's 500 MB fills quickly. Plan on a paid plan once families start posting.

## 2c. Photo and video storage (Cloudflare R2, optional but recommended)

Without this, photos, voice notes and videos are stored in the database (or on the host's disk). That works for a few hundred people, but it makes the database big and costly. Move them to a bucket and your bill stops growing with every upload. Cloudflare R2 charges roughly $0.015 per GB a month and nothing for downloads.

1. In Cloudflare, open **R2 Object Storage** and create a bucket (any name, for example `eri-fam-files`). Leave it **private**. Never turn on public access: the app checks who may see each file.
2. Open **Manage API tokens → Create API token**, give it **Object Read & Write** for that one bucket, and copy the **Access Key ID** and **Secret Access Key** (shown once). Also copy the **S3 endpoint** shown for your account, like `https://<account-id>.r2.cloudflarestorage.com`.
3. On your host set these (never in chat or in the code):

| Name | Value |
|---|---|
| `S3_ENDPOINT` | the address from step 2 |
| `S3_BUCKET` | the bucket name |
| `S3_ACCESS_KEY_ID` | from step 2 |
| `S3_SECRET_ACCESS_KEY` | from step 2 |
| `S3_REGION` | `auto` (only change it for Amazon S3: use the real region, such as `eu-west-1`) |
| `S3_PREFIX` | optional folder inside the bucket |

4. Start the app. On start it writes, reads and deletes a tiny test file. If the key, secret or bucket is wrong, it stops with a clear message instead of losing uploads later. The start-up line says `photos and videos: bucket <name>`.
5. **Already have files?** Copy them first, with the app stopped, from your own computer: `node migrate-files-to-s3.js` (see the top of that file for the exact settings). It only copies, never deletes, and you can run it again safely. Then start the app with the `S3_` settings. Once you've checked that old photos still show, you can clear the old copies.
6. Any other S3-compatible service works the same way (Amazon S3, Backblaze B2, MinIO).
7. **Backups:** the bucket is not part of the database backups. Turn on versioning or keep a periodic copy, because a deleted photo is gone for good.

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
