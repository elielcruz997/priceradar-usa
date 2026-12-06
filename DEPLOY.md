# PriceRadar USA 0.3 — private hosted beta

This branch adds a read-only, password-protected WSGI web app using the existing US retailer integrations. The original local developer preview remains available. Do not expose server.py directly to the internet.

## Deploy using Render

1. Sign in at https://dashboard.render.com/ and connect GitHub.
2. Select New > Blueprint and select this repository and the v0.3-hosted-beta branch (or main after the pull request is merged).
3. Review render.yaml and confirm the Free web service plan before deploying. Do not approve paid resources unless you intend to pay.
4. Open the created service's HTTPS URL. In its Environment settings, locate the generated PRICERADAR_BETA_PASSWORD. Use username beta and that password. Keep the password secret. Use only HTTPS except for localhost testing.
5. The initial mode is explicitly fictional (PRICERADAR_DEMO=1). Search Sony or Keurig to try it.
6. To enable actual lookup, configure BESTBUY_API_KEY and/or EBAY_CLIENT_ID and EBAY_CLIENT_SECRET in Render's environment settings, with appropriate retailer access. Change PRICERADAR_DEMO to 0 and redeploy. Never commit secrets.

The hosted preview does not save customer information, price observations, or watchlists. It has no user accounts and uses a shared private-beta login. Do not distribute that login publicly. Search and ZIP data may be transmitted to enabled sources. Only eligible US retailer offers are searched; verify variant, seller, condition and shipping. Exact GTIN filtering only includes offers returning a matching identifier, not all potential matches.

Free hosting may sleep and has usage limits. This release intentionally avoids persistent storage and scheduled polling. A public release requires account isolation, durable storage, stronger quota controls, privacy review and licensed price history/alerts. The existing sample charts remain fictional. The hosted app does not import historical data or claim to track all stores. Product images are not implemented.

## Local checks
Install requirements.txt, then run:
    python -m unittest discover -v
    node --check hosted.js
On a POSIX shell:
    export PRICERADAR_BETA_PASSWORD="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
    gunicorn hosted:application --bind 127.0.0.1:8765 --workers 1 --threads 4
Use the printed/generated environment password locally (not in a public log or repository). On Windows, Gunicorn is not natively supported; use WSL or run the existing server.py local preview instead.
