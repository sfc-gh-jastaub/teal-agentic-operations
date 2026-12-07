-- Teal Agentic Operations: views the app reads, Cortex prompts, and the demo procedures.

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
USE SCHEMA TEAL_OPS.CORE;

-- Everything one business needs for the demo, as one JSON document (one query per page load).
-- Planning numbers come from the model scores (TEAL_OPS.AI.PLAN_OPTIONS / PLAN_LEVELS), KPIs and the
-- trend from the semantic views (REFRESH_KPIS), and "Prepared overnight" from the real pipeline log.
CREATE OR REPLACE VIEW BUNDLE_V AS
WITH
pe AS (SELECT INDUSTRY, SORT, OBJECT_CONSTRUCT(*) AS O FROM PERSONAS),
k  AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SORT) AS A FROM KPIS GROUP BY 1),
t  AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT(
         'DATE', TO_CHAR(DATEADD(day, DAY_OFFSET, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE), 'YYYY-MM-DD'),
         'ACTUAL', ACTUAL, 'BUDGET', BUDGET)) WITHIN GROUP (ORDER BY DAY_OFFSET) AS A
       FROM DAILY_METRIC GROUP BY 1),
si AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SITE_ID) AS A FROM SITES GROUP BY 1),
sc AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY IFF(MODE = 'investigate', 0, 1)) AS A FROM SCENARIOS GROUP BY 1),
lv AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SCENARIO_ID, LEVER_VALUE, DECODE(SEGMENT, 'high', 1, 'medium', 2, 3)) AS A
       FROM TEAL_OPS.AI.PLAN_OPTIONS GROUP BY 1),
nb AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT('SCENARIO_ID', SCENARIO_ID, 'LEVEL', LEVEL, 'ACTION', ACTION, 'RULE_TEXT', RULE_TEXT,
         'UNIT_TEXT', UNIT_TEXT, 'ICON', ICON, 'EFFECT', EFFECT, 'UNIT_COST', UNIT_COST, 'UNITS', 0)) WITHIN GROUP (ORDER BY SCENARIO_ID, LEVEL) AS A
       FROM TEAL_OPS.AI.NBA_POLICY GROUP BY 1),
pl AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT('SCENARIO_ID', SCENARIO_ID, 'LEVER_VALUE', LEVER_VALUE, 'SEGMENT', SEGMENT, 'LEVEL', LEVEL,
         'UNITS', UNITS, 'COST', COST)) AS A FROM TEAL_OPS.AI.PLAN_LEVELS GROUP BY 1),
-- What moves each haze score, from the models' Shapley explanations (13_drivers.sql).
dr AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT('SCENARIO_ID', SCENARIO_ID, 'LEVER', LEVER, 'FEATURE', FEATURE, 'LABEL', LABEL,
         'DETAIL', DETAIL, 'SHARE', SHARE, 'MEAN_SHAP', MEAN_SHAP, 'DIRECTION', DIRECTION, 'SAMPLE_N', SAMPLE_N))
         WITHIN GROUP (ORDER BY SCENARIO_ID, LEVER, SHARE DESC) AS A
       FROM TEAL_OPS.ML.RISK_DRIVERS GROUP BY 1),
mc AS (SELECT LOWER(DECODE(BUSINESS, 'INS', 'insurance', 'AUT', 'automotive', 'energy')) AS INDUSTRY,
         OBJECT_CONSTRUCT('MODEL_NAME', MODEL_NAME, 'MODEL_VERSION', MODEL_VERSION, 'DESCRIPTION', DESCRIPTION, 'HOLDOUT_AUC', HOLDOUT_AUC,
           'AUC_HAZE', AUC_HAZE, 'AUC_FLOOD', AUC_FLOOD, 'TRAIN_ROWS', TRAIN_ROWS, 'TOP_FEATURES', TOP_FEATURES,
           'TRAINED_AT', TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', TRAINED_AT), 'DD Mon YYYY HH24:MI')) AS O
       FROM TEAL_OPS.ML.MODEL_CARDS),
br AS (SELECT INDUSTRY, OBJECT_INSERT(OBJECT_CONSTRUCT(*), 'GENERATED_SGT', TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', GENERATED_AT), 'HH24:MI')) AS O FROM BRIEFS),
bs AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SORT) AS A FROM BRIEF_STATS GROUP BY 1),
sg AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SORT) AS A FROM SIGNALS GROUP BY 1),
ol AS (SELECT INDUSTRY, ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SORT) AS A FROM TEAL_OPS.AI.PIPELINE_LOG_V GROUP BY 1),
ps AS (SELECT ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SORT, HOUR_OFFSET) AS A FROM PSI_FORECAST),
-- The Plan card's forecast tile: the daily outlook and how long past hazes lasted.
po AS (SELECT ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY DAY_OFFSET) AS A FROM PSI_OUTLOOK),
hp AS (SELECT ARRAY_AGG(DAYS) WITHIN GROUP (ORDER BY START_DATE) AS A FROM TEAL_OPS.DATA.HAZE_EPISODES),
fl AS (SELECT ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SORT) AS A FROM FLOOD_WARNINGS)
SELECT pe.INDUSTRY, pe.SORT,
       OBJECT_CONSTRUCT(
         'PERSONA', pe.O, 'KPIS', k.A, 'TREND', t.A, 'SITES', si.A, 'SCENARIOS', sc.A,
         'LEVERS', lv.A, 'NBA', nb.A, 'PLAN_LEVELS', pl.A, 'MODEL', mc.O, 'BRIEF', br.O, 'DRIVERS', dr.A,
         'BRIEF_STATS', bs.A, 'SIGNALS', sg.A, 'OVERNIGHT', ol.A, 'PSI', ps.A, 'OUTLOOK', po.A, 'HAZE_PAST', hp.A, 'FLOODS', fl.A,
         'STACK', OBJECT_CONSTRUCT('SEMANTIC_VIEW', 'TEAL_OPS.AI.' || DECODE(pe.INDUSTRY, 'insurance', 'SV_INSURANCE_OPS', 'automotive', 'SV_AUTOMOTIVE_OPS', 'SV_ENERGY_OPS'),
           'AGENT', 'TEAL_OPS.AI.TEAL_AGENT', 'ADVISOR', 'TEAL_OPS.AI.TEAL_ADVISOR', 'TASK', 'TEAL_OPS.AI.MORNING_RUN',
           'FLOOD_CAMPAIGN_ID', UPPER(LEFT(pe.INDUSTRY, 3)) || '-FLOOD')
       ) AS BUNDLE
FROM pe
LEFT JOIN k  ON k.INDUSTRY  = pe.INDUSTRY
LEFT JOIN t  ON t.INDUSTRY  = pe.INDUSTRY
LEFT JOIN si ON si.INDUSTRY = pe.INDUSTRY
LEFT JOIN sc ON sc.INDUSTRY = pe.INDUSTRY
LEFT JOIN lv ON lv.INDUSTRY = pe.INDUSTRY
LEFT JOIN nb ON nb.INDUSTRY = pe.INDUSTRY
LEFT JOIN pl ON pl.INDUSTRY = pe.INDUSTRY
LEFT JOIN dr ON dr.INDUSTRY = pe.INDUSTRY
LEFT JOIN mc ON mc.INDUSTRY = pe.INDUSTRY
LEFT JOIN br ON br.INDUSTRY = pe.INDUSTRY
LEFT JOIN bs ON bs.INDUSTRY = pe.INDUSTRY
LEFT JOIN sg ON sg.INDUSTRY = pe.INDUSTRY
LEFT JOIN ol ON ol.INDUSTRY = pe.INDUSTRY
CROSS JOIN ps
CROSS JOIN po
CROSS JOIN hp
CROSS JOIN fl;

-- Prompt for the morning brief: three short bullet points, one row per business.
CREATE OR REPLACE VIEW BRIEF_PROMPTS_V AS
SELECT p.INDUSTRY,
  'You are the overnight analyst for ' || p.PERSONA_NAME || ', ' || p.PERSONA_TITLE || ' at ' || p.BRAND
  || ' in Singapore (' || p.SCOPE_LINE || '). '
  || 'Write the top of today''s morning brief as exactly 3 bullet points for a busy executive: one per line, each '
  || 'starting with "- ", each under 22 words, plain English, no greeting, no headings, no other markdown. '
  || 'Bullet 1: how the business is doing, citing two of the numbers below. '
  || 'Bullet 2: the haze risk and why it needs their judgement today. '
  || 'Bullet 3: the flash-flood plan the agent has already prepared, which only needs their approval. '
  || 'Use S$ and British spelling. Use only the facts given here. '
  || 'KPIs: ' || k.T || '. Overnight numbers: ' || bs.T || '. Signals: ' || sg.T || ' Decisions: ' || sc.T AS PROMPT
FROM PERSONAS p
JOIN (SELECT INDUSTRY, LISTAGG(LABEL || ' ' || VALUE_TEXT || ' (' || DELTA_TEXT || ' ' || COMPARE_TEXT || ')', '; ')
             WITHIN GROUP (ORDER BY SORT) AS T FROM KPIS GROUP BY 1) k ON k.INDUSTRY = p.INDUSTRY
JOIN (SELECT INDUSTRY, LISTAGG(LABEL || ' ' || VALUE_TEXT || ' (' || SUB_TEXT || ')', '; ')
             WITHIN GROUP (ORDER BY SORT) AS T FROM BRIEF_STATS GROUP BY 1) bs ON bs.INDUSTRY = p.INDUSTRY
JOIN (SELECT INDUSTRY, LISTAGG(TEXT, ' ') WITHIN GROUP (ORDER BY SORT) AS T FROM SIGNALS GROUP BY 1) sg ON sg.INDUSTRY = p.INDUSTRY
JOIN (SELECT INDUSTRY, LISTAGG(SHORT_TITLE || ' (' || BRIEF_KICKER || '): ' || BRIEF_REASON || ' ' || RULE_LINE || '.', ' ')
             WITHIN GROUP (ORDER BY IFF(MODE = 'investigate', 0, 1)) AS T FROM SCENARIOS GROUP BY 1) sc ON sc.INDUSTRY = p.INDUSTRY;

-- Prompt for one personalised message, one row per example recipient.
CREATE OR REPLACE VIEW DRAFT_PROMPTS_V AS
SELECT r.INDUSTRY, r.SCENARIO_ID, r.RECIPIENT_ID,
  'You write short, warm and specific messages for ' || s.SENDER || ', part of Teal Enterprises in Singapore. '
  || 'Write one ' || r.CHANNEL || ' message to ' || r.DISPLAY_NAME || ' (' || r.ROLE_LABEL || '). '
  || 'Situation: ' || s.TRIGGER_TEXT || ' Likely effect: ' || s.EFFECT_TEXT || ' '
  || 'About the recipient: ' || r.FACTS || '. '
  || 'Cover exactly these actions, in this order, each on its own line starting with "- ": ' || REPLACE(r.ACTIONS, ' | ', '; ') || '. '
  || CASE
       WHEN r.CHANNEL IN ('SMS', 'Push') THEN 'Keep the body under 55 words. '
       WHEN r.CHANNEL IN ('Task list', 'Store plan', 'Delivery plan', 'Site checklist')
         THEN 'This is an internal instruction to a site manager: direct, with clear times, under 90 words. '
       ELSE 'Keep the body under 110 words. '
     END
  || 'Open with one sentence that says why they are getting this, using what we know about them. '
  || 'Address them as ' || r.FIRST_NAME || '. End with one short practical line and sign off as ' || s.SENDER || '. '
  || 'Plain text only: no markdown, no bold, no emoji. Do not invent prices, phone numbers, URLs or extra offers; '
  || 'keep placeholders such as [Book a slot] or [Confirm] exactly as written. Use British spelling. '
  || 'Return JSON with a subject (under 70 characters) and a body.' AS PROMPT
FROM RECIPIENTS r
JOIN SCENARIOS s ON s.INDUSTRY = r.INDUSTRY AND s.SCENARIO_ID = r.SCENARIO_ID;

-- Grounding for "Ask about your business", one row per business. The question is appended at query time.
CREATE OR REPLACE VIEW ASK_CONTEXT_V AS
SELECT p.INDUSTRY,
  'You are Teal Advisor, the analyst for ' || p.PERSONA_NAME || ', ' || p.PERSONA_TITLE || ' at ' || p.BRAND
  || ' in Singapore (' || p.SCOPE_LINE || '). Answer the question in at most 3 short sentences of plain text, '
  || 'using only the facts below. Quote numbers exactly. If the facts do not cover it, say so in one sentence. '
  || 'FACTS. KPIs: ' || k.T || '. Overnight: ' || bs.T || '. Signals: ' || sg.T
  || ' Scenarios: ' || sc.T || ' Planning numbers: ' || lv.T || '. Live and pending campaigns: ' || NVL(c.T, 'none') || '.' AS CONTEXT
FROM PERSONAS p
JOIN (SELECT INDUSTRY, LISTAGG(LABEL || ' ' || VALUE_TEXT || ' (' || DELTA_TEXT || ' ' || COMPARE_TEXT || '; ' || SUB_TEXT || ')', '; ')
             WITHIN GROUP (ORDER BY SORT) AS T FROM KPIS GROUP BY 1) k ON k.INDUSTRY = p.INDUSTRY
JOIN (SELECT INDUSTRY, LISTAGG(LABEL || ' ' || VALUE_TEXT || ' (' || SUB_TEXT || ')', '; ')
             WITHIN GROUP (ORDER BY SORT) AS T FROM BRIEF_STATS GROUP BY 1) bs ON bs.INDUSTRY = p.INDUSTRY
JOIN (SELECT INDUSTRY, LISTAGG(SOURCE || ': ' || TEXT, ' ') WITHIN GROUP (ORDER BY SORT) AS T FROM SIGNALS GROUP BY 1) sg ON sg.INDUSTRY = p.INDUSTRY
JOIN (SELECT INDUSTRY, LISTAGG(TITLE || '. Trigger: ' || TRIGGER_TEXT || ' Effect: ' || EFFECT_TEXT || ' Impact: ' || IMPACT_TEXT, ' ')
             WITHIN GROUP (ORDER BY MODE DESC) AS T FROM SCENARIOS GROUP BY 1) sc ON sc.INDUSTRY = p.INDUSTRY
JOIN (SELECT l.INDUSTRY, LISTAGG(s.SHORT_TITLE || ', ' || l.LEVER_LABEL || ', ' || l.SEGMENT_LABEL || ': ' || l.UNITS || ' ' || s.UNIT_NOUN || ', '
               || l.EVENTS_BEFORE || ' ' || s.EVENT_NOUN || ', S$' || l.EXPOSURE_BEFORE || ' ' || LOWER(s.COST_LABEL), '; ')
             WITHIN GROUP (ORDER BY l.SCENARIO_ID, l.LEVER_VALUE) AS T
      FROM TEAL_OPS.AI.PLAN_OPTIONS l JOIN SCENARIOS s ON s.INDUSTRY = l.INDUSTRY AND s.SCENARIO_ID = l.SCENARIO_ID
      GROUP BY 1) lv ON lv.INDUSTRY = p.INDUSTRY
LEFT JOIN (SELECT INDUSTRY, LISTAGG(NAME || ' (' || STATUS || ', expected S$' || EXPECTED_VALUE || ')', '; ') AS T
           FROM CAMPAIGNS WHERE STATUS IN ('LIVE', 'AWAITING_APPROVAL') GROUP BY 1) c ON c.INDUSTRY = p.INDUSTRY;

-- BUNDLE_V takes ~2 s to compile, so the app reads a materialised copy. Refreshed after the
-- overnight AI work and after a live redraft; the app falls back to the view when it is stale.
CREATE TABLE IF NOT EXISTS BUNDLE_CACHE (INDUSTRY STRING, BUNDLE VARIANT, CACHED_ON DATE, CACHED_AT TIMESTAMP_LTZ);

CREATE OR REPLACE PROCEDURE REFRESH_BUNDLES()
RETURNS STRING
LANGUAGE SQL
AS
$$
BEGIN
  CREATE OR REPLACE TEMPORARY TABLE BUNDLE_NEW AS
    SELECT INDUSTRY, BUNDLE, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE AS CACHED_ON,
           CURRENT_TIMESTAMP() AS CACHED_AT
    FROM BUNDLE_V;
  DELETE FROM BUNDLE_CACHE;
  INSERT INTO BUNDLE_CACHE SELECT * FROM BUNDLE_NEW;
  RETURN 'Bundles cached';
END;
$$;

-- Restore the Hub to its starting state for one business ('all' or NULL for every business).
-- Agent campaigns come back as the Teal Agent's latest real proposal (its run, trace and drafts),
-- so a reset is instant and never re-runs the agent. "Watch it run live" makes a new proposal.
CREATE OR REPLACE PROCEDURE RESET_DEMO(P_INDUSTRY STRING)
RETURNS STRING
LANGUAGE SQL
AS
$$
DECLARE
  today DATE DEFAULT CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE;
BEGIN
  DELETE FROM CAMPAIGNS WHERE :P_INDUSTRY IS NULL OR :P_INDUSTRY = 'all' OR INDUSTRY = :P_INDUSTRY;
  INSERT INTO CAMPAIGNS
  SELECT CAMPAIGN_ID, INDUSTRY, SCENARIO_ID, NAME, TRIGGER_TEXT, ORIGIN, STATUS, COHORT_TEXT, REACHED, REACHED_NOUN,
         ENGAGEMENT_PCT, EXPECTED_VALUE, VALUE_TO_DATE, ACTUAL_VALUE, EXPECTED_IMPACT, ACTUAL_IMPACT, OUTCOME,
         IFF(STATUS = 'AWAITING_APPROVAL', NULL, DATEADD(day, -STARTED_DAYS_AGO, :today)),
         IFF(ENDED_DAYS_AGO IS NULL, NULL, DATEADD(day, -ENDED_DAYS_AGO, :today)),
         PREPARED_TIME, NULL, CURRENT_TIMESTAMP(), NULL
  FROM CAMPAIGNS_SEED
  WHERE :P_INDUSTRY IS NULL OR :P_INDUSTRY = 'all' OR INDUSTRY = :P_INDUSTRY;

  CREATE OR REPLACE TEMPORARY TABLE _LATEST AS
    SELECT RUN_ID, PROPOSAL AS P FROM AGENT_RUNS
    WHERE ORIGIN = 'Teal Agent' AND PROPOSAL IS NOT NULL
      AND (:P_INDUSTRY IS NULL OR :P_INDUSTRY = 'all' OR INDUSTRY = :P_INDUSTRY)
    QUALIFY ROW_NUMBER() OVER (PARTITION BY CAMPAIGN_ID ORDER BY FINISHED_AT DESC) = 1;
  UPDATE CAMPAIGNS c SET NAME = l.P:NAME, TRIGGER_TEXT = l.P:TRIGGER_TEXT, STATUS = 'AWAITING_APPROVAL', COHORT_TEXT = l.P:COHORT_TEXT,
      REACHED = l.P:REACHED, REACHED_NOUN = l.P:REACHED_NOUN, EXPECTED_VALUE = l.P:EXPECTED_VALUE, EXPECTED_IMPACT = l.P:EXPECTED_IMPACT,
      PREPARED_TIME = l.P:PREPARED_TIME, RUN_ID = l.RUN_ID, VALUE_TO_DATE = NULL, ENGAGEMENT_PCT = NULL, STARTED_ON = NULL, APPROVED_BY = NULL
    FROM _LATEST l WHERE c.CAMPAIGN_ID = l.P:CAMPAIGN_ID::STRING;
  UPDATE AGENT_RUNS SET STATUS = 'awaiting_approval' WHERE STATUS = 'sent' AND RUN_ID IN (SELECT RUN_ID FROM _LATEST);
  RETURN 'Reset ' || NVL(:P_INDUSTRY, 'all');
END;
$$;

-- "Overnight" AI work: the morning brief narrative for each business.
CREATE OR REPLACE PROCEDURE GENERATE_BRIEFS()
RETURNS STRING
LANGUAGE SQL
AS
$$
DECLARE
  n INT;
BEGIN
  CREATE OR REPLACE TEMPORARY TABLE BRIEFS_NEW AS
    SELECT INDUSTRY, TRIM(AI_COMPLETE('claude-sonnet-4-5', PROMPT, {'temperature': 0.2})) AS NARRATIVE
    FROM BRIEF_PROMPTS_V;
  DELETE FROM BRIEFS;
  INSERT INTO BRIEFS SELECT INDUSTRY, NARRATIVE, 'claude-sonnet-4-5', NULL, CURRENT_TIMESTAMP() FROM BRIEFS_NEW;
  SELECT COUNT(*) INTO :n FROM BRIEFS;
  RETURN 'Briefs written: ' || n;
END;
$$;

-- "Overnight" AI work: one personalised draft per example recipient.
CREATE OR REPLACE PROCEDURE GENERATE_DRAFTS()
RETURNS STRING
LANGUAGE SQL
AS
$$
DECLARE
  n INT;
BEGIN
  CREATE OR REPLACE TEMPORARY TABLE DRAFTS_NEW AS
    SELECT INDUSTRY, SCENARIO_ID, RECIPIENT_ID,
           AI_COMPLETE(
             model => 'claude-sonnet-4-5',
             prompt => PROMPT,
             model_parameters => {'temperature': 0.3},
             response_format => {'type': 'json', 'schema': {'type': 'object',
               'properties': {'subject': {'type': 'string'}, 'body': {'type': 'string'}},
               'required': ['subject', 'body']}}
           ) AS R
    FROM DRAFT_PROMPTS_V;
  DELETE FROM MESSAGE_DRAFTS;
  INSERT INTO MESSAGE_DRAFTS
    SELECT INDUSTRY, SCENARIO_ID, RECIPIENT_ID, R:subject::STRING, R:body::STRING, 'claude-sonnet-4-5', NULL, CURRENT_TIMESTAMP()
    FROM DRAFTS_NEW;
  SELECT COUNT(*) INTO :n FROM MESSAGE_DRAFTS;
  RETURN 'Drafts written: ' || n;
END;
$$;
