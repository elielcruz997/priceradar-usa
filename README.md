# PriceRadar USA 0.2

This is a low-cost **local developer preview**, not a hosted shopping service.
The original fictional prototype remains available in `index.html`. The new
price lookup uses a small Python server and SQLite, with no Python packages
or hosted database required to try it.

## Try it on Windows

From this repository in PowerShell, with Python 3.11 or newer:

```powershell
py server.py --demo
```

Open [the local app](http://127.0.0.1:8765/live.html). Search for **Sony**, set a
sample target and check the Watchlist. The `--demo` flag enables only
fictional offers, even if retailer credentials are set. Without it, the app does not substitute made-up prices for
unconfigured or unavailable retailers. Stop the server with Ctrl+C.

## Enable live US lookup

Set credentials only in the terminal launching the server. Never paste them
into the browser, source, GitHub or chat. Do not copy literal placeholders.

```powershell
$env:BESTBUY_API_KEY = 'YOUR_DEVELOPER_KEY'
# Optional; only after eBay grants production Browse access:
$env:EBAY_CLIENT_ID = 'YOUR_PRODUCTION_CLIENT_ID'
$env:EBAY_CLIENT_SECRET = 'YOUR_PRODUCTION_CLIENT_SECRET'
py server.py
```

- **Best Buy**: [Developer portal](https://developer.bestbuy.com/) and
  [Products and Stores API](https://bestbuyapis.github.io/api-documentation/).
  Search catalog products and see the API's current listed price. Enter a ZIP
  and select **Find pickup** on a Best Buy result to check nearby stock for
  that SKU. This does not return a store-specific price or shipping estimate.
- **eBay**: [Browse API](https://developer.ebay.com/develop/api/buy/browse_api/item/search),
  [production requirements](https://developer.ebay.com/api-docs/buy/static/buy-requirements.html),
  and [ZIP filters](https://developer.ebay.com/api-docs/buy/static/ref-buy-browse-filters.html).
  Returns US fixed-price marketplace listings. With a ZIP, request delivery
  offers or seller-arranged pickup within 25 miles. The marketplace receives
  the search and ZIP when needed. A pickup listing is not chain-store
  inventory. No affiliate integration is enabled.

Search results are candidates, not a guarantee of matching variants. Check
the exact model, condition, seller and linked offer. If shipping is unknown,
the app does not treat it as free. Displayed prices exclude tax. The app
fetches on request; seller listings and retailer inventory can change.

## History and alerts

The [Best Buy terms](https://developer.bestbuy.com/legal) and
[eBay API agreement](https://developer.ebay.com/support/api-license-agreement)
limit data use. This preview does **not** store those retailer prices, build
their historical series, or poll them for target alerts. It stores only
explicitly fictional samples or data you own or have permission to archive
and monitor. It does not backfill historical observations.

For a real authorized feed, supply a JSON file that your own authorized
supplier or inventory process updates. See `demo-offers.json` for the
format: a list of offers with stable `id`, `title`, integer `price_cents`,
and optional `shipping_cents`, `condition`, `gtin`, and HTTPS `url`.
Keep your feed outside the public repo. Point the preview to it:

```powershell
$env:PRICERADAR_AUTHORIZED_FEED = 'C:\path\to\local-offers.json'
py server.py
```

Only add this feed if you have the right to store, monitor and display it.
Replace the feed file atomically when updating it. The app checks tracked
offers every five minutes by default (minimum 30 seconds; useful for a local
test). A saved target applies to the **item price** before shipping and tax.
The in-app alert records a drop from above the target to at or below it.
It does not email or text anyone and checks only while the server is running.
Data lives under `~/.priceradar-usa` unless `--data-dir` overrides it.

## Test and deployment boundary

Run `py -m unittest discover -v` and `node --check live.js`. Tests use simulated
provider responses. They do not prove production access or actual pickup stock.
The server binds to loopback only; GitHub Pages can still host the original
static prototype but cannot run the live integration. Do not expose this
single-user app to the public. A public beta needs a production backend,
per-user accounts and permissions, abuse controls, notification consent,
and explicit data rights for each retailer and historical feed.
