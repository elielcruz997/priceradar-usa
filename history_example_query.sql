-- Example only: change GTIN and location before running; use parameters in production.
-- Individual seller offers remain distinct; no invented historical points.
SELECT retailer, source_id, offer_id, observed_at, item_cents, shipping_cents,
       CASE WHEN shipping_cents IS NOT NULL THEN item_cents + shipping_cents END AS known_total_cents
FROM price_history.displayable_observations
WHERE gtin = '00000000000000'
  AND condition = 'new' AND fulfillment = 'online' AND location_key = 'US'
  AND observed_at >= now() - interval '90 days'
ORDER BY retailer, source_id, offer_id, observed_at;
