# PriceRadar 0.5: private customer account preview

This branch builds on v0.4-price-data. It is not a public launch. The existing shared beta password still protects the Render application. Supabase Auth manages customer credentials; the browser holds a short-lived access token in memory only. There is no token refresh, recovery UI, account deletion UI, automated monitoring or email alerts yet. Do not remove the beta gate.

## Free database setup (manual until the Supabase account is connected)

1. Create a dedicated project at https://supabase.com/dashboard on a Free organization, with a US region. Do not select Pro, paid add-ons or a paid SMTP provider.
2. In SQL Editor apply history_schema.sql and accounts_schema.sql. Never expose the price_history schema in the Data API. Confirm RLS is enabled for public.priceradar_watchlist and test as two different authenticated users plus unauthenticated access.
3. Enable email/password Auth; keep email confirmation enabled. Set Site URL and allowed redirect URL to https://priceradar-usa-beta.onrender.com/account.html. Keep signups disabled or limited to invited/approved testers until CAPTCHA, abuse controls and a privacy review are ready. Supabase's default email delivery has restrictions (including team-only recipient restrictions); use permitted test accounts or dashboard-created confirmed test users for private testing. Never disable confirmation for public signup.
4. In Render Environment set SUPABASE_URL to the project's https://...supabase.co URL and SUPABASE_PUBLISHABLE_KEY to the sb_publishable_... key. Never use a secret key, service-role key, database password or access token in browser config. The backend refuses other key formats. Do not commit credentials.
5. Review and test v0.4 before merging v0.5 into the deployed branch. Verify the beta gate, disabled configuration screen, signup/confirmation/sign-in/logout, per-user watchlist isolation, 100-slot cap and invalid GTIN handling.

The watchlist stores user-entered labels, validated barcode, condition and target only; no retailer offer data is saved. The private history schema remains unpopulated and unused. No new resource was provisioned by this branch. Before public launch add secure recovery/deletion flows, consent and retention policies, rate limits, CAPTCHA and reliable email delivery. Free Supabase projects may pause after low activity; back up authorized data securely and observe retention terms.

## Private beta integration
The schema is already installed in the dedicated free project; do not reapply it blindly. The UI now offers invite-only sign-in. Disable new user signups in Supabase Auth before deployment (hiding a signup button is not a security boundary); provision confirmed test users through the dashboard. No retailer offer is saved to a watchlist automatically. The live comparison service must retain the existing beta gate.
