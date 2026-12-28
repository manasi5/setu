# Setu

Setu helps a small auto-component workshop answer a customer who rejected a lot. It reads the rejection, asks the machine operator what happened, and prepares a reply that the owner approves.

Built from `Bharosa_PRD_v1.1` (Setu is the new name). React, TypeScript, Vite, Tailwind, shadcn/ui, Supabase.

## Run it on this Mac

    npm run local          # app at http://localhost:5180, no accounts needed

This starts real Postgres, PostgREST and the Edge Functions. Only sign-in and file storage are small stand-ins (`local/stack.mjs`). Data stays in `.local/`; delete that folder to start clean. Needs an Apple silicon Mac and `.local/bin/postgrest` (v14.1, from the PostgREST releases page).

To use AI locally, copy `.env.functions.example` to `.env.functions` and add a key.

## Test

    npm test               # security, workflow and AI routing
    npm run test:browser   # the whole journey in Chrome

## Put it live (₹0)

1. Create a free project at supabase.com. Then:

       npx supabase login
       npx supabase link --project-ref YOUR_REF
       npx supabase db push
       npx supabase config push

   `config push` turns off "Confirm email" (`supabase/config.toml`), because Supabase's built-in email is only meant for testing. Turn it back on after adding your own SMTP.

2. Fill in `.env.functions`. `LINK_SECRET` is any random text of 32+ characters (`openssl rand -hex 32`); changing it later ends every operator link. Do not turn on billing for the AI keys, so they cannot cost anything.

       npx supabase secrets set --env-file .env.functions
       npx supabase functions deploy

3. In Supabase, Authentication: set the Site URL to your web address and add `/reset`, `/welcome` and `/login` as redirect URLs. Password reset needs your own SMTP.

   **Google and Apple sign-in** are off until you switch them on under Authentication > Sign In / Providers. Google needs a free OAuth client from Google Cloud. Apple needs a paid Apple Developer account. Both use `https://YOUR_REF.supabase.co/auth/v1/callback` as the return address. Turn "Confirm email" back on first: without it, someone can sign up with another person's email and share the account when that person later uses Google.

4. Deploy the website with the values from `.env.example` (`VITE_SUPABASE_ANON_KEY` takes the publishable key, `sb_publishable_...`):

       npx vercel deploy --prod

## Where things are

| Path | What |
|---|---|
| `src/pages` | Screens |
| `supabase/migrations` | Tables, row security, approval guard, metrics views |
| `supabase/functions/_shared/ai.ts` | Model choice, fallback, limits, usage log |
| `supabase/functions/_shared/rules.ts` | Checks on every AI answer, and the no-AI fallback |
| `supabase/functions/api`, `operator` | Signed-in API, and the public operator link |
| `docs` | Product, design and analytics notes |
