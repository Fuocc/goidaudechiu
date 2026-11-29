# Staging

A cloud copy of the `dev` branch for testing and visual checks. Nothing in it depends on anyone's laptop or browser. Set up 2026-11-29.

| What | Where | Updates |
|---|---|---|
| Dashboard | https://goidaudechiu-staging.netlify.app (Netlify site `goidaudechiu-staging`, team "Y Oi Spa") | Republishes on every push to `dev` that changes `dashboard/` |
| Backend | https://goidaudechiu-staging-api.onrender.com (Render web service `goidaudechiu-staging-api`, free plan, Singapore) | `.github/workflows/staging-backend-deploy.yml` calls the Render deploy hook on every push to `dev` that changes `backend/` |

**Deploy limit:** the Netlify plan allows about 19 deploys a month (likely shared by every Netlify site in the team), and the owner wants a deploy only when it's a must. Every push to `dev` that changes `dashboard/` spends one. Batch dashboard changes into one push, and don't push `dashboard/` only to look at a small change. Changing Netlify settings needs the owner's yes.

The free Render plan sleeps when idle, so the first request after a while can take up to a minute. Health check: `/api/health` returns `{"status":"ok"}`.

## Data: staging uses live

Staging points at the **production Supabase** and the **production Clerk instance**. Everything done on staging is real data.

- Every test booking starts with `TEST · ` and is deleted afterwards (same rule as `CLAUDE.md`).
- The staff test account `cltest` is a real staff account on live too.

## Signing in

- Staff user `cltest` (Clerk user name, role `staff`). Clerk only accepts user names of 2 to 8 characters.
- The password is the GitHub secret `STAGING_TEST_PASSWORD`. Agents never ask for it in chat or type it themselves: the owner types it into the app's password form.
- `.github/workflows/staging-test-user.yml` creates the account, or resets its password and role, from the secrets `CLERK_SECRET_KEY` and `STAGING_TEST_PASSWORD`. Run it from the Actions tab if the account is lost or the password changes.

## Booking guard tests

- `.github/workflows/booking-guard-tests.yml` ("Booking guard tests") runs `npm run test:guard` on GitHub, against the Supabase in the secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Start it with "Run workflow" on `dev`.
- Only one run at a time: each run wipes all `TEST-GUARD · ` data. The workflow queues a second run instead of overlapping, but a local `npm run test:guard` would still clash with it.
- Check-in tests only run between 10:30 and 20:00 Vietnam time.

## Config

Env vars only, no code switches:

- Netlify: `VITE_API_BASE` (backend URL + `/api`), `VITE_CLERK_PUBLISHABLE_KEY`. Both are read at build time, so a redeploy is needed after changing them.
- Render: `ALLOWED_ORIGINS` and `CLERK_AUTHORIZED_PARTIES` (the Netlify URL), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLERK_SECRET_KEY`, `GEMINI_API_KEY` (only for the AI assistant), `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`. The backend crashes at start without the three VAPID values.
- GitHub secrets: `RENDER_STAGING_DEPLOY_HOOK`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLERK_SECRET_KEY`, `STAGING_TEST_PASSWORD`.

## Notes

- Pushing to `dev` still needs the owner's request (see `CLAUDE.md`). `main` is never touched from staging work.
- Cloud browsers run on UTC, so the calendar's "now" line shows UTC time; the spa is on Asia/Saigon (UTC+7).
