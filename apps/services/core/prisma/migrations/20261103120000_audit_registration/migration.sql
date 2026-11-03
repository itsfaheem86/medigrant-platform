-- Hospital sign-up runs in the 'registration' context and creates the first subscription. The trigger writes its
-- audit row in that same context, so the audit insert policy must allow it, for that hospital only.
CREATE POLICY subscription_history_registration_insert ON audit.subscription_history FOR INSERT
  WITH CHECK (app_role() = 'registration' AND "hospitalId" = app_hospital_id());
