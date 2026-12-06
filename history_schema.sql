-- PostgreSQL 15+; run only on a private database owned by the operator.
-- Never import Best Buy or eBay API data without separate written archiving rights.
BEGIN;
CREATE SCHEMA IF NOT EXISTS price_history;
REVOKE ALL ON SCHEMA price_history FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS price_history.sources (
    source_id text PRIMARY KEY CHECK (length(source_id) BETWEEN 1 AND 80),
    retailer text NOT NULL CHECK (length(retailer) BETWEEN 1 AND 120),
    license_reference text NOT NULL CHECK (length(trim(license_reference)) > 0),
    archive_allowed boolean NOT NULL DEFAULT false,
    display_allowed boolean NOT NULL DEFAULT false,
    valid_until timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS price_history.products (
    gtin text PRIMARY KEY CHECK (gtin ~ '^[0-9]{14}$'),
    title text NOT NULL,
    variant text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS price_history.observations (
    source_id text NOT NULL REFERENCES price_history.sources(source_id),
    offer_id text NOT NULL,
    gtin text NOT NULL REFERENCES price_history.products(gtin),
    condition text NOT NULL CHECK (condition IN ('new','used','refurbished')),
    fulfillment text NOT NULL CHECK (fulfillment IN ('online','pickup')),
    location_key text NOT NULL CHECK (location_key = 'US' OR location_key ~ '^[0-9]{5}$'),
    observed_at timestamptz NOT NULL,
    currency text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
    item_cents integer NOT NULL CHECK (item_cents >= 0),
    shipping_cents integer CHECK (shipping_cents >= 0),
    PRIMARY KEY (source_id, offer_id, condition, fulfillment, location_key, observed_at)
);
CREATE INDEX IF NOT EXISTS observations_product_time
ON price_history.observations(gtin, condition, fulfillment, location_key, observed_at DESC);
CREATE OR REPLACE FUNCTION price_history.enforce_archive_permission()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM price_history.sources
        WHERE source_id = NEW.source_id AND archive_allowed
        AND valid_until > now() AND NEW.observed_at <= now()
    ) THEN
        RAISE EXCEPTION 'Source does not have active archive permission or observation is in future';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS check_archive_permission ON price_history.observations;
CREATE TRIGGER check_archive_permission BEFORE INSERT OR UPDATE ON price_history.observations
FOR EACH ROW EXECUTE FUNCTION price_history.enforce_archive_permission();
CREATE OR REPLACE VIEW price_history.displayable_observations WITH (security_invoker = true) AS
SELECT o.*, s.retailer FROM price_history.observations o
JOIN price_history.sources s USING (source_id)
WHERE s.archive_allowed AND s.display_allowed AND s.valid_until > now();
REVOKE ALL ON ALL TABLES IN SCHEMA price_history FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA price_history FROM PUBLIC, anon, authenticated;
ALTER TABLE price_history.sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_history.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_history.observations ENABLE ROW LEVEL SECURITY;
COMMIT;
