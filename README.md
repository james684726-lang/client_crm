# Client desk

A CRM for an agency that sells Google Business Profile work and websites.

- **Dashboard (view only):** Today, Verified (4 steps: initial report, final report, client call and meeting, meeting done), Unverified (flyer and meeting steps), Meetings, Websites, Team daily.
- **Manage:** every form, with edit and delete.
- **Form-only links:** `/#form-daily` and `/#form-client`.
- Zoom click-to-call, Google Calendar and Gmail buttons.

It is one page (`public/index.html`) with a Supabase database and Supabase sign-in. Vercel serves it.

## Setup

### 1. Supabase
1. Create a project at https://supabase.com.
2. **SQL Editor → New query**, paste `supabase/schema.sql`, click **Run**.
3. **Authentication → Users → Add user → Create new user** for each team member (email + password, tick *Auto confirm user*).
4. **Authentication → Sign In / Providers → Email**: turn off **Allow new users to sign up**, so only people you add can sign in.
5. **Project Settings → API**: copy the **Project URL** and the **anon public** key.

### 2. Vercel
1. https://vercel.com → **Add New → Project** → import this GitHub repository.
2. Leave the framework preset as **Other**. `vercel.json` already sets the build command and output folder.
3. Under **Environment Variables**, add:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_ANON_KEY` = the anon public key
4. Click **Deploy**. Every push to `main` deploys again automatically.

### 3. Move your data
1. In the old Client desk (in Claude): **Manage → Team, form links, import → Copy full backup**.
2. In the new site, sign in, open the same page, paste into **Paste a backup**, click **Load backup**.

## Notes
- The anon key is meant to be public. Data is protected by the sign-in and the row-level security rules in `schema.sql`.
- Automatic Google Calendar sync uses the Claude connector, so it runs only when the page is open inside Claude. The calendar, Meet and Gmail buttons work everywhere.
