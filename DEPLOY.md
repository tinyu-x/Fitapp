# FitTrack V3.0

## Protect the records on your iPhone

1. Before changing the live site, open the existing FitTrack Home Screen app, go to History, and export a JSON backup to Files. Keep the old app installed.
2. Test V3 on a Netlify preview with a separate Supabase project and sample data. A preview has its own browser storage and cannot see the records on the live address.
3. When you're ready to publish, use the **existing Netlify site and exact same HTTPS address** (currently [f1t-tracker.netlify.app](https://f1t-tracker.netlify.app/)). The new files keep the root app path, manifest start URL, and service worker scope.
4. Reopen the installed app while online. If the old interface still appears while the service worker updates, close and reopen it again. V3 reads `fittrack-v2` in place and stores a separate V3 copy. Verify a few weights and completion marks under History before signing in to sync.
5. The initial training week is the highest numbered week with a saved entry, or Week 1 for a new device. Confirm it in Settings. Use **Start week** to advance. Earlier weeks become read only.
6. Sign in on the iPhone first so its records become the first cloud copy. After it says **Synced**, sign in on the Mac. Changes to different records merge after reconnecting. Conflicting edits to the same record pause sync so you can export both copies before choosing one.

## Configure services

1. Copy the extracted files to a new branch in the existing Fitapp repository. Keep the V1 commit in Git history. Let Netlify build from that repository. The publish directory is `public` and the server functions live under `netlify/functions`. A static drag-and-drop deploy only serves the workout interface.
2. Apply the SQL in `supabase/migrations/202612020001_fittrack_v3.sql` to a test project first. The migration adds dedicated V3 tables and procedures. It has no statements that drop or modify other application tables. Enable email/password auth, set the Site URL for your environment, create your account, and turn off open signup if this app is only for you.
3. In Netlify, enter the variables from `.env.example` under the environment used by Functions. Set `FITTRACK_ALLOWED_USER_ID` to your Supabase account UUID. Use a Supabase publishable or legacy anon key for `SUPABASE_PUBLISHABLE_KEY`. Use the legacy service-role JWT for `SUPABASE_SERVICE_ROLE_KEY`. Keep that key and `GEMINI_API_KEY` in Netlify's server settings. Select a Gemini model available to your API project and set its model ID without the `models/` prefix in `GEMINI_MODEL`. The app caps coach requests at 24 per account per day. Verify that your selected model and project stay within your intended allowance.
4. To enable push, install dependencies with `npm install`, run `npx web-push generate-vapid-keys` locally, and save the resulting pair to the matching Netlify variables. Set `VAPID_SUBJECT` to a valid `mailto:` contact or public HTTPS URL. Set `FITTRACK_PUSH_ENABLED=true` for the intended environment after testing. Keep the private VAPID key in Netlify. Open the Home Screen app on iPhone, sign in, and enable notifications in Settings.
5. Netlify's scheduled reminder checks run every 15 minutes on the published deployment. On previews use **Run now** in the Functions dashboard during a matching reminder window. Check delivery, quiet hours, and the link opened when tapping the alert. Reminders use the synced copy. Offline workout completion can suppress alerts only after it syncs.
6. Check the host and provider usage dashboards before enabling the live reminder schedule. The implementation targets free allowances, which vary by account, plan, and model.

## Test and recovery

Run `node --test` for local tests. A test deploy with a test account is needed to confirm the live Supabase migration, Netlify Functions, real Gemini responses, and push on an actual iPhone. Test a workout edit in Coach, approve it, inspect a past week, and preview a restore from Plan versions. Confirm the original chest press is still in the initial plan. Check weight entry on Safari, gym switching, the timer, and logging and reopening in airplane mode after the first online visit.

Cloud sync keeps up to 12 prior revisions. Download older revisions from Settings under Recover a cloud backup and import missing workouts under History. The device also supports CSV export and JSON backup. On a fresh V3 install a full V3 JSON backup can restore your settings and plans. On a device that already has V3 data, import adds missing workout records and new gym profiles while favoring existing records. If cloud sync pauses because the same record changed on two devices, download a backup of each before loading the cloud copy in Settings.

If you need to roll back, export V3 JSON before republishing the previous Netlify deploy at the same site address. The previous app will still read the original iPhone storage. Workouts logged in V3 remain in its separate store and backup.

References: [Netlify scheduled functions](https://docs.netlify.com/build/functions/scheduled-functions/), [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [Gemini API](https://ai.google.dev/api/generate-content), and [iPhone Web Push](https://webkit.org/blog/13878/).
