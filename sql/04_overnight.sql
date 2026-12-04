-- Teal Agentic Operations: reset the Hub and run the "overnight" Cortex AI work.
-- Takes about a minute (one AI_COMPLETE call per brief and per example recipient).

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
USE SCHEMA TEAL_OPS.CORE;

CALL RESET_DEMO('all');
CALL GENERATE_BRIEFS();
CALL GENERATE_DRAFTS();
CALL REFRESH_BUNDLES();
