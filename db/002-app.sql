CREATE TABLE programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL,
  summary text NOT NULL,
  policy text NOT NULL,
  scope text[] NOT NULL CHECK (cardinality(scope) BETWEEN 1 AND 30),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
  policy_version integer NOT NULL DEFAULT 1 CHECK (policy_version >= 1),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE program_versions (
  program_id uuid NOT NULL REFERENCES programs(id),
  version integer NOT NULL,
  name text NOT NULL,
  summary text NOT NULL,
  policy text NOT NULL,
  scope text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (program_id, version)
);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL,
  policy_version integer NOT NULL,
  reporter_id uuid NOT NULL REFERENCES users(id),
  assignee_id uuid REFERENCES users(id),
  title text NOT NULL,
  body text NOT NULL,
  asset text NOT NULL,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'in_review', 'needs_info', 'accepted', 'resolved', 'closed', 'duplicate', 'out_of_scope')),
  severity text CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (program_id, policy_version) REFERENCES program_versions(program_id, version)
);
CREATE INDEX reports_reporter_recent ON reports(reporter_id, updated_at DESC, id);
CREATE INDEX reports_recent ON reports(updated_at DESC, id);

CREATE TABLE report_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES reports(id),
  author_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL,
  internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_by_report ON report_comments(report_id, created_at, id);

CREATE TABLE report_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES reports(id),
  author_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  content_type text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/webp')),
  data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 5242880),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attachments_by_report ON report_attachments(report_id, created_at);

CREATE TABLE payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES reports(id),
  amount integer NOT NULL CHECK (amount > 0 AND amount <= 100000000),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'paid', 'rejected')),
  proposed_by uuid NOT NULL REFERENCES users(id),
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  paid_at timestamptz,
  reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status IN ('approved', 'paid')) = (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL)),
  CHECK (reference IS NULL OR status = 'paid')
);
CREATE UNIQUE INDEX one_active_payout_per_report ON payouts(report_id) WHERE status <> 'rejected';
CREATE INDEX payouts_recent ON payouts(updated_at DESC, id);

CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL,
  subject_id uuid NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_subject ON audit_events(subject_id, created_at);
