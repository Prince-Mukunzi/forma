-- =============================================================================
-- Faithfound: The Prayer Group Awards Experience
-- Supabase / PostgreSQL Schema + Row Level Security + Atomic Anonymous Ballot RPC
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Voting Configuration (Singleton)
CREATE TABLE IF NOT EXISTS voting_config (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  event_title TEXT NOT NULL DEFAULT 'The Fellowship Awards 2026',
  event_subtitle TEXT NOT NULL DEFAULT 'Celebrate the people who make this fellowship what it is.',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  ceremony_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Admin Users
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  passcode_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Participants (Identity & Completion Tracking ONLY — never linked to ballots)
CREATE TABLE IF NOT EXISTS participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT,
  passcode_hash TEXT NOT NULL,
  invite_code TEXT UNIQUE NOT NULL,
  voting_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (voting_status IN ('not_started', 'in_progress', 'completed')),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Award Categories
CREATE TABLE IF NOT EXISTS award_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  theme_accent TEXT NOT NULL DEFAULT 'gold',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Nominees
CREATE TABLE IF NOT EXISTS nominees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES award_categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  tagline TEXT,
  avatar_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Voting Sessions (Temporary draft state; deleted immediately on ballot submission)
CREATE TABLE IF NOT EXISTS voting_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID UNIQUE NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  session_token_hash TEXT NOT NULL,
  draft_selections JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Anonymous Ballots (ZERO foreign keys to participants or voting_sessions)
CREATE TABLE IF NOT EXISTS anonymous_ballots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Ballot Selections (Linked ONLY to anonymous_ballots)
CREATE TABLE IF NOT EXISTS ballot_selections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ballot_id UUID NOT NULL REFERENCES anonymous_ballots(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES award_categories(id) ON DELETE CASCADE,
  nominee_id UUID NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  UNIQUE (ballot_id, category_id)
);

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================
ALTER TABLE voting_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE award_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE nominees ENABLE ROW LEVEL SECURITY;
ALTER TABLE voting_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE anonymous_ballots ENABLE ROW LEVEL SECURITY;
ALTER TABLE ballot_selections ENABLE ROW LEVEL SECURITY;

-- Public/Voters can read categories, nominees, and voting_config (never ballots!)
CREATE POLICY "Public read config" ON voting_config FOR SELECT USING (true);
CREATE POLICY "Public read categories" ON award_categories FOR SELECT USING (true);
CREATE POLICY "Public read nominees" ON nominees FOR SELECT USING (true);

-- Ballots & selections are NEVER directly readable by clients; only via server-side
-- service role after voting_config.status = 'closed'.

-- =============================================================================
-- Atomic Anonymous Ballot Submission RPC
-- =============================================================================
CREATE OR REPLACE FUNCTION submit_anonymous_ballot(
  p_participant_id UUID,
  p_selections JSONB -- array of { "category_id": uuid, "nominee_id": uuid }
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_status TEXT;
  v_updated_count INTEGER;
  v_ballot_id UUID;
  v_category_count INTEGER;
  v_item JSONB;
BEGIN
  -- 1. Ensure voting is open
  SELECT status INTO v_status FROM voting_config WHERE id = 1;
  IF v_status IS DISTINCT FROM 'open' THEN
    RAISE EXCEPTION 'VOTING_CLOSED';
  END IF;

  -- 2. Atomically lock participant as completed (prevents duplicate submissions)
  UPDATE participants
  SET voting_status = 'completed',
      completed_at = NOW()
  WHERE id = p_participant_id
    AND voting_status <> 'completed';

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  IF v_updated_count <> 1 THEN
    RAISE EXCEPTION 'ALREADY_VOTED';
  END IF;

  -- 3. Validate all categories are answered
  SELECT COUNT(*) INTO v_category_count FROM award_categories;
  IF jsonb_array_length(p_selections) <> v_category_count THEN
    RAISE EXCEPTION 'INCOMPLETE_BALLOT';
  END IF;

  -- 4. Create completely unlinked anonymous ballot
  INSERT INTO anonymous_ballots DEFAULT VALUES RETURNING id INTO v_ballot_id;

  -- 5. Insert selections (with category/nominee integrity check)
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_selections)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM nominees
      WHERE id = (v_item->>'nominee_id')::UUID
        AND category_id = (v_item->>'category_id')::UUID
    ) THEN
      RAISE EXCEPTION 'INVALID_SELECTION';
    END IF;

    INSERT INTO ballot_selections (ballot_id, category_id, nominee_id)
    VALUES (
      v_ballot_id,
      (v_item->>'category_id')::UUID,
      (v_item->>'nominee_id')::UUID
    );
  END LOOP;

  -- 6. Wipe temporary voting session draft so no correlation remains
  DELETE FROM voting_sessions WHERE participant_id = p_participant_id;

  RETURN jsonb_build_object('success', true, 'sealed_at', NOW());
END;
$$;
