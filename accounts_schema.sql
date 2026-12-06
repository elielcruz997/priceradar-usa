-- Apply only in the dedicated PriceRadar Supabase project.
BEGIN;
CREATE OR REPLACE FUNCTION public.priceradar_valid_gtin(code text)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $
  SELECT CASE WHEN code ~ '^[0-9]{14}CREATE TABLE IF NOT EXISTS public.priceradar_watchlist (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 100),
  gtin text NOT NULL CHECK (public.priceradar_valid_gtin(gtin)),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 120),
  condition text NOT NULL CHECK (condition IN ('new','used','refurbished')),
  target_cents integer NOT NULL CHECK (target_cents BETWEEN 1 AND 100000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, slot),
  UNIQUE (user_id, gtin, condition)
);
ALTER TABLE public.priceradar_watchlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.priceradar_watchlist FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.priceradar_watchlist TO authenticated;
DROP POLICY IF EXISTS own_read ON public.priceradar_watchlist;
CREATE POLICY own_read ON public.priceradar_watchlist FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS own_insert ON public.priceradar_watchlist;
CREATE POLICY own_insert ON public.priceradar_watchlist FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS own_delete ON public.priceradar_watchlist;
CREATE POLICY own_delete ON public.priceradar_watchlist FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);
COMMIT;
 AND code <> '00000000000000'
  THEN (SELECT sum(substring(code FROM i FOR 1)::int * CASE WHEN i % 2 = 1 THEN 3 ELSE 1 END) % 10 = 0 FROM generate_series(1,14) AS i)
  ELSE false END;
$;
REVOKE ALL ON FUNCTION public.priceradar_valid_gtin(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.priceradar_valid_gtin(text) TO authenticated;
CREATE TABLE IF NOT EXISTS public.priceradar_watchlist (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 100),
  gtin text NOT NULL CHECK (gtin ~ '^[0-9]{14}$' AND gtin <> '00000000000000'),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 120),
  condition text NOT NULL CHECK (condition IN ('new','used','refurbished')),
  target_cents integer NOT NULL CHECK (target_cents BETWEEN 1 AND 100000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, slot),
  UNIQUE (user_id, gtin, condition)
);
ALTER TABLE public.priceradar_watchlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.priceradar_watchlist FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.priceradar_watchlist TO authenticated;
DROP POLICY IF EXISTS own_read ON public.priceradar_watchlist;
CREATE POLICY own_read ON public.priceradar_watchlist FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS own_insert ON public.priceradar_watchlist;
CREATE POLICY own_insert ON public.priceradar_watchlist FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS own_delete ON public.priceradar_watchlist;
CREATE POLICY own_delete ON public.priceradar_watchlist FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);
COMMIT;
