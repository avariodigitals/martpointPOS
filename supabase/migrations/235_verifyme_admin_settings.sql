-- VerifyMe credentials are managed in Admin Settings and stored encrypted.
CREATE TABLE IF NOT EXISTS public.verifyme_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled BOOLEAN NOT NULL DEFAULT false,
  active_mode TEXT NOT NULL DEFAULT 'test' CHECK (active_mode IN ('test','live')),
  live_key_encrypted TEXT,
  test_key_encrypted TEXT,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.verifyme_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.verifyme_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.verifyme_settings TO service_role;
DROP POLICY IF EXISTS sr_verifyme_settings_all ON public.verifyme_settings;
CREATE POLICY sr_verifyme_settings_all ON public.verifyme_settings FOR ALL TO service_role USING (true) WITH CHECK (true);
NOTIFY pgrst, 'reload schema';
