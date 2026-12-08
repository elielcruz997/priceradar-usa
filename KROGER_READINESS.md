# Kroger integration: offline contract only

Source: operator-provided Locations API 1.2.3 and Products API 1.3.0 OpenAPI documents. These describe technical capabilities, not a license to compare prices.

- OAuth client credentials, Products scope `product.compact`; token path `/v1/connect/oauth2/token`.
- Find stores by five-digit ZIP using `/v1/locations`; preserve eight-digit location IDs.
- Require explicit store selection before fuzzy product searches, with a conservative default of ten results. Do not equate fuzzy matches with identical items.
- Product detail uses the provider-returned 13-digit ID and store filter. The product-list ID filter is documented to ignore other parameters; barcode conversion is not assumed verified.
- Keep regular and promotional prices distinct; distinguish sold-by-weight from sold-by-unit and missing stock from out-of-stock. In-store fulfillment alone is not stock confirmation. Never assume free shipping.
- Documented quotas: Locations 1,600 requests/day per endpoint; Products 10,000/day. Future application caps should be lower and globally enforced.
- Public API acceptable use restricts cross-retailer comparison and retention of customer-derived data. Obtain explicit written permission covering intended use, and independently review current terms at https://developer.kroger.com/terms. Technical access or an API token is not that permission.

The offline contract is not imported by the hosted application, performs no HTTP requests, uses no credentials, and does not store or display retailer data. Tests contain synthetic inputs only. No configuration or production activation until permission, applicable license, rate limits, security and end-to-end gates have been verified.

## Local fictional interface
Run `python kroger_preview.py` and open `http://127.0.0.1:8766`. Try ZIP 45044, choose a fictional store, and search milk or apples. This loopback-only prototype is not a hosted asset or live retailer integration. No real API data, credentials, or persistent storage. Unit estimates remain separate from package prices. Browser QA runs desktop and 320px mobile Chromium/WebKit. Do not deploy or enable retailer connections without the release and permission gates above.
