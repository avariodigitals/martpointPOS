-- Phase 1 foundation for the private, invitation-only Creator Engagement Programme.
-- These tables are internal configuration. Public creator applications and
-- Creator Challenges continue to use their existing tables and workflows.

CREATE TABLE IF NOT EXISTS creator_engagement_programmes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT','ACTIVE','PAUSED','CLOSED')),
  invitation_only BOOLEAN NOT NULL DEFAULT true CHECK (invitation_only),
  default_term_months INTEGER NOT NULL DEFAULT 3 CHECK (default_term_months BETWEEN 1 AND 60),
  default_agreement_template_key TEXT,
  approval_required BOOLEAN NOT NULL DEFAULT true,
  renewal_review_days INTEGER NOT NULL DEFAULT 30 CHECK (renewal_review_days BETWEEN 0 AND 365),
  budget_limit_minor BIGINT CHECK (budget_limit_minor IS NULL OR budget_limit_minor >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  notification_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  effective_from DATE,
  effective_until DATE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_until IS NULL OR effective_from IS NULL OR effective_until >= effective_from)
);

CREATE TABLE IF NOT EXISTS creator_engagement_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id UUID NOT NULL REFERENCES creator_engagement_programmes(id) ON DELETE CASCADE,
  type_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  industries TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  regions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  languages TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  audiences TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  objectives TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (programme_id, type_key)
);

CREATE TABLE IF NOT EXISTS creator_engagement_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id UUID NOT NULL REFERENCES creator_engagement_programmes(id) ON DELETE CASCADE,
  tier_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  monthly_min_minor BIGINT CHECK (monthly_min_minor IS NULL OR monthly_min_minor >= 0),
  monthly_max_minor BIGINT CHECK (monthly_max_minor IS NULL OR monthly_max_minor >= 0),
  default_deliverables JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (programme_id, tier_key),
  CHECK (monthly_max_minor IS NULL OR monthly_min_minor IS NULL OR monthly_max_minor >= monthly_min_minor)
);

CREATE TABLE IF NOT EXISTS creator_engagement_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id UUID NOT NULL REFERENCES creator_engagement_programmes(id) ON DELETE CASCADE,
  template_key TEXT NOT NULL,
  name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_APPROVAL','APPROVED','RETIRED')),
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  required_variables TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (programme_id, template_key, version),
  CHECK ((status = 'APPROVED') = (approved_at IS NOT NULL AND approved_by IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS creator_engagement_types_programme_idx
  ON creator_engagement_types (programme_id, is_active, sort_order);
CREATE INDEX IF NOT EXISTS creator_engagement_tiers_programme_idx
  ON creator_engagement_tiers (programme_id, is_active, sort_order);
CREATE INDEX IF NOT EXISTS creator_engagement_templates_programme_idx
  ON creator_engagement_templates (programme_id, status, template_key);

ALTER TABLE creator_engagement_programmes ENABLE ROW LEVEL SECURITY;
ALTER TABLE creator_engagement_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE creator_engagement_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE creator_engagement_templates ENABLE ROW LEVEL SECURITY;

-- Seed a disabled draft programme and its editable starter catalogue. The fee
-- values are integer NGN minor units and remain available only to authorised
-- admin APIs; no public route reads these tables.
INSERT INTO creator_engagement_programmes (programme_key, name, description, status)
VALUES (
  'MARTPOINT_CEP', 'MartPoint Creator Engagement Programme',
  'Private, invitation-only commercial collaborations for selected active creators in the MartPoint Creator Network.',
  'DRAFT'
)
ON CONFLICT (programme_key) DO NOTHING;

INSERT INTO creator_engagement_types (programme_id, type_key, name, sort_order)
SELECT p.id, t.type_key, t.name, t.sort_order
FROM creator_engagement_programmes p
CROSS JOIN (VALUES
  ('BRAND_AWARENESS','Brand Awareness',10),
  ('PRODUCT_EDUCATION','Product Education',20),
  ('INDUSTRY_ADVOCACY','Industry Advocacy',30),
  ('REGIONAL_AWARENESS','Regional Awareness',40),
  ('CUSTOMER_ACQUISITION','Customer Acquisition',50),
  ('UGC_PRODUCTION','User-Generated Content Production',60),
  ('MULTILINGUAL','Multilingual Engagement',70),
  ('HYBRID','Hybrid Engagement',80)
) AS t(type_key, name, sort_order)
WHERE p.programme_key = 'MARTPOINT_CEP'
ON CONFLICT (programme_id, type_key) DO NOTHING;

INSERT INTO creator_engagement_tiers (
  programme_id, tier_key, name, description, monthly_min_minor, monthly_max_minor,
  default_deliverables, sort_order
)
SELECT p.id, t.tier_key, t.name, t.description, t.monthly_min_minor, t.monthly_max_minor,
       t.default_deliverables::jsonb, t.sort_order
FROM creator_engagement_programmes p
CROSS JOIN (VALUES
  ('EMERGING','Emerging Creator','Proposed internal budget range; selection requires individual review.',5000000::bigint,7500000::bigint,'[{"type":"ORIGINAL_VIDEO","quantity":2,"period":"MONTH"}]','Two original videos monthly',10),
  ('GROWTH','Growth Creator','Proposed internal budget range; selection requires individual review.',10000000::bigint,15000000::bigint,'[{"type":"ORIGINAL_VIDEO","quantity":4,"period":"MONTH"}]','Four original videos monthly',20),
  ('SPECIALIST','Specialist Creator','Proposed internal budget range; deliverables are agreed for each engagement.',17500000::bigint,25000000::bigint,'[{"type":"AGREED_ASSET","quantity_min":4,"quantity_max":6,"period":"MONTH"}]','Four to six agreed assets monthly',30),
  ('STRATEGIC','Strategic Creator','Custom negotiated compensation and deliverables.',NULL::bigint,NULL::bigint,'[]','Custom',40)
) AS t(tier_key, name, description, monthly_min_minor, monthly_max_minor, default_deliverables, deliverable_summary, sort_order)
WHERE p.programme_key = 'MARTPOINT_CEP'
ON CONFLICT (programme_id, tier_key) DO NOTHING;

NOTIFY pgrst, 'reload schema';
