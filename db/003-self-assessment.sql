ALTER TABLE programs ADD COLUMN reward_schedule jsonb NOT NULL
  DEFAULT '{"info":null,"low":null,"medium":null,"high":null,"critical":null}';
ALTER TABLE program_versions ADD COLUMN reward_schedule jsonb NOT NULL
  DEFAULT '{"info":null,"low":null,"medium":null,"high":null,"critical":null}';

ALTER TABLE reports DROP CONSTRAINT reports_severity_check;
ALTER TABLE reports ADD CONSTRAINT reports_severity_check
  CHECK (severity IN ('info', 'low', 'medium', 'high', 'critical'));
ALTER TABLE reports ADD COLUMN self_score smallint CHECK (self_score BETWEEN 0 AND 100),
  ADD COLUMN self_rationale text CHECK (length(self_rationale) BETWEEN 1 AND 2000),
  ADD CONSTRAINT reports_self_assessment_complete CHECK ((self_score IS NULL) = (self_rationale IS NULL));
