-- Multi-tenancy & least privilege (docs/15 §4, docs/12 §5, DECISIONS D27/D28)

-- 1) AuditLog is append-only even for buggy code paths.
CREATE OR REPLACE FUNCTION zmx_audit_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_no_update ON "AuditLog";
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION zmx_audit_append_only();
DROP TRIGGER IF EXISTS platform_audit_log_no_update ON "PlatformAuditLog";
CREATE TRIGGER platform_audit_log_no_update BEFORE UPDATE OR DELETE ON "PlatformAuditLog"
  FOR EACH ROW EXECUTE FUNCTION zmx_audit_append_only();

-- 2) Idempotent tenancy applier: every table with an "academyId" column gets
--    FK → Academy, RLS enabled + forced, tenant_isolation policy, DML grants for the app role.
--    Every future migration that adds a tenant table must end with: SELECT zmx_apply_tenancy();
CREATE OR REPLACE FUNCTION zmx_apply_tenancy() RETURNS void AS $$
DECLARE
  t record;
  has_app boolean := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zoomix_app');
BEGIN
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_name = c.table_name AND tb.table_schema = c.table_schema
    WHERE c.table_schema = current_schema() AND c.column_name = 'academyId' AND tb.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('PlatformAuditLog', 'ImpersonationGrant', 'MaintenanceWindow')
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t.table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t.table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING ("academyId" = current_setting(''app.current_academy'', true)) '
      || 'WITH CHECK ("academyId" = current_setting(''app.current_academy'', true))', t.table_name);
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = t.table_name || '_academyId_tenant_fkey'
    ) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY ("academyId") REFERENCES "Academy"(id) ON DELETE RESTRICT ON UPDATE CASCADE',
        t.table_name, t.table_name || '_academyId_tenant_fkey');
    END IF;
    IF has_app THEN
      IF t.table_name = 'AuditLog' THEN
        EXECUTE format('GRANT SELECT, INSERT ON %I TO zoomix_app', t.table_name);
        EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON %I FROM zoomix_app', t.table_name);
      ELSE
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO zoomix_app', t.table_name);
      END IF;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;

-- 3) Platform tables (no RLS): app role needs DML for the platform console & rate limiter.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'zoomix_app') THEN
    GRANT USAGE ON SCHEMA public TO zoomix_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "Academy", "PlatformUser", "PlatformSession", "ImpersonationGrant",
      "MaintenanceWindow", "RateLimitHit" TO zoomix_app;
    GRANT SELECT, INSERT ON "PlatformAuditLog" TO zoomix_app;
  END IF;
END $$;

SELECT zmx_apply_tenancy();
