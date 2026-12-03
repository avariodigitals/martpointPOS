-- Agreement terms and signature evidence stay immutable, but an unsigned
-- active agreement must be able to refresh its private signing credential
-- when an administrator resends the signing email.
CREATE OR REPLACE FUNCTION prevent_partner_agreement_signing_content_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (
    NEW.token_hash IS DISTINCT FROM OLD.token_hash
    OR NEW.token_expires_at IS DISTINCT FROM OLD.token_expires_at
  ) AND NOT (
    OLD.status = 'AWAITING_PARTNER'
    AND NEW.status = 'AWAITING_PARTNER'
    AND OLD.partner_signed_at IS NULL
    AND NEW.partner_signed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Signing credentials may only be refreshed for an unsigned active agreement.';
  END IF;

  IF NEW.application_id IS DISTINCT FROM OLD.application_id
    OR NEW.source_document_id IS DISTINCT FROM OLD.source_document_id
    OR NEW.agreement_revision_id IS DISTINCT FROM OLD.agreement_revision_id
    OR NEW.agreement_id IS DISTINCT FROM OLD.agreement_id
    OR NEW.agreement_payload IS DISTINCT FROM OLD.agreement_payload
    OR NEW.terms_sha256 IS DISTINCT FROM OLD.terms_sha256
    OR NEW.martpoint_signatory_name IS DISTINCT FROM OLD.martpoint_signatory_name
    OR NEW.martpoint_signatory_title IS DISTINCT FROM OLD.martpoint_signatory_title
    OR NEW.martpoint_signatory_email IS DISTINCT FROM OLD.martpoint_signatory_email
    OR NEW.martpoint_signed_at IS DISTINCT FROM OLD.martpoint_signed_at
    OR NEW.martpoint_signature_event_id IS DISTINCT FROM OLD.martpoint_signature_event_id
    OR NEW.martpoint_signed_by_user_id IS DISTINCT FROM OLD.martpoint_signed_by_user_id
    OR (OLD.partner_signed_at IS NOT NULL AND NEW.partner_signer_name IS DISTINCT FROM OLD.partner_signer_name)
    OR (OLD.partner_signed_at IS NOT NULL AND NEW.partner_signer_title IS DISTINCT FROM OLD.partner_signer_title)
    OR (OLD.partner_signed_at IS NOT NULL AND NEW.partner_signer_email IS DISTINCT FROM OLD.partner_signer_email)
    OR (OLD.partner_signed_at IS NOT NULL AND NEW.partner_signature_event_id IS DISTINCT FROM OLD.partner_signature_event_id)
    OR (OLD.partner_signed_at IS NOT NULL AND NEW.partner_signed_at IS DISTINCT FROM OLD.partner_signed_at)
    OR (OLD.final_document_path IS NOT NULL AND NEW.final_document_path IS DISTINCT FROM OLD.final_document_path)
    OR (OLD.final_document_sha256 IS NOT NULL AND NEW.final_document_sha256 IS DISTINCT FROM OLD.final_document_sha256)
  THEN
    RAISE EXCEPTION 'Issued agreement terms and signature evidence are immutable.';
  END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
