-- A completed signature clears Agreement Pending and starts the existing
-- training/onboarding stage. Activation, grades and access remain separate.
BEGIN;

CREATE OR REPLACE FUNCTION public.sync_partner_application_agreement_status(p_application_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_status TEXT;
  v_signing public.partner_agreement_signing%ROWTYPE;
BEGIN
  SELECT status INTO v_status FROM public.partner_applications
    WHERE id = p_application_id FOR UPDATE;
  IF v_status IS DISTINCT FROM 'AGREEMENT_PENDING' THEN RETURN false; END IF;

  -- An old executed revision must not clear a newer unsigned agreement.
  SELECT * INTO v_signing FROM public.partner_agreement_signing
    WHERE application_id = p_application_id
    ORDER BY created_at DESC, id DESC LIMIT 1;
  IF NOT FOUND OR v_signing.status <> 'EXECUTED'
    OR v_signing.partner_signed_at IS NULL
    OR v_signing.final_document_path IS NULL THEN RETURN false; END IF;

  UPDATE public.partner_applications SET status = 'TRAINING', updated_at = now()
    WHERE id = p_application_id AND status = 'AGREEMENT_PENDING';
  INSERT INTO public.partner_status_history
    (application_id, partner_id, previous_status, new_status, reason,
      changed_by, changed_by_name, event_type)
    VALUES (p_application_id, v_signing.partner_id, 'AGREEMENT_PENDING', 'TRAINING',
      'Agreement ' || v_signing.agreement_id || ' signed by both parties. Training/onboarding pending; management activation remains required.',
      NULL, 'System — agreement signing', 'STATUS_CHANGE');
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_partner_application_agreement_status(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_partner_application_agreement_status(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.partner_agreement_sync_application_after_execution()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'EXECUTED' THEN
    PERFORM public.sync_partner_application_agreement_status(NEW.application_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS partner_agreement_sync_application_status ON public.partner_agreement_signing;
CREATE TRIGGER partner_agreement_sync_application_status
  AFTER INSERT OR UPDATE OF status ON public.partner_agreement_signing
  FOR EACH ROW EXECUTE FUNCTION public.partner_agreement_sync_application_after_execution();

-- Repair previously signed applications, idempotently, with history recorded.
SELECT public.sync_partner_application_agreement_status(id)
  FROM public.partner_applications WHERE status = 'AGREEMENT_PENDING';

NOTIFY pgrst, 'reload schema';
COMMIT;
