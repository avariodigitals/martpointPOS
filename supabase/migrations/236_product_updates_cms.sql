CREATE TABLE IF NOT EXISTS public.product_updates (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'feature'
    CHECK (category IN ('feature', 'improvement', 'fix', 'roadmap')),
  published_at DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('published', 'draft')),
  image_url TEXT NOT NULL DEFAULT '',
  image_alt TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_updates_public_order_idx
  ON public.product_updates (published_at DESC, sort_order ASC)
  WHERE status = 'published';

ALTER TABLE public.product_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_updates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_updates TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_updates TO service_role;
DROP POLICY IF EXISTS product_updates_public_read ON public.product_updates;
CREATE POLICY product_updates_public_read ON public.product_updates
  FOR SELECT TO anon, authenticated USING (status = 'published');
DROP POLICY IF EXISTS product_updates_service_all ON public.product_updates;
CREATE POLICY product_updates_service_all ON public.product_updates
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.product_updates_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.product_updates_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_updates_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.product_updates_settings TO service_role;
DROP POLICY IF EXISTS product_updates_settings_service_all ON public.product_updates_settings;
CREATE POLICY product_updates_settings_service_all ON public.product_updates_settings
  FOR ALL TO service_role USING (true) WITH CHECK (true);
NOTIFY pgrst, 'reload schema';
