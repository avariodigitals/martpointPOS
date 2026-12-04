-- Require a challenge entry review before a creator can submit challenge content.
-- Existing JOINED participants remain joined; the gate applies to new requests.
ALTER TABLE creator_challenge_participants
  DROP CONSTRAINT IF EXISTS creator_challenge_participants_status_check;

ALTER TABLE creator_challenge_participants
  ADD CONSTRAINT creator_challenge_participants_status_check
  CHECK (status IN ('PENDING_APPROVAL','JOINED','REJECTED','WITHDRAWN','DISQUALIFIED'));

ALTER TABLE creator_challenge_participants
  ADD COLUMN IF NOT EXISTS sample_video_url TEXT,
  ADD COLUMN IF NOT EXISTS submitted_profile_url TEXT,
  ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS verified_handle TEXT,
  ADD COLUMN IF NOT EXISTS ownership_match BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS vetting_notes TEXT,
  ADD COLUMN IF NOT EXISTS vetting_provider TEXT,
  ADD COLUMN IF NOT EXISTS sample_video_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_by_name TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_feedback TEXT;

CREATE INDEX IF NOT EXISTS creator_challenge_participants_review_idx
  ON creator_challenge_participants (challenge_id, status, joined_at DESC);

ALTER TABLE creator_submissions
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS verified_handle TEXT,
  ADD COLUMN IF NOT EXISTS ownership_match BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verification_notes TEXT,
  ADD COLUMN IF NOT EXISTS verification_provider TEXT,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_published_at TIMESTAMPTZ;

ALTER TABLE creator_submissions
  DROP CONSTRAINT IF EXISTS creator_submissions_verification_status_check;

ALTER TABLE creator_submissions
  ADD CONSTRAINT creator_submissions_verification_status_check
  CHECK (verification_status IN ('PENDING','VERIFIED','LIVE_UNVERIFIED','NOT_FOUND','MISMATCH','ERROR'));

CREATE INDEX IF NOT EXISTS creator_submissions_verification_idx
  ON creator_submissions (platform, verification_status, submitted_at DESC);

COMMENT ON COLUMN creator_challenge_participants.sample_video_url IS
  'Applicant-provided public sample video reviewed before challenge entry approval.';
COMMENT ON COLUMN creator_challenge_participants.ownership_match IS
  'Whether an authorized platform/API verification matched the sample video author to the submitted creator profile.';
COMMENT ON COLUMN creator_submissions.verification_status IS
  'Platform/API verification state. LIVE_UNVERIFIED means availability was checked but ownership could not be established.';

NOTIFY pgrst, 'reload schema';
