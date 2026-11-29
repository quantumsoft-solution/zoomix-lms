-- Dev/test only. Production creates these roles via the infra secret manager (ops/DEPLOY.md).
-- App role: no superuser, no BYPASSRLS → Row-Level Security always applies (docs/15 §4).
CREATE ROLE zoomix_app LOGIN PASSWORD 'zoomix_app' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE DATABASE zoomix_test OWNER zoomix;
CREATE DATABASE zoomix_restore OWNER zoomix;
GRANT CONNECT ON DATABASE zoomix, zoomix_test, zoomix_restore TO zoomix_app;
