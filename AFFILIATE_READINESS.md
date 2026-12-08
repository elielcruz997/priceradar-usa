# eBay Partner Network — disabled by default

Application received; final approval outstanding. Do not set activation variables until written approval for the website and applicable promotional methods is verified. Sources: https://developer.ebay.com/api-docs/buy/static/api-browse.html and https://partnernetwork.ebay.com/resources/affiliate-disclosure-faq and https://partnernetwork.ebay.com/page/network-agreement .

The official Browse API returns itemAffiliateWebUrl when the campaign context is provided. Only use same-item HTTPS eBay US URLs with the configured ten-digit campaign ID. Missing or invalid tracked URLs fall back to the original listing. No redirects, automatic clicks, ranking changes, user identifiers, new cookies, local click logs or retailer data persistence. Demo remains unaffected. Ads are disclosed next to each monetized link, including basket summary and offer cards.

After approval: create a campaign in EPN, confirm website/domain and disclosure requirements, configure EBAY_AFFILIATE_CAMPAIGN_ID and EBAY_AFFILIATE_ENABLED=1 in Render only with authorized release. Verify response format and disclosures using a controlled test; do not generate artificial clicks or purchases. Use EPN's reporting dashboard for aggregate clicks, qualifying transactions and actual earnings rather than collecting shopper identities. No custom statistics or revenue dashboard is implemented in this batch; do not estimate earned revenue from clicks. If approval is revoked, disable the flag.

No paid services or changes to production in this pull request.
