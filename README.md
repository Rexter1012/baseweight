# Baseweight

Ultralight gear tracker. Plain HTML and JavaScript, no build step.

- `index.html` is the splash page (home).
- `app/index.html` is the app. `app/gate.js` handles sign-in, cloud saving and the 14-day trial.
- `config.js` holds the public Supabase settings.
- `supabase/schema.sql` creates the database tables and security rules.
- `vendor/supabase.js` is the Supabase browser library, kept in the repo so the site does not depend on a CDN.

## One-time setup

1. **Database.** In Supabase open **SQL Editor > New query**, paste all of `supabase/schema.sql`, and click **Run**.
2. **Key.** In Supabase open **Project Settings > API**. Copy the **anon / publishable** key into `config.js` (replace `PASTE_ANON_KEY_HERE`). Never use the `service_role` key.
3. **Login settings.** In Supabase open **Authentication > URL Configuration**. Set **Site URL** to your Vercel address, and add `https://YOUR-SITE/app/` under **Redirect URLs**.
4. **Beta email limits.** Supabase's built-in email sender allows only a few emails an hour. For a small friends beta, go to **Authentication > Sign In / Providers > Email** and turn off **Confirm email**. Before a public launch, set up your own email sender (SMTP) and turn it back on.
5. **Deploy.** In Vercel, import this GitHub repo. Framework preset: **Other**. Leave the build command and output directory empty. Click Deploy.

## Giving a friend free access

In Supabase **SQL Editor** run (use their email):

    update public.accounts set paid = true, paid_at = now()
    where user_id = (select id from auth.users where email = 'friend@example.com');

## Payments (next step)

Set `checkoutUrl` in `config.js` to a Stripe Payment Link. The app adds the buyer's id and email to the link. A small server function must then set `paid = true` when a payment succeeds. Until that exists, mark buyers paid by hand with the SQL above.
