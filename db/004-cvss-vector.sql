ALTER TABLE reports DROP CONSTRAINT reports_self_assessment_complete;
ALTER TABLE reports ADD COLUMN self_vector text CHECK (length(self_vector) BETWEEN 1 AND 100),
  ADD CONSTRAINT reports_self_assessment_valid CHECK (
    self_score IS NOT NULL OR (self_vector IS NULL AND self_rationale IS NULL)
  );
