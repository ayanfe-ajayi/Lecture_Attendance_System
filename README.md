# SmartAttend

Lecture attendance for students and lecturers, built with React, Vite, and Supabase Auth/PostgreSQL. Students select courses, scan rotating attendance QR codes, and view their history. Lecturers manage classes, attendance windows, registers, and CSV reports.

## Local development

Use Node.js 22.12 or newer within Node 22, and npm.

```powershell
npm ci
Copy-Item .env.example .env
# Fill in the two browser-safe settings in .env.
npm run dev
```

`npm run build` creates `dist/`. `npm run preview` serves that build locally. Production builds fail if Supabase settings are missing, placeholders, or a server-only key is supplied. Build tools in `devDependencies` are required during hosting builds.

## Supabase database

For a new Supabase project, run these SQL files once in SQL Editor, in this order:

1. `supabase/migrations/20261125000100_foundation.sql`
2. `supabase/migrations/20261125000300_shared_catalog_and_sessions.sql`
3. `supabase/migrations/20261125000400_lasu_catalog_seed.sql`
4. `supabase/migrations/20261125000500_lecturer_registration.sql`
5. `supabase/migrations/20261125000600_qr_check_in.sql`
6. `supabase/migrations/20261125000700_attendance_reports.sql`
7. `supabase/migrations/20261126000100_disable_default_lecturer_code.sql`
8. `supabase/migrations/20261126000200_camera_link_login_window.sql`

Migration 002 is retained as historical database migration history; skip it on new installations and never apply it after 003. On an existing database, apply only migrations that have not already run. Do not rerun the foundation or the revised migration 005 on an existing installation.

The new migration disables the old shared lecturer code, including on existing projects. After all migrations, paste `supabase/setup/configure-lecturer-registration.sql` into SQL Editor, replace its placeholder with a new private six-digit code **in SQL Editor only**, and execute it. Never save the real code in a repository file. Rerun that setup with a new code whenever rotation is needed. Existing lecturer accounts keep their roles. The optional `supabase/setup/provision-lecturer.sql` can grant lecturer access to a separate confirmed account without enabling shared-code registration.

Enable email/password Auth, email confirmation, a minimum password length of 12, and production SMTP. Keep the Data API and row-level security enabled; do not expose the `private` schema. Use Supabase signup rate limits for shared-code registration. Anyone who knows that code can register as a lecturer.

The course seed contains a published LASU Computer Science curriculum snapshot, not a verified current registration list. Its source is identified in the seed migration; catalogue corrections should use new migrations.

## Deploy from GitHub to Netlify

1. Push this project to your GitHub repository using Git. `.gitignore` excludes local environment files, dependencies, build output, reports, and report working files. Keep `.env.example` and `package-lock.json` in the repository. Do not upload the whole folder through GitHub's browser uploader: it does not apply Git ignore rules.
2. Import the GitHub repository into Netlify. The root `netlify.toml` supplies Node 22, build command `npm run build`, publish directory `dist`, and the single-page application rewrite. Leave the base directory at the repository root.
3. Add these environment variables in Netlify with a scope that includes builds, then deploy:

   | Variable | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Your Supabase HTTPS project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Your Supabase publishable key, or legacy `anon` key |

4. In Supabase **Authentication > URL Configuration**, set **Site URL** to your final HTTPS Netlify/custom-domain origin. Add that exact origin and its `/reset-password` URL to **Redirect URLs**. For local development, optionally also allow `http://127.0.0.1:5173` and `http://127.0.0.1:5173/reset-password`. Signup redirects to the origin; password recovery redirects to `/reset-password`.
5. Check sign-up/email confirmation, login, password reset, direct visits to nested routes, and QR attendance on an HTTPS phone browser. Hosted database permissions and real-device camera behavior still require deployment verification.

Changing a build environment variable requires a new deploy. Give preview deployments their own development Supabase project if they should not use production data, and allow only their intended Auth redirect URLs.

Netlify references: [Vite deployment](https://docs.netlify.com/build/frameworks/framework-setup-guides/vite/), [build environment variables](https://docs.netlify.com/build/configure-builds/environment-variables/).

## Secrets and application behavior

Attendance QR codes open `/check-in` on the origin displaying the lecturer's QR (production: `https://unismartattend.netlify.app`). Students can scan with their phone camera, open the link, sign in, and receive a confirmed check-in without finding the session manually. Signed-in students check in immediately. The in-app scanner accepts these links and older internal QR payloads. The token stays in the URL fragment across sign-in and is not included in hosting requests; no login credentials are placed in QR codes.

Migration `20261126000200_camera_link_login_window.sql` gives each rotating code up to two minutes of validity to allow time for login, capped by the attendance window deadline. Codes still rotate every 15 seconds. This increases the time a shared code can be reused; expired codes require another scan. Students must already have selected the course before the session started. Closed/cancelled sessions and ineligible accounts cannot check in. Apply this migration once to existing databases before using the new flow; no Netlify environment variable or new Auth redirect URL is required for `/check-in` because password login stays on that page.

`.env` stays local. Only the two browser-safe values shown above are required for hosting. Every `VITE_` value is public in the browser bundle; environment variables do not hide frontend keys from visitors. Never add a Supabase secret/service-role key, database password, or lecturer registration code to frontend variables, source, or Netlify build configuration. Authorization is enforced by Supabase RLS and protected database functions.

If real credentials were uploaded to another repository previously, revoke/rotate them and remove them from that repository's history; ignore rules cannot erase prior commits.

Auth sessions stay in memory, so reloading requires sign-in. Camera access requires HTTPS or localhost. Rotating QR codes do not prove physical presence. Attendance summaries exclude open/cancelled sessions and calculate present divided by eligible completed sessions; reports and CSV exports use authorized database results.

Test files and demo/catalogue-generation scripts have been removed for this production handoff. Local school reports and research remain on disk but are ignored by Git.
