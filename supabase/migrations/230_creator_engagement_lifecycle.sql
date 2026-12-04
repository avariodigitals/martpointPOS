-- Creator Engagement Programme lifecycle. This is isolated from Creator
-- Challenges, Partner appointments and the existing finance ledger.

ALTER TABLE creators
  ADD COLUMN IF NOT EXISTS professional_display_name TEXT,
  ADD COLUMN IF NOT EXISTS legal_contracting_name TEXT,
  ADD COLUMN IF NOT EXISTS creator_classification TEXT NOT NULL DEFAULT 'INDIVIDUAL'
    CHECK (creator_classification IN ('INDIVIDUAL','AGENCY')),
  ADD COLUMN IF NOT EXISTS country_code CHAR(2),
  ADD COLUMN IF NOT EXISTS region TEXT,
  ADD COLUMN IF NOT EXISTS languages TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS specialisations TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS industry_expertise TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS audience_demographics JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS portfolio JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS rate_card_path TEXT,
  ADD COLUMN IF NOT EXISTS previous_brand_collaborations JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS social_verification_status TEXT NOT NULL DEFAULT 'NOT_REVIEWED'
    CHECK (social_verification_status IN ('NOT_REVIEWED','PENDING','VERIFIED','REJECTED')),
  ADD COLUMN IF NOT EXISTS compliance_status TEXT NOT NULL DEFAULT 'CLEAR'
    CHECK (compliance_status IN ('CLEAR','REVIEW_REQUIRED','SUSPENDED')),
  ADD COLUMN IF NOT EXISTS identity_verification_status TEXT NOT NULL DEFAULT 'NOT_REVIEWED'
    CHECK (identity_verification_status IN ('NOT_REVIEWED','PENDING','VERIFIED','REJECTED')),
  ADD COLUMN IF NOT EXISTS engagement_eligibility_status TEXT NOT NULL DEFAULT 'NOT_REVIEWED'
    CHECK (engagement_eligibility_status IN ('NOT_REVIEWED','ELIGIBLE','INELIGIBLE','SUSPENDED')),
  ADD COLUMN IF NOT EXISTS engagement_eligibility_reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS engagement_eligibility_reviewed_at TIMESTAMPTZ;

INSERT INTO creator_engagement_templates (programme_id, template_key, name, version, status, content, required_variables)
SELECT p.id, 'CEP_STANDARD', 'Creator Engagement Agreement', 1, 'DRAFT',
  '{"clauses":[{"key":"independent_relationship","title":"Independent commercial relationship","body":"The Creator is an independent commercial contractor and is not an employee, agent, worker or partner of MartPoint. The Creator controls the manner of performance subject to the agreed deliverables, deadlines, brand requirements and applicable law. No employment benefits, payroll relationship or authority to bind MartPoint is created."},{"key":"confidentiality","title":"Confidentiality","body":"Each party shall protect the other party’s non-public commercial, technical and personal information, use it only to perform this Agreement and disclose it only to authorised persons who need it. These obligations continue for three years after expiry, and trade secrets remain protected while confidential."},{"key":"intellectual_property","title":"Intellectual property","body":"The Creator retains ownership of pre-existing materials and the original content unless a schedule expressly states otherwise. The Creator grants MartPoint only the licence, territory, platforms, term and permitted uses recorded in Schedule D. Any assignment or expanded paid-media use must be explicit and separately priced where agreed."},{"key":"advertising_compliance","title":"Advertising and claims compliance","body":"The Creator shall clearly disclose the commercial relationship, comply with applicable advertising, consumer-protection and platform requirements, use only approved product claims and tracking links, and avoid guarantees, misleading claims, fabricated results and unlawful content."},{"key":"data_protection","title":"Data protection","body":"Each party shall comply with applicable data protection law. The Creator shall not collect, publish or disclose personal data or confidential merchant information except under documented instructions and lawful authority. A data-processing schedule must be completed before any authorised personal-data processing begins."},{"key":"termination_dispute","title":"Termination and disputes","body":"Termination rights, notice, cure periods, completed-work settlement and cancellation fees are those stated in the signed proposal and schedules. The parties shall first attempt good-faith resolution through designated representatives. This Agreement is governed by the laws of the Federal Republic of Nigeria, and disputes are subject to the competent courts in Nigeria."}],"schedules":{"A":"Scope and deliverables","B":"Performance indicators","C":"Compensation and payment terms","D":"Content usage rights","E":"Campaign calendar and reporting","F":"Brand and creator compliance requirements"}}'::jsonb,
  ARRAY['martpoint_legal_entity','creator_legal_name','creator_email','engagement_title','start_date','end_date','proposal_revision','schedule_a','schedule_b','schedule_c','schedule_d','schedule_e','schedule_f']::text[]
FROM creator_engagement_programmes p WHERE p.programme_key = 'MARTPOINT_CEP'
ON CONFLICT (programme_id, template_key, version) DO NOTHING;
UPDATE creator_engagement_programmes SET default_agreement_template_key = 'CEP_STANDARD'
WHERE programme_key = 'MARTPOINT_CEP' AND default_agreement_template_key IS NULL;

CREATE TABLE IF NOT EXISTS creator_engagement_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id UUID NOT NULL REFERENCES creator_engagement_programmes(id) ON DELETE RESTRICT,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  engagement_type_id UUID REFERENCES creator_engagement_types(id) ON DELETE SET NULL,
  tier_id UUID REFERENCES creator_engagement_tiers(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_INTERNAL_APPROVAL','ISSUED','UNDER_NEGOTIATION','ACCEPTED','DECLINED','EXPIRED','WITHDRAWN')),
  current_revision INTEGER NOT NULL DEFAULT 1 CHECK (current_revision > 0),
  expires_at TIMESTAMPTZ,
  issued_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  declined_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, creator_id)
);
CREATE INDEX IF NOT EXISTS cep_invitations_creator_status_idx ON creator_engagement_invitations (creator_id, status, expires_at);

CREATE TABLE IF NOT EXISTS creator_engagement_proposal_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id UUID NOT NULL REFERENCES creator_engagement_invitations(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL CHECK (revision > 0),
  source TEXT NOT NULL CHECK (source IN ('MARTPOINT','CREATOR')),
  status TEXT NOT NULL DEFAULT 'CURRENT' CHECK (status IN ('CURRENT','SUPERSEDED','ACCEPTED','DECLINED')),
  proposal JSONB NOT NULL,
  terms_sha256 TEXT NOT NULL CHECK (terms_sha256 ~ '^[a-f0-9]{64}$'),
  created_by_creator_id UUID REFERENCES creators(id) ON DELETE RESTRICT,
  created_by_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (invitation_id, revision),
  CHECK ((source = 'CREATOR') = (created_by_creator_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS cep_proposal_one_current_idx ON creator_engagement_proposal_revisions(invitation_id) WHERE status = 'CURRENT';

CREATE TABLE IF NOT EXISTS creator_engagements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id UUID NOT NULL REFERENCES creator_engagement_programmes(id) ON DELETE RESTRICT,
  invitation_id UUID NOT NULL UNIQUE REFERENCES creator_engagement_invitations(id) ON DELETE RESTRICT,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','ACTIVE','SUSPENDED','TERMINATION_PENDING','TERMINATED','COMPLETED')),
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  activated_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS cep_engagements_creator_status_idx ON creator_engagements (creator_id, status, ends_on);
ALTER TABLE creator_engagement_invitations ADD COLUMN IF NOT EXISTS renewal_of_engagement_id UUID REFERENCES creator_engagements(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS cep_renewal_one_new_invitation_idx ON creator_engagement_invitations(renewal_of_engagement_id) WHERE renewal_of_engagement_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS creator_engagement_reference_counters (
  year INTEGER PRIMARY KEY CHECK (year BETWEEN 2000 AND 9999),
  next_number BIGINT NOT NULL DEFAULT 1 CHECK (next_number > 0)
);
CREATE OR REPLACE FUNCTION next_creator_engagement_reference(p_year INTEGER DEFAULT EXTRACT(YEAR FROM now())::INTEGER)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE allocated BIGINT;
BEGIN
  INSERT INTO creator_engagement_reference_counters(year, next_number) VALUES (p_year, 2)
  ON CONFLICT (year) DO UPDATE SET next_number = creator_engagement_reference_counters.next_number + 1
  RETURNING next_number - 1 INTO allocated;
  RETURN 'MCE-' || p_year::TEXT || '-' || LPAD(allocated::TEXT, GREATEST(6, length(allocated::TEXT)), '0');
END;
$$;
REVOKE ALL ON FUNCTION next_creator_engagement_reference(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION next_creator_engagement_reference(INTEGER) TO service_role;

CREATE TABLE IF NOT EXISTS creator_engagement_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  agreement_reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_APPROVAL','ISSUED','PENDING_EXECUTION','EXECUTED','SUPERSEDED','CANCELLED')),
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version > 0),
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  approved_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  approved_at TIMESTAMPTZ,
  issued_at TIMESTAMPTZ,
  executed_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  martpoint_signatory_name TEXT,
  martpoint_signatory_title TEXT,
  martpoint_signatory_email TEXT,
  martpoint_signed_at TIMESTAMPTZ,
  martpoint_signature_event_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on),
  CHECK (status NOT IN ('ISSUED','PENDING_EXECUTION','EXECUTED') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS cep_agreements_status_idx ON creator_engagement_agreements (status, ends_on);

CREATE TABLE IF NOT EXISTS creator_engagement_agreement_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agreement_id UUID NOT NULL REFERENCES creator_engagement_agreements(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK (version > 0),
  template_id UUID REFERENCES creator_engagement_templates(id) ON DELETE RESTRICT,
  template_version INTEGER NOT NULL CHECK (template_version > 0),
  payload JSONB NOT NULL,
  document_path TEXT,
  preview_sha256 TEXT CHECK (preview_sha256 IS NULL OR preview_sha256 ~ '^[a-f0-9]{64}$'),
  executed_document_path TEXT,
  executed_document_sha256 TEXT CHECK (executed_document_sha256 IS NULL OR executed_document_sha256 ~ '^[a-f0-9]{64}$'),
  terms_sha256 TEXT NOT NULL CHECK (terms_sha256 ~ '^[a-f0-9]{64}$'),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agreement_id, version)
);

CREATE TABLE IF NOT EXISTS creator_engagement_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agreement_version_id UUID NOT NULL REFERENCES creator_engagement_agreement_versions(id) ON DELETE RESTRICT,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE RESTRICT,
  creator_name TEXT NOT NULL,
  creator_email TEXT NOT NULL,
  acknowledgement JSONB NOT NULL,
  document_sha256 TEXT NOT NULL CHECK (document_sha256 ~ '^[a-f0-9]{64}$'),
  ip_address INET,
  user_agent TEXT,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agreement_version_id)
);

CREATE TABLE IF NOT EXISTS creator_engagement_deliverables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  brief TEXT NOT NULL DEFAULT '',
  deliverable_type TEXT NOT NULL,
  contract_deliverable_index INTEGER CHECK (contract_deliverable_index IS NULL OR contract_deliverable_index > 0),
  required_format JSONB NOT NULL DEFAULT '{}'::jsonb,
  platforms TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  original_asset_quantity INTEGER NOT NULL DEFAULT 1 CHECK (original_asset_quantity > 0),
  publication_quantity INTEGER NOT NULL DEFAULT 1 CHECK (publication_quantity > 0),
  duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds > 0),
  submission_due_at TIMESTAMPTZ,
  publication_due_at TIMESTAMPTZ,
  acceptance_criteria JSONB NOT NULL DEFAULT '[]'::jsonb,
  revision_limit INTEGER NOT NULL DEFAULT 1 CHECK (revision_limit >= 0),
  cta TEXT,
  tracking_link TEXT,
  rights JSONB NOT NULL DEFAULT '{}'::jsonb,
  reviewer_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  fee_minor BIGINT CHECK (fee_minor IS NULL OR fee_minor >= 0),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ASSIGNED','SUBMITTED','UNDER_REVIEW','REVISION_REQUIRED','APPROVED','SCHEDULED','PUBLISHED','DELIVERED','VERIFIED','COMPLETED','REJECTED','DISPUTED','WAIVED','CANCELLED')),
  status_reason TEXT,
  status_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cep_deliverables_engagement_status_idx ON creator_engagement_deliverables (engagement_id, status, submission_due_at);
CREATE UNIQUE INDEX IF NOT EXISTS cep_deliverables_contract_index_unique
  ON creator_engagement_deliverables (engagement_id, contract_deliverable_index)
  WHERE contract_deliverable_index IS NOT NULL;

CREATE TABLE IF NOT EXISTS creator_engagement_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deliverable_id UUID NOT NULL REFERENCES creator_engagement_deliverables(id) ON DELETE RESTRICT,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL CHECK (revision > 0),
  asset_paths TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  original_asset_urls TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  publication_urls TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  creator_notes TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (deliverable_id, revision)
);

CREATE TABLE IF NOT EXISTS creator_engagement_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES creator_engagement_submissions(id) ON DELETE RESTRICT,
  reviewer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('APPROVED','REVISION_REQUIRED','REJECTED','DISPUTED')),
  rubric JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS creator_engagement_kpis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id UUID NOT NULL REFERENCES creator_engagement_programmes(id) ON DELETE RESTRICT,
  engagement_type_id UUID REFERENCES creator_engagement_types(id) ON DELETE SET NULL,
  metric_key TEXT NOT NULL,
  metric_name TEXT NOT NULL,
  definition JSONB NOT NULL DEFAULT '{}'::jsonb,
  payment_affecting BOOLEAN NOT NULL DEFAULT false,
  renewal_affecting BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (programme_id, metric_key, engagement_type_id)
);

CREATE TABLE IF NOT EXISTS creator_engagement_metric_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  kpi_id UUID NOT NULL REFERENCES creator_engagement_kpis(id) ON DELETE RESTRICT,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  target_value NUMERIC,
  actual_value NUMERIC,
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  verification_status TEXT NOT NULL DEFAULT 'SELF_REPORTED' CHECK (verification_status IN ('SELF_REPORTED','VERIFIED','DISPUTED','NOT_REPORTED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start),
  UNIQUE (engagement_id, kpi_id, period_start, period_end)
);

CREATE TABLE IF NOT EXISTS creator_engagement_scorecards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK (version > 0),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  template JSONB NOT NULL,
  results JSONB NOT NULL DEFAULT '{}'::jsonb,
  score NUMERIC CHECK (score IS NULL OR score BETWEEN 0 AND 100),
  classification TEXT CHECK (classification IS NULL OR classification IN ('EXCEPTIONAL','STRONG','SATISFACTORY','BELOW_EXPECTATIONS','UNSATISFACTORY')),
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  agreed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (engagement_id, version, period_start, period_end),
  CHECK ((score IS NULL) = (classification IS NULL))
);

CREATE TABLE IF NOT EXISTS creator_engagement_scorecard_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id UUID NOT NULL REFERENCES creator_engagement_programmes(id) ON DELETE RESTRICT,
  engagement_type_id UUID REFERENCES creator_engagement_types(id) ON DELETE SET NULL,
  template_key TEXT NOT NULL,
  name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'array'),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','RETIRED')),
  created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (programme_id,template_key,version),
  CHECK ((status = 'APPROVED') = (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);

CREATE OR REPLACE FUNCTION prevent_creator_engagement_scorecard_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Creator Engagement scorecard history cannot be deleted.';
  END IF;
  IF OLD.agreed_at IS NULL AND NEW.agreed_at IS NOT NULL
    AND NEW.id IS NOT DISTINCT FROM OLD.id
    AND NEW.engagement_id IS NOT DISTINCT FROM OLD.engagement_id
    AND NEW.version IS NOT DISTINCT FROM OLD.version
    AND NEW.period_start IS NOT DISTINCT FROM OLD.period_start
    AND NEW.period_end IS NOT DISTINCT FROM OLD.period_end
    AND NEW.template IS NOT DISTINCT FROM OLD.template
    AND NEW.results IS NOT DISTINCT FROM OLD.results
    AND NEW.score IS NOT DISTINCT FROM OLD.score
    AND NEW.classification IS NOT DISTINCT FROM OLD.classification
    AND NEW.reviewed_by IS NOT DISTINCT FROM OLD.reviewed_by
    AND NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at
    AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Creator Engagement scorecards are immutable; creators may only acknowledge the recorded result.';
END;
$$;
DROP TRIGGER IF EXISTS cep_scorecard_immutable ON creator_engagement_scorecards;
CREATE TRIGGER cep_scorecard_immutable BEFORE UPDATE OR DELETE ON creator_engagement_scorecards
  FOR EACH ROW EXECUTE FUNCTION prevent_creator_engagement_scorecard_mutation();

INSERT INTO creator_engagement_scorecard_templates(programme_id,template_key,name,version,metrics,status)
SELECT p.id,t.template_key,t.name,1,t.metrics::jsonb,'DRAFT'
FROM creator_engagement_programmes p
CROSS JOIN (VALUES
  ('HYBRID','Hybrid Creator Scorecard','[{"key":"content_delivery","label":"Content delivery","weight":25,"requires_reach":false},{"key":"content_quality","label":"Content quality","weight":20,"requires_reach":false},{"key":"audience_reach","label":"Audience reach","weight":15,"requires_reach":true},{"key":"audience_engagement","label":"Audience engagement","weight":10,"requires_reach":true},{"key":"lead_conversion","label":"Lead generation and conversions","weight":20,"requires_reach":false},{"key":"timeliness_reporting","label":"Timeliness and reporting","weight":10,"requires_reach":false}]'),
  ('UGC_ONLY','UGC Production Scorecard','[{"key":"content_delivery","label":"Content delivery","weight":35,"requires_reach":false},{"key":"content_quality","label":"Content quality","weight":30,"requires_reach":false},{"key":"brand_compliance","label":"Brand compliance","weight":20,"requires_reach":false},{"key":"timeliness_reporting","label":"Timeliness and reporting","weight":15,"requires_reach":false}]')
) AS t(template_key,name,metrics)
WHERE p.programme_key = 'MARTPOINT_CEP'
ON CONFLICT (programme_id,template_key,version) DO NOTHING;

CREATE TABLE IF NOT EXISTS creator_engagement_campaign_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE RESTRICT,
  campaign_key TEXT NOT NULL UNIQUE,
  destination_url TEXT NOT NULL,
  utm_campaign TEXT NOT NULL,
  attribution_window_days INTEGER NOT NULL DEFAULT 30 CHECK (attribution_window_days BETWEEN 1 AND 365),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','EXPIRED')),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS creator_engagement_payment_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  milestone_key TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  eligibility_rule JSONB NOT NULL,
  due_on DATE,
  status TEXT NOT NULL DEFAULT 'CONTRACTED' CHECK (status IN ('CONTRACTED','EARNED','APPROVED','PARTIALLY_PAID','PAID','RECONCILED','DISPUTED','CANCELLED')),
  paid_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount_minor >= 0),
  earned_at TIMESTAMPTZ,
  approved_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  approved_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (engagement_id, milestone_key)
);

CREATE TABLE IF NOT EXISTS creator_engagement_payment_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_schedule_id UUID NOT NULL REFERENCES creator_engagement_payment_schedules(id) ON DELETE RESTRICT,
  payment_request_id UUID UNIQUE,
  payment_account_id UUID REFERENCES payment_accounts(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL UNIQUE,
  payment_reference TEXT NOT NULL UNIQUE,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  evidence_path TEXT NOT NULL,
  journal_entry_id UUID REFERENCES journal_entries(id) ON DELETE RESTRICT,
  reconciliation_claimed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reconciliation_claimed_at TIMESTAMPTZ,
  reconciled_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reconciled_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS creator_engagement_payment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_schedule_id UUID NOT NULL REFERENCES creator_engagement_payment_schedules(id) ON DELETE RESTRICT,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL UNIQUE,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  invoice_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN')),
  reason TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  CHECK ((status = 'PENDING') = (reviewed_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS cep_one_pending_payment_request_idx
  ON creator_engagement_payment_requests(payment_schedule_id, creator_id) WHERE status = 'PENDING';
ALTER TABLE creator_engagement_payment_evidence DROP CONSTRAINT IF EXISTS cep_payment_evidence_request_fk;
ALTER TABLE creator_engagement_payment_evidence ADD CONSTRAINT cep_payment_evidence_request_fk
  FOREIGN KEY (payment_request_id) REFERENCES creator_engagement_payment_requests(id) ON DELETE RESTRICT;

CREATE TABLE IF NOT EXISTS creator_engagement_payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_schedule_id UUID NOT NULL REFERENCES creator_engagement_payment_schedules(id) ON DELETE RESTRICT,
  deliverable_id UUID NOT NULL UNIQUE REFERENCES creator_engagement_deliverables(id) ON DELETE RESTRICT,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  eligibility_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (payment_schedule_id, deliverable_id)
);

CREATE TABLE IF NOT EXISTS creator_engagement_private_profiles (
  creator_id UUID PRIMARY KEY REFERENCES creators(id) ON DELETE RESTRICT,
  tax_country_code CHAR(2),
  tax_details_ciphertext TEXT,
  payment_details_ciphertext TEXT,
  payment_details_updated_at TIMESTAMPTZ,
  tax_details_updated_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS creator_engagement_attributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE RESTRICT,
  attribution_key TEXT NOT NULL UNIQUE,
  source_record_type TEXT NOT NULL CHECK (source_record_type IN ('LEAD','DEMO','CUSTOMER','PAYMENT','LICENCE')),
  source_record_id UUID NOT NULL,
  attribution_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (attribution_status IN ('PENDING','VERIFIED','DISPUTED','REJECTED')),
  gross_revenue_minor BIGINT NOT NULL DEFAULT 0 CHECK (gross_revenue_minor >= 0),
  net_eligible_revenue_minor BIGINT NOT NULL DEFAULT 0 CHECK (net_eligible_revenue_minor >= 0),
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_record_type, source_record_id)
);

CREATE TABLE IF NOT EXISTS creator_content_usage_rights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  deliverable_id UUID REFERENCES creator_engagement_deliverables(id) ON DELETE RESTRICT,
  rights_owner TEXT NOT NULL,
  licence_type TEXT NOT NULL,
  platforms TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  organic_allowed BOOLEAN NOT NULL DEFAULT false,
  paid_ads_allowed BOOLEAN NOT NULL DEFAULT false,
  starts_on DATE NOT NULL,
  expires_on DATE,
  territory TEXT NOT NULL DEFAULT 'Worldwide',
  editing_allowed BOOLEAN NOT NULL DEFAULT false,
  raw_footage_allowed BOOLEAN NOT NULL DEFAULT false,
  creator_ads_authorised BOOLEAN NOT NULL DEFAULT false,
  exclusivity JSONB NOT NULL DEFAULT '{}'::jsonb,
  fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  supporting_agreement_version_id UUID REFERENCES creator_engagement_agreement_versions(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','EXPIRING','EXPIRED','REVOKED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (expires_on IS NULL OR expires_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS creator_content_rights_expiry_idx ON creator_content_usage_rights (expires_on, status);
CREATE TABLE IF NOT EXISTS creator_content_rights_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rights_id UUID NOT NULL REFERENCES creator_content_usage_rights(id) ON DELETE RESTRICT,
  days_before_expiry INTEGER NOT NULL CHECK (days_before_expiry IN (30,14,7,0)),
  notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (rights_id, days_before_expiry)
);

CREATE TABLE IF NOT EXISTS creator_engagement_renewals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'REVIEW' CHECK (status IN ('REVIEW','RECOMMENDED','APPROVED','DECLINED','NEW_ENGAGEMENT_CREATED')),
  report JSONB NOT NULL DEFAULT '{}'::jsonb,
  recommendation TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  recommended_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  recommended_at TIMESTAMPTZ,
  approved_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  approved_at TIMESTAMPTZ,
  renewed_engagement_id UUID REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS creator_engagement_terminations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id UUID NOT NULL REFERENCES creator_engagements(id) ON DELETE RESTRICT,
  grounds TEXT NOT NULL CHECK (grounds IN ('CONVENIENCE','MATERIAL_BREACH','OTHER')),
  reason TEXT NOT NULL,
  notice_date DATE NOT NULL,
  effective_date DATE NOT NULL,
  cure_until DATE,
  completed_work_settlement_minor BIGINT CHECK (completed_work_settlement_minor IS NULL OR completed_work_settlement_minor >= 0),
  cancellation_fee_minor BIGINT CHECK (cancellation_fee_minor IS NULL OR cancellation_fee_minor >= 0),
  status TEXT NOT NULL DEFAULT 'NOTICE' CHECK (status IN ('NOTICE','CURE_PERIOD','DISPUTED','APPROVED','COMPLETED')),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_date >= notice_date)
);
CREATE UNIQUE INDEX IF NOT EXISTS cep_one_open_renewal_idx ON creator_engagement_renewals(engagement_id)
  WHERE status IN ('REVIEW','RECOMMENDED','APPROVED');

CREATE TABLE IF NOT EXISTS creator_engagement_state_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('INVITATION','ENGAGEMENT','DELIVERABLE','PAYMENT','RENEWAL','TERMINATION','RIGHTS')),
  entity_id UUID NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('ADMIN','CREATOR','SYSTEM')),
  actor_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cep_state_history_entity_idx ON creator_engagement_state_history (entity_type, entity_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cep_payout_journal_source_unique_idx ON journal_entries((metadata->>'creator_engagement_evidence_id'))
  WHERE source_type = 'PAYOUT' AND metadata ? 'creator_engagement_evidence_id';

CREATE OR REPLACE FUNCTION complete_creator_engagement_payment_reconciliation(p_evidence_id UUID, p_journal_entry_id UUID, p_actor_id UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ev creator_engagement_payment_evidence%ROWTYPE;
DECLARE schedule creator_engagement_payment_schedules%ROWTYPE;
DECLARE new_paid BIGINT;
DECLARE next_status TEXT;
BEGIN
  SELECT * INTO ev FROM creator_engagement_payment_evidence WHERE id=p_evidence_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment evidence not found.'; END IF;
  IF ev.journal_entry_id IS NOT NULL THEN RETURN 'ALREADY_RECONCILED'; END IF;
  IF ev.reconciliation_claimed_by IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'Reconciliation claim is not held by this actor.'; END IF;
  SELECT * INTO schedule FROM creator_engagement_payment_schedules WHERE id=ev.payment_schedule_id FOR UPDATE;
  IF NOT FOUND OR ev.amount_minor > schedule.amount_minor - schedule.paid_amount_minor THEN RAISE EXCEPTION 'Payment exceeds the remaining contracted amount.'; END IF;
  new_paid := schedule.paid_amount_minor + ev.amount_minor;
  next_status := CASE WHEN new_paid >= schedule.amount_minor THEN 'RECONCILED' ELSE 'PARTIALLY_PAID' END;
  UPDATE creator_engagement_payment_evidence SET journal_entry_id=p_journal_entry_id,reconciled_by=p_actor_id,reconciled_at=now(),reconciliation_claimed_by=NULL,reconciliation_claimed_at=NULL WHERE id=ev.id;
  UPDATE creator_engagement_payment_schedules SET paid_amount_minor=new_paid,status=next_status,paid_at=CASE WHEN next_status='RECONCILED' THEN now() ELSE paid_at END WHERE id=schedule.id;
  INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type,actor_id,metadata)
    VALUES('PAYMENT',schedule.id,schedule.status,next_status,'Verified payout evidence reconciled to central finance ledger.','ADMIN',p_actor_id,jsonb_build_object('evidenceId',ev.id,'journalEntryId',p_journal_entry_id,'amountMinor',ev.amount_minor));
  RETURN next_status;
END;
$$;
REVOKE ALL ON FUNCTION complete_creator_engagement_payment_reconciliation(UUID,UUID,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION complete_creator_engagement_payment_reconciliation(UUID,UUID,UUID) TO service_role;

CREATE OR REPLACE FUNCTION run_creator_engagement_lifecycle(p_today DATE DEFAULT CURRENT_DATE)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE expired_invitations INTEGER := 0; activated_engagements INTEGER := 0; completed_engagements INTEGER := 0; expired_rights INTEGER := 0; expiring_rights INTEGER := 0; terminations INTEGER := 0; renewals INTEGER := 0;
BEGIN
  WITH changed AS (
    UPDATE creator_engagement_invitations SET status = 'EXPIRED', updated_at = now()
    WHERE status IN ('ISSUED','UNDER_NEGOTIATION') AND expires_at < now() RETURNING id
  ) INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type)
    SELECT 'INVITATION',id,'ISSUED','EXPIRED','Invitation response deadline passed','SYSTEM' FROM changed;
  GET DIAGNOSTICS expired_invitations = ROW_COUNT;

  WITH changed AS (
    UPDATE creator_engagements e SET status='ACTIVE',activated_at=COALESCE(activated_at,now()),updated_at=now()
    WHERE e.status='SCHEDULED' AND e.starts_on <= p_today AND EXISTS (
      SELECT 1 FROM creator_engagement_agreements a WHERE a.engagement_id=e.id AND a.status='EXECUTED'
    ) RETURNING id
  ) INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type)
    SELECT 'ENGAGEMENT',id,'SCHEDULED','ACTIVE','Executed engagement reached its start date','SYSTEM' FROM changed;
  GET DIAGNOSTICS activated_engagements = ROW_COUNT;

  WITH changed AS (
    UPDATE creator_engagements e SET status='COMPLETED',completed_at=COALESCE(completed_at,now()),updated_at=now()
    WHERE e.status IN ('ACTIVE','SCHEDULED') AND e.ends_on < p_today AND EXISTS (
      SELECT 1 FROM creator_engagement_agreements a WHERE a.engagement_id=e.id AND a.status='EXECUTED'
    ) RETURNING id
  ) INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type)
    SELECT 'ENGAGEMENT',id,'ACTIVE','COMPLETED','Contract term ended','SYSTEM' FROM changed;
  GET DIAGNOSTICS completed_engagements = ROW_COUNT;

  WITH changed AS (
    UPDATE creator_content_usage_rights SET status='EXPIRED'
    WHERE status IN ('ACTIVE','EXPIRING') AND expires_on < p_today RETURNING id
  ) INSERT INTO creator_content_rights_notices(rights_id,days_before_expiry)
    SELECT id,0 FROM changed ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS expired_rights = ROW_COUNT;
  UPDATE creator_content_usage_rights SET status='EXPIRING'
    WHERE status='ACTIVE' AND expires_on BETWEEN p_today AND p_today + 30;
  INSERT INTO creator_content_rights_notices(rights_id,days_before_expiry)
    SELECT id,30 FROM creator_content_usage_rights WHERE status='EXPIRING' AND expires_on BETWEEN p_today+15 AND p_today+30
    UNION ALL SELECT id,14 FROM creator_content_usage_rights WHERE status='EXPIRING' AND expires_on BETWEEN p_today+8 AND p_today+14
    UNION ALL SELECT id,7 FROM creator_content_usage_rights WHERE status='EXPIRING' AND expires_on BETWEEN p_today AND p_today+7
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS expiring_rights = ROW_COUNT;

  WITH due AS (
    INSERT INTO creator_engagement_renewals(engagement_id,status,report)
    SELECT e.id,'REVIEW',jsonb_build_object('ends_on',e.ends_on,'trigger','30_day_expiry')
    FROM creator_engagements e WHERE e.status='ACTIVE' AND e.ends_on BETWEEN p_today AND p_today + 30
    ON CONFLICT DO NOTHING RETURNING id
  ) SELECT COUNT(*) INTO renewals FROM due;

  WITH changed AS (
    UPDATE creator_engagement_terminations t SET status='COMPLETED'
    WHERE t.status='APPROVED' AND t.effective_date <= p_today RETURNING id,engagement_id
  ), completed AS (
    UPDATE creator_engagements e SET status='TERMINATED',updated_at=now()
    FROM changed c WHERE e.id=c.engagement_id AND e.status NOT IN ('TERMINATED','COMPLETED')
    RETURNING e.id
  ) INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type,metadata)
    SELECT 'ENGAGEMENT',id,'TERMINATION_PENDING','TERMINATED','Approved termination reached its effective date','SYSTEM',jsonb_build_object('trigger','termination_effective_date') FROM completed;
  GET DIAGNOSTICS terminations = ROW_COUNT;

  RETURN jsonb_build_object('expiredInvitations',expired_invitations,'activatedEngagements',activated_engagements,'completedEngagements',completed_engagements,'expiredRights',expired_rights,'expiringRights',expiring_rights,'renewalsOpened',renewals,'terminations',terminations);
END;
$$;
REVOKE ALL ON FUNCTION run_creator_engagement_lifecycle(DATE) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION run_creator_engagement_lifecycle(DATE) TO service_role;

CREATE OR REPLACE FUNCTION prevent_approved_creator_template_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'APPROVED' THEN RAISE EXCEPTION 'Approved Creator Engagement Agreement templates cannot be deleted.'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'APPROVED' AND to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN RAISE EXCEPTION 'Approved Creator Engagement Agreement templates are immutable; create a new version.'; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS cep_template_immutable ON creator_engagement_templates;
CREATE TRIGGER cep_template_immutable BEFORE UPDATE OR DELETE ON creator_engagement_templates
  FOR EACH ROW EXECUTE FUNCTION prevent_approved_creator_template_mutation();

CREATE OR REPLACE FUNCTION prevent_approved_scorecard_template_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'DRAFT' AND NEW.status = 'APPROVED'
    AND NEW.id IS NOT DISTINCT FROM OLD.id
    AND NEW.programme_id IS NOT DISTINCT FROM OLD.programme_id
    AND NEW.engagement_type_id IS NOT DISTINCT FROM OLD.engagement_type_id
    AND NEW.template_key IS NOT DISTINCT FROM OLD.template_key
    AND NEW.name IS NOT DISTINCT FROM OLD.name
    AND NEW.version IS NOT DISTINCT FROM OLD.version
    AND NEW.metrics IS NOT DISTINCT FROM OLD.metrics
    AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
    AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
    AND NEW.approved_by IS NOT NULL AND NEW.approved_at IS NOT NULL
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Scorecard template versions are immutable once approved.';
END;
$$;
CREATE TRIGGER cep_scorecard_template_immutable BEFORE UPDATE OR DELETE ON creator_engagement_scorecard_templates
  FOR EACH ROW EXECUTE FUNCTION prevent_approved_scorecard_template_mutation();

CREATE OR REPLACE FUNCTION prevent_creator_engagement_proposal_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Creator Engagement proposal history cannot be deleted.'; END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.invitation_id IS DISTINCT FROM OLD.invitation_id
    OR NEW.revision IS DISTINCT FROM OLD.revision OR NEW.source IS DISTINCT FROM OLD.source
    OR NEW.proposal IS DISTINCT FROM OLD.proposal OR NEW.terms_sha256 IS DISTINCT FROM OLD.terms_sha256
    OR NEW.created_by_creator_id IS DISTINCT FROM OLD.created_by_creator_id OR NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Creator Engagement proposal terms are immutable; create a new revision.';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status='CURRENT' AND NEW.status IN ('SUPERSEDED','ACCEPTED','DECLINED')) THEN
    RAISE EXCEPTION 'Invalid Creator Engagement proposal revision state transition.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER cep_proposal_revision_immutable BEFORE UPDATE OR DELETE ON creator_engagement_proposal_revisions
  FOR EACH ROW EXECUTE FUNCTION prevent_creator_engagement_proposal_mutation();

CREATE OR REPLACE FUNCTION prevent_executed_creator_engagement_agreement_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'EXECUTED' THEN RAISE EXCEPTION 'Executed Creator Engagement Agreements are immutable; use a new amendment agreement.'; END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Creator Engagement Agreements cannot be deleted.'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER cep_executed_agreement_immutable BEFORE UPDATE OR DELETE ON creator_engagement_agreements
  FOR EACH ROW EXECUTE FUNCTION prevent_executed_creator_engagement_agreement_mutation();

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('creator-engagement-private', 'creator-engagement-private', false, 5242880, ARRAY['application/pdf','image/jpeg','image/png','image/webp','video/mp4']::text[])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 5242880, allowed_mime_types = ARRAY['application/pdf','image/jpeg','image/png','image/webp','video/mp4']::text[];
DROP POLICY IF EXISTS cep_documents_service_all ON storage.objects;
CREATE POLICY cep_documents_service_all ON storage.objects FOR ALL TO service_role
  USING (bucket_id = 'creator-engagement-private') WITH CHECK (bucket_id = 'creator-engagement-private');

CREATE OR REPLACE FUNCTION create_creator_engagement_agreement(
  p_invitation_id UUID,
  p_template_id UUID,
  p_actor_id UUID,
  p_contract_context JSONB
) RETURNS TABLE(engagement_id UUID, agreement_id UUID, agreement_reference TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv creator_engagement_invitations%ROWTYPE;
DECLARE accepted_proposal JSONB;
DECLARE new_engagement_id UUID;
DECLARE new_agreement_id UUID;
DECLARE new_reference TEXT;
BEGIN
  SELECT * INTO inv FROM creator_engagement_invitations WHERE id = p_invitation_id FOR UPDATE;
  IF NOT FOUND OR inv.status <> 'ACCEPTED' THEN RAISE EXCEPTION 'Creator must accept the proposal before agreement generation.'; END IF;
  SELECT r.proposal INTO accepted_proposal FROM creator_engagement_proposal_revisions r
    WHERE r.invitation_id = inv.id AND r.revision = inv.current_revision AND r.status = 'ACCEPTED';
  IF accepted_proposal IS NULL THEN RAISE EXCEPTION 'Accepted proposal revision is unavailable.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM creator_engagement_templates t WHERE t.id = p_template_id AND t.programme_id = inv.programme_id AND t.status = 'APPROVED') THEN
    RAISE EXCEPTION 'An approved agreement template is required.';
  END IF;
  INSERT INTO creator_engagements(programme_id,invitation_id,creator_id,status,starts_on,ends_on)
    VALUES(inv.programme_id,inv.id,inv.creator_id,'SCHEDULED',(accepted_proposal->>'startsOn')::date,(accepted_proposal->>'endsOn')::date)
    RETURNING id INTO new_engagement_id;
  IF inv.renewal_of_engagement_id IS NOT NULL THEN
    UPDATE creator_engagement_renewals SET status='NEW_ENGAGEMENT_CREATED',renewed_engagement_id=new_engagement_id
      WHERE engagement_id=inv.renewal_of_engagement_id AND status='APPROVED';
  END IF;
  new_reference := next_creator_engagement_reference(EXTRACT(YEAR FROM now())::integer);
  INSERT INTO creator_engagement_agreements(engagement_id,agreement_reference,status,starts_on,ends_on,created_by)
    VALUES(new_engagement_id,new_reference,'DRAFT',(accepted_proposal->>'startsOn')::date,(accepted_proposal->>'endsOn')::date,p_actor_id)
    RETURNING id INTO new_agreement_id;
  INSERT INTO creator_engagement_agreement_versions(agreement_id,version,template_id,template_version,payload,terms_sha256,created_by)
    SELECT new_agreement_id,1,t.id,t.version,jsonb_build_object('proposal',accepted_proposal,'template',t.content,'templateKey',t.template_key,'proposalRevision',inv.current_revision,'contractContext',p_contract_context),
      encode(digest((accepted_proposal::text || t.content::text),'sha256'),'hex'),p_actor_id
    FROM creator_engagement_templates t WHERE t.id = p_template_id;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(accepted_proposal->'deliverables','[]'::jsonb)) d WHERE d->>'feeMinor' IS NOT NULL AND d->>'feeMinor' <> 'null') THEN
    INSERT INTO creator_engagement_payment_schedules(engagement_id,milestone_key,description,amount_minor,currency,eligibility_rule,due_on)
    SELECT new_engagement_id,'deliverable-' || n::text,item->>'title',(item->>'feeMinor')::bigint,'NGN',
      jsonb_build_object('type','DELIVERABLE_ACCEPTANCE','deliverable_index',n,'undisputed_partial_payment',true),
      nullif(item->>'dueOn','')::date
    FROM jsonb_array_elements(accepted_proposal->'deliverables') WITH ORDINALITY AS rows(item,n)
    WHERE item->>'feeMinor' IS NOT NULL AND item->>'feeMinor' <> 'null';
  ELSIF jsonb_typeof(accepted_proposal->'compensation'->'paymentSchedule') = 'array'
    AND jsonb_array_length(accepted_proposal->'compensation'->'paymentSchedule') > 0 THEN
    INSERT INTO creator_engagement_payment_schedules(engagement_id,milestone_key,description,amount_minor,currency,eligibility_rule,due_on)
    SELECT new_engagement_id, 'milestone-' || n::text, item->>'label', (item->>'amountMinor')::bigint, 'NGN',
      jsonb_build_object('type','MILESTONE_ACCEPTANCE','undisputed_partial_payment',true), nullif(item->>'dueOn','')::date
    FROM jsonb_array_elements(accepted_proposal->'compensation'->'paymentSchedule') WITH ORDINALITY AS rows(item,n);
  ELSIF accepted_proposal->'compensation'->>'model' = 'MONTHLY_FIXED'
    AND accepted_proposal->'compensation'->>'fixedAmountMinor' IS NOT NULL
    AND accepted_proposal->'compensation'->>'fixedAmountMinor' <> 'null' THEN
    INSERT INTO creator_engagement_payment_schedules(engagement_id,milestone_key,description,amount_minor,currency,eligibility_rule,due_on)
    SELECT new_engagement_id, 'monthly-' || (period_no + 1)::text, 'Monthly contracted fee · period ' || (period_no + 1)::text,
      (accepted_proposal->'compensation'->>'fixedAmountMinor')::bigint, 'NGN',
      jsonb_build_object('type','MONTHLY_FIXED','period_start',((accepted_proposal->>'startsOn')::date + (period_no || ' months')::interval)::date,
        'period_end',LEAST((accepted_proposal->>'endsOn')::date,(((accepted_proposal->>'startsOn')::date + ((period_no + 1) || ' months')::interval - interval '1 day')::date)),
        'performance_shortfall_does_not_erase_earned_fee',true,'requires_invoice',true),
      LEAST((accepted_proposal->>'endsOn')::date,(((accepted_proposal->>'startsOn')::date + ((period_no + 1) || ' months')::interval - interval '1 day')::date))
    FROM generate_series(0, ((EXTRACT(YEAR FROM (accepted_proposal->>'endsOn')::date) - EXTRACT(YEAR FROM (accepted_proposal->>'startsOn')::date))::integer * 12
      + EXTRACT(MONTH FROM (accepted_proposal->>'endsOn')::date)::integer - EXTRACT(MONTH FROM (accepted_proposal->>'startsOn')::date)::integer)) AS period_no;
  ELSIF accepted_proposal->'compensation'->>'fixedAmountMinor' IS NOT NULL
    AND accepted_proposal->'compensation'->>'fixedAmountMinor' <> 'null' THEN
    INSERT INTO creator_engagement_payment_schedules(engagement_id,milestone_key,description,amount_minor,currency,eligibility_rule)
    VALUES(new_engagement_id,'fixed-total','Contracted fixed fee',(accepted_proposal->'compensation'->>'fixedAmountMinor')::bigint,'NGN',
      jsonb_build_object('type','CONTRACTUAL_TERMS','performance_shortfall_does_not_erase_earned_fee',true));
  END IF;
  RETURN QUERY SELECT new_engagement_id,new_agreement_id,new_reference;
END;
$$;
REVOKE ALL ON FUNCTION create_creator_engagement_agreement(UUID,UUID,UUID,JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION create_creator_engagement_agreement(UUID,UUID,UUID,JSONB) TO service_role;

CREATE OR REPLACE FUNCTION execute_creator_engagement_agreement(
  p_agreement_id UUID,
  p_creator_id UUID,
  p_document_sha256 TEXT,
  p_acknowledgement JSONB,
  p_ip INET,
  p_user_agent TEXT
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ag creator_engagement_agreements%ROWTYPE;
DECLARE ev creator_engagement_agreement_versions%ROWTYPE;
DECLARE engagement creator_engagements%ROWTYPE;
DECLARE acceptance_id UUID;
DECLARE creator_name TEXT;
DECLARE creator_email TEXT;
DECLARE next_status TEXT;
BEGIN
  SELECT a.* INTO ag FROM creator_engagement_agreements a
  JOIN creator_engagements e ON e.id = a.engagement_id
  WHERE a.id = p_agreement_id AND e.creator_id = p_creator_id FOR UPDATE OF a;
  IF NOT FOUND OR ag.status <> 'PENDING_EXECUTION' THEN RAISE EXCEPTION 'Agreement is not available for execution.'; END IF;
  SELECT * INTO engagement FROM creator_engagements WHERE id = ag.engagement_id;
  SELECT * INTO ev FROM creator_engagement_agreement_versions WHERE agreement_id = ag.id AND version = ag.current_version;
  IF NOT FOUND OR ev.preview_sha256 IS NULL OR ev.document_path IS NULL OR ev.preview_sha256 <> p_document_sha256 THEN RAISE EXCEPTION 'Agreement document hash does not match the issued version.'; END IF;
  IF p_acknowledgement->>'authority' IS DISTINCT FROM 'true' OR p_acknowledgement->>'reviewed' IS DISTINCT FROM 'true' OR p_acknowledgement->>'terms' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Required agreement acknowledgements are missing.';
  END IF;
  SELECT coalesce(nullif(legal_contracting_name,''),full_name),email INTO creator_name,creator_email FROM creators WHERE id = p_creator_id;
  INSERT INTO creator_engagement_acceptances(agreement_version_id,creator_id,creator_name,creator_email,acknowledgement,document_sha256,ip_address,user_agent)
    VALUES(ev.id,p_creator_id,creator_name,creator_email,p_acknowledgement,p_document_sha256,p_ip,left(coalesce(p_user_agent,''),1000))
    RETURNING id INTO acceptance_id;
  UPDATE creator_engagement_agreement_versions SET executed_document_path = ev.document_path, executed_document_sha256 = ev.preview_sha256 WHERE id = ev.id;
  UPDATE creator_engagement_agreements SET status = 'EXECUTED', executed_at = now(), updated_at = now() WHERE id = ag.id;
  next_status := CASE WHEN engagement.starts_on <= CURRENT_DATE AND engagement.ends_on >= CURRENT_DATE THEN 'ACTIVE' ELSE 'SCHEDULED' END;
  UPDATE creator_engagements SET status = next_status, activated_at = CASE WHEN next_status = 'ACTIVE' THEN now() ELSE NULL END, updated_at = now() WHERE id = engagement.id;
  INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type,actor_id,metadata)
    VALUES('ENGAGEMENT',engagement.id,'SCHEDULED',next_status,'Agreement executed by creator in authenticated portal.','CREATOR',p_creator_id,jsonb_build_object('agreementId',ag.id,'agreementVersionId',ev.id,'acceptanceId',acceptance_id));
  RETURN acceptance_id;
END;
$$;
REVOKE ALL ON FUNCTION execute_creator_engagement_agreement(UUID,UUID,TEXT,JSONB,INET,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION execute_creator_engagement_agreement(UUID,UUID,TEXT,JSONB,INET,TEXT) TO service_role;

CREATE OR REPLACE FUNCTION review_creator_engagement_deliverable(
  p_deliverable_id UUID,
  p_reviewer_id UUID,
  p_decision TEXT,
  p_reason TEXT,
  p_rubric JSONB DEFAULT '{}'::jsonb
) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d creator_engagement_deliverables%ROWTYPE;
DECLARE payment_id UUID;
DECLARE new_status TEXT;
BEGIN
  SELECT * INTO d FROM creator_engagement_deliverables WHERE id = p_deliverable_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deliverable not found.'; END IF;
  IF d.status NOT IN ('SUBMITTED','UNDER_REVIEW') THEN RAISE EXCEPTION 'Deliverable is not awaiting review.'; END IF;
  IF p_decision NOT IN ('APPROVED','REVISION_REQUIRED','REJECTED','DISPUTED') OR length(trim(p_reason)) < 5 THEN RAISE EXCEPTION 'A valid review decision and reason are required.'; END IF;
  new_status := p_decision;
  IF p_decision = 'APPROVED' AND d.fee_minor IS NOT NULL THEN
    SELECT id INTO payment_id FROM creator_engagement_payment_schedules
    WHERE engagement_id = d.engagement_id
      AND eligibility_rule->>'type' = 'DELIVERABLE_ACCEPTANCE'
      AND (eligibility_rule->>'deliverable_index')::integer = d.contract_deliverable_index
      AND amount_minor = d.fee_minor AND status = 'CONTRACTED'
    FOR UPDATE;
    IF payment_id IS NULL THEN RAISE EXCEPTION 'Contracted payment eligibility could not be matched to this deliverable.'; END IF;
    INSERT INTO creator_engagement_payment_allocations(payment_schedule_id,deliverable_id,amount_minor)
      VALUES(payment_id,d.id,d.fee_minor);
    UPDATE creator_engagement_payment_schedules SET status = 'EARNED', earned_at = now() WHERE id = payment_id AND status = 'CONTRACTED';
  END IF;
  INSERT INTO creator_engagement_reviews(submission_id,reviewer_user_id,decision,rubric,reason)
    SELECT s.id,p_reviewer_id,p_decision,coalesce(p_rubric,'{}'::jsonb),trim(p_reason)
    FROM creator_engagement_submissions s WHERE s.deliverable_id = d.id ORDER BY s.revision DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deliverable submission evidence is missing.'; END IF;
  UPDATE creator_engagement_deliverables SET status = new_status,status_reason = trim(p_reason),updated_at = now() WHERE id = d.id;
  INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type,actor_id,metadata)
    VALUES('DELIVERABLE',d.id,d.status,new_status,trim(p_reason),'ADMIN',p_reviewer_id,jsonb_build_object('paymentScheduleId',payment_id));
  RETURN new_status;
END;
$$;
REVOKE ALL ON FUNCTION review_creator_engagement_deliverable(UUID,UUID,TEXT,TEXT,JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION review_creator_engagement_deliverable(UUID,UUID,TEXT,TEXT,JSONB) TO service_role;

-- A single database transaction allocates an invitation and its first immutable
-- proposal revision together, avoiding drafts with no matching terms snapshot.
CREATE OR REPLACE FUNCTION create_creator_engagement_invitation(
  p_programme_id UUID,
  p_creator_id UUID,
  p_title TEXT,
  p_type_id UUID,
  p_tier_id UUID,
  p_proposal JSONB,
  p_terms_sha256 TEXT,
  p_actor_id UUID,
  p_renewal_of_engagement_id UUID DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE invitation_id UUID;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM creators c
    WHERE c.id = p_creator_id AND c.status = 'ACTIVE'
      AND c.engagement_eligibility_status = 'ELIGIBLE'
      AND c.identity_verification_status = 'VERIFIED'
      AND c.compliance_status = 'CLEAR'
  ) THEN
    RAISE EXCEPTION 'Creator must be active, eligibility-approved and identity-verified.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM creator_engagement_programmes p
    WHERE p.id = p_programme_id AND p.status = 'ACTIVE' AND p.invitation_only = true
      AND (p.effective_from IS NULL OR p.effective_from <= CURRENT_DATE)
      AND (p.effective_until IS NULL OR p.effective_until >= CURRENT_DATE)
  ) THEN
    RAISE EXCEPTION 'Creator Engagement Programme is not active for invitations.';
  END IF;
  IF p_renewal_of_engagement_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM creator_engagement_renewals r JOIN creator_engagements e ON e.id=r.engagement_id
    WHERE r.engagement_id=p_renewal_of_engagement_id AND r.status='APPROVED' AND e.creator_id=p_creator_id
  ) THEN RAISE EXCEPTION 'Renewal requires an approved review for this creator.'; END IF;

  INSERT INTO creator_engagement_invitations (
    programme_id, creator_id, title, engagement_type_id, tier_id, renewal_of_engagement_id,
    status, current_revision, created_by
  ) VALUES (
    p_programme_id, p_creator_id, trim(p_title), p_type_id, p_tier_id, p_renewal_of_engagement_id,
    'PENDING_INTERNAL_APPROVAL', 1, p_actor_id
  ) RETURNING id INTO invitation_id;

  INSERT INTO creator_engagement_proposal_revisions (
    invitation_id, revision, source, status, proposal, terms_sha256, created_by_user_id
  ) VALUES (invitation_id, 1, 'MARTPOINT', 'CURRENT', p_proposal, p_terms_sha256, p_actor_id);

  INSERT INTO creator_engagement_state_history (
    entity_type, entity_id, from_status, to_status, reason, actor_type, actor_id
  ) VALUES ('INVITATION', invitation_id, NULL, 'PENDING_INTERNAL_APPROVAL', 'Invitation draft submitted for internal approval.', 'ADMIN', p_actor_id);
  RETURN invitation_id;
END;
$$;
REVOKE ALL ON FUNCTION create_creator_engagement_invitation(UUID,UUID,TEXT,UUID,UUID,JSONB,TEXT,UUID,UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION create_creator_engagement_invitation(UUID,UUID,TEXT,UUID,UUID,JSONB,TEXT,UUID,UUID) TO service_role;

CREATE OR REPLACE FUNCTION respond_creator_engagement_invitation(
  p_invitation_id UUID,
  p_creator_id UUID,
  p_action TEXT,
  p_counterproposal JSONB DEFAULT NULL,
  p_terms_sha256 TEXT DEFAULT NULL
) RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv creator_engagement_invitations%ROWTYPE;
DECLARE next_revision INTEGER;
BEGIN
  SELECT * INTO inv FROM creator_engagement_invitations
  WHERE id = p_invitation_id AND creator_id = p_creator_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation not found.'; END IF;
  IF inv.status NOT IN ('ISSUED','UNDER_NEGOTIATION') THEN RAISE EXCEPTION 'Invitation is not open for response.'; END IF;
  IF inv.expires_at IS NOT NULL AND inv.expires_at <= now() THEN
    UPDATE creator_engagement_invitations SET status = 'EXPIRED', updated_at = now() WHERE id = inv.id;
    INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type,actor_id)
      VALUES ('INVITATION',inv.id,inv.status,'EXPIRED','Invitation expired before creator response.','SYSTEM',NULL);
    RETURN -1;
  END IF;
  IF p_action = 'ACCEPT' THEN
    UPDATE creator_engagement_proposal_revisions SET status = 'ACCEPTED'
      WHERE invitation_id = inv.id AND revision = inv.current_revision AND status = 'CURRENT';
    UPDATE creator_engagement_invitations SET status = 'ACCEPTED', accepted_at = now(), updated_at = now() WHERE id = inv.id;
    INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type,actor_id)
      VALUES ('INVITATION',inv.id,inv.status,'ACCEPTED','Creator accepted the current proposal.','CREATOR',p_creator_id);
    RETURN inv.current_revision;
  ELSIF p_action = 'DECLINE' THEN
    UPDATE creator_engagement_proposal_revisions SET status = 'DECLINED'
      WHERE invitation_id = inv.id AND revision = inv.current_revision AND status = 'CURRENT';
    UPDATE creator_engagement_invitations SET status = 'DECLINED', declined_at = now(), updated_at = now() WHERE id = inv.id;
    INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type,actor_id)
      VALUES ('INVITATION',inv.id,inv.status,'DECLINED','Creator declined the current proposal.','CREATOR',p_creator_id);
    RETURN inv.current_revision;
  ELSIF p_action = 'COUNTER' THEN
    IF p_counterproposal IS NULL OR p_terms_sha256 !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Counterproposal is incomplete.'; END IF;
    next_revision := inv.current_revision + 1;
    UPDATE creator_engagement_proposal_revisions SET status = 'SUPERSEDED'
      WHERE invitation_id = inv.id AND status = 'CURRENT';
    INSERT INTO creator_engagement_proposal_revisions(invitation_id,revision,source,status,proposal,terms_sha256,created_by_creator_id)
      VALUES (inv.id,next_revision,'CREATOR','CURRENT',p_counterproposal,p_terms_sha256,p_creator_id);
    UPDATE creator_engagement_invitations SET status = 'UNDER_NEGOTIATION', current_revision = next_revision, approved_by = NULL, approved_at = NULL, updated_at = now()
      WHERE id = inv.id;
    INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type,actor_id,metadata)
      VALUES ('INVITATION',inv.id,inv.status,'UNDER_NEGOTIATION','Creator submitted a counterproposal; prior approval is invalidated.','CREATOR',p_creator_id,jsonb_build_object('revision',next_revision));
    RETURN next_revision;
  ELSE RAISE EXCEPTION 'Unsupported invitation response.';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION respond_creator_engagement_invitation(UUID,UUID,TEXT,JSONB,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION respond_creator_engagement_invitation(UUID,UUID,TEXT,JSONB,TEXT) TO service_role;

CREATE OR REPLACE FUNCTION reissue_creator_engagement_counterproposal(
  p_invitation_id UUID,
  p_actor_id UUID,
  p_terms_sha256 TEXT
) RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv creator_engagement_invitations%ROWTYPE;
DECLARE current_proposal JSONB;
DECLARE next_revision INTEGER;
BEGIN
  SELECT * INTO inv FROM creator_engagement_invitations WHERE id = p_invitation_id FOR UPDATE;
  IF NOT FOUND OR inv.status <> 'UNDER_NEGOTIATION' THEN RAISE EXCEPTION 'Invitation is not under negotiation.'; END IF;
  SELECT proposal INTO current_proposal FROM creator_engagement_proposal_revisions
    WHERE invitation_id = inv.id AND revision = inv.current_revision AND source = 'CREATOR' AND status = 'CURRENT';
  IF current_proposal IS NULL THEN RAISE EXCEPTION 'Current creator counterproposal is unavailable.'; END IF;
  IF p_terms_sha256 !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid proposal digest.'; END IF;
  next_revision := inv.current_revision + 1;
  UPDATE creator_engagement_proposal_revisions SET status = 'SUPERSEDED' WHERE invitation_id = inv.id AND status = 'CURRENT';
  INSERT INTO creator_engagement_proposal_revisions(invitation_id,revision,source,status,proposal,terms_sha256,created_by_user_id)
    VALUES(inv.id,next_revision,'MARTPOINT','CURRENT',current_proposal,p_terms_sha256,p_actor_id);
  UPDATE creator_engagement_invitations SET status = 'PENDING_INTERNAL_APPROVAL',current_revision = next_revision,approved_by = NULL,approved_at = NULL,updated_at = now() WHERE id = inv.id;
  INSERT INTO creator_engagement_state_history(entity_type,entity_id,from_status,to_status,reason,actor_type,actor_id,metadata)
    VALUES('INVITATION',inv.id,'UNDER_NEGOTIATION','PENDING_INTERNAL_APPROVAL','MartPoint adopted the creator counterproposal as a new proposal revision for fresh approval.','ADMIN',p_actor_id,jsonb_build_object('revision',next_revision));
  RETURN next_revision;
END;
$$;
REVOKE ALL ON FUNCTION reissue_creator_engagement_counterproposal(UUID,UUID,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION reissue_creator_engagement_counterproposal(UUID,UUID,TEXT) TO service_role;

-- Executed agreement payloads and acceptance evidence are append-only. A fresh
-- amendment is a new version/agreement, never an in-place edit.
CREATE OR REPLACE FUNCTION prevent_creator_engagement_execution_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'creator_engagement_agreement_versions'
    AND TG_OP = 'UPDATE'
    AND OLD.executed_document_path IS NULL
    AND OLD.executed_document_sha256 IS NULL
    AND NEW.executed_document_path IS NOT NULL
    AND NEW.executed_document_sha256 IS NOT NULL
    AND NEW.id IS NOT DISTINCT FROM OLD.id
    AND NEW.agreement_id IS NOT DISTINCT FROM OLD.agreement_id
    AND NEW.version IS NOT DISTINCT FROM OLD.version
    AND NEW.template_id IS NOT DISTINCT FROM OLD.template_id
    AND NEW.template_version IS NOT DISTINCT FROM OLD.template_version
    AND NEW.payload IS NOT DISTINCT FROM OLD.payload
    AND NEW.document_path IS NOT DISTINCT FROM OLD.document_path
    AND NEW.preview_sha256 IS NOT DISTINCT FROM OLD.preview_sha256
    AND NEW.terms_sha256 IS NOT DISTINCT FROM OLD.terms_sha256
    AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
    AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
  THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'creator_engagement_agreement_versions'
    AND TG_OP = 'UPDATE'
    AND OLD.document_path IS NULL
    AND OLD.preview_sha256 IS NULL
    AND NEW.document_path IS NOT NULL
    AND NEW.preview_sha256 IS NOT NULL
    AND NEW.executed_document_path IS NULL
    AND NEW.executed_document_sha256 IS NULL
    AND NEW.id IS NOT DISTINCT FROM OLD.id
    AND NEW.agreement_id IS NOT DISTINCT FROM OLD.agreement_id
    AND NEW.version IS NOT DISTINCT FROM OLD.version
    AND NEW.template_id IS NOT DISTINCT FROM OLD.template_id
    AND NEW.template_version IS NOT DISTINCT FROM OLD.template_version
    AND NEW.payload IS NOT DISTINCT FROM OLD.payload
    AND NEW.terms_sha256 IS NOT DISTINCT FROM OLD.terms_sha256
    AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
    AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Creator engagement agreement versions and acceptance evidence are immutable.';
END;
$$;
DROP TRIGGER IF EXISTS cep_agreement_versions_immutable ON creator_engagement_agreement_versions;
CREATE TRIGGER cep_agreement_versions_immutable BEFORE UPDATE OR DELETE ON creator_engagement_agreement_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_creator_engagement_execution_mutation();
DROP TRIGGER IF EXISTS cep_acceptances_immutable ON creator_engagement_acceptances;
CREATE TRIGGER cep_acceptances_immutable BEFORE UPDATE OR DELETE ON creator_engagement_acceptances
  FOR EACH ROW EXECUTE FUNCTION prevent_creator_engagement_execution_mutation();

-- API handlers use the server-side service role only after explicit creator or
-- admin entitlement checks. Browser roles receive no direct table access.
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'creator_engagement_invitations','creator_engagement_proposal_revisions','creator_engagements',
    'creator_engagement_reference_counters','creator_engagement_agreements','creator_engagement_agreement_versions',
    'creator_engagement_acceptances','creator_engagement_deliverables','creator_engagement_submissions',
    'creator_engagement_reviews','creator_engagement_kpis','creator_engagement_metric_reports',
    'creator_engagement_scorecards','creator_engagement_payment_schedules','creator_engagement_payment_evidence',
    'creator_engagement_attributions','creator_content_usage_rights','creator_engagement_payment_allocations','creator_engagement_payment_requests','creator_engagement_renewals',
    'creator_engagement_terminations','creator_engagement_state_history'
    ,'creator_engagement_scorecard_templates','creator_engagement_campaign_links','creator_engagement_private_profiles','creator_content_rights_notices'
  ] LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t); END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
