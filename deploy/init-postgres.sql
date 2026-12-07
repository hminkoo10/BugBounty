\getenv migrator_password BUGBOUNTY_MIGRATOR_PASSWORD
\getenv app_password BUGBOUNTY_APP_PASSWORD

CREATE ROLE bugbounty_migrate LOGIN PASSWORD :'migrator_password';
CREATE ROLE bugbounty_app LOGIN PASSWORD :'app_password';

ALTER DATABASE bugbounty OWNER TO bugbounty_migrate;
REVOKE CONNECT ON DATABASE bugbounty FROM PUBLIC;
GRANT CONNECT ON DATABASE bugbounty TO bugbounty_app;

ALTER SCHEMA public OWNER TO bugbounty_migrate;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO bugbounty_app;

ALTER DEFAULT PRIVILEGES FOR ROLE bugbounty_migrate IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO bugbounty_app;
ALTER DEFAULT PRIVILEGES FOR ROLE bugbounty_migrate IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO bugbounty_app;
