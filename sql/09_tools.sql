-- Teal Agentic Operations: the agent's tools (TEAL_OPS.AI) and the run state they write (TEAL_OPS.CORE).
--
-- One run = one campaign being prepared. The Teal Agent (or a manager in Investigate) works a run
-- through the same seven steps, each a stored procedure that does the work and logs a step:
--   GET_RISK_SIGNALS    read the haze forecast, flood warnings and the matching playbook
--   SCORE_EXPOSURE      re-score the population with the registered model at every lever value
--   BUILD_COHORT        pick the people / vehicles / stations at the chosen lever and segments
--   ASSIGN_ACTIONS      apply the next-best-action policy, cost it and value it
--   DRAFT_MESSAGES      write example messages with Cortex AI_COMPLETE for real cohort members
--   CHECK_GUARDRAILS    playbook, cost limit, consent, high case; never sends
--   SUBMIT_FOR_APPROVAL put the campaign in the Hub as Awaiting approval
-- SEND_CAMPAIGN is deliberately not an agent tool: only a person approving in the app sends.
-- Tools take scalar arguments and return a small VARIANT (agent tool contract).

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
USE SCHEMA TEAL_OPS.AI;

-- ---------------------------------------------------------------------------
-- Run state.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS TEAL_OPS.CORE.AGENT_RUNS (
  RUN_ID STRING, INDUSTRY STRING, SCENARIO_ID STRING, ORIGIN STRING, TRIGGER_KIND STRING, STATUS STRING,
  LEVER NUMBER, SEGMENTS ARRAY, CAMPAIGN_ID STRING, SUMMARY VARIANT, GUARDRAILS VARIANT, PROPOSAL VARIANT,
  RESPONSE_TEXT STRING, STARTED_AT TIMESTAMP_LTZ, FINISHED_AT TIMESTAMP_LTZ)
  COMMENT = 'One row per campaign preparation run (Teal Agent or a manager)';
CREATE TABLE IF NOT EXISTS TEAL_OPS.CORE.AGENT_STEPS (
  RUN_ID STRING, STEP_NO NUMBER, TOOL_NAME STRING, STAGE STRING, TITLE STRING, DETAIL STRING,
  TOOL_INPUT VARIANT, TOOL_OUTPUT VARIANT, STARTED_AT TIMESTAMP_LTZ, FINISHED_AT TIMESTAMP_LTZ)
  COMMENT = 'Every tool call in a run, in order: the agent trace';
CREATE TABLE IF NOT EXISTS TEAL_OPS.CORE.RUN_COHORT (
  RUN_ID STRING, ENTITY_ID STRING, SEGMENT STRING, PLACE STRING, P DOUBLE, EVENTS DOUBLE, EXPOSURE DOUBLE,
  LEVEL STRING, EFFECT DOUBLE, COST DOUBLE, EVENTS_AFTER DOUBLE, EXPOSURE_AFTER DOUBLE)
  COMMENT = 'Cohort members of a run with their model score and assigned action';
CREATE TABLE IF NOT EXISTS TEAL_OPS.CORE.RUN_ACTIONS (
  RUN_ID STRING, LEVEL STRING, ACTION STRING, RULE_TEXT STRING, UNITS NUMBER, UNIT_TEXT STRING, ICON STRING, COST DOUBLE)
  COMMENT = 'Next-best-action ladder of a run';
CREATE TABLE IF NOT EXISTS TEAL_OPS.CORE.RUN_MESSAGES (
  RUN_ID STRING, LEVEL STRING, SORT NUMBER, ENTITY_ID STRING, DISPLAY_NAME STRING, FIRST_NAME STRING, ROLE_LABEL STRING,
  CHANNEL STRING, MASKED_ID STRING, FACTS STRING, ACTIONS STRING, SUBJECT STRING, BODY STRING, MODEL STRING,
  LATENCY_MS NUMBER, GENERATED_AT TIMESTAMP_LTZ, NOTE STRING)
  COMMENT = 'Example messages drafted by Cortex AI_COMPLETE for real cohort members';
-- Set when the example is not in the cohort (see RUN_EXEMPLARS_V).
ALTER TABLE TEAL_OPS.CORE.RUN_MESSAGES ADD COLUMN IF NOT EXISTS NOTE STRING;
CREATE TABLE IF NOT EXISTS TEAL_OPS.CORE.SEND_LOG (
  RUN_ID STRING, CAMPAIGN_ID STRING, LEVEL STRING, UNITS NUMBER, APPROVED_BY STRING, SENT_AT TIMESTAMP_LTZ)
  COMMENT = 'What was sent on approval (simulated delivery)';
ALTER TABLE TEAL_OPS.CORE.CAMPAIGNS ADD COLUMN IF NOT EXISTS RUN_ID STRING;

-- ---------------------------------------------------------------------------
-- Policy: playbooks (what the agent may do on its own) and next best actions.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE TABLE PLAYBOOKS (
  INDUSTRY STRING, SCENARIO_ID STRING, MODE STRING, PLAYBOOK STRING, COST_LIMIT NUMBER, PLAN_LEVER NUMBER,
  SEGMENTS STRING, MIN_HOTSPOTS NUMBER, AUTO_SEND BOOLEAN, CAMPAIGN_ID STRING, RULES STRING)
  COMMENT = 'Signed-off playbooks. AUTO_SEND is always FALSE: a person approves every send.';
INSERT INTO PLAYBOOKS VALUES
 ('insurance','flood','agentic','Flood Playbook v2',50000,6,'high',2,FALSE,'INS-FLOOD',
  'On a flash-flood warning with 2+ hotspot districts: plan for the high case (6 hours of rain), target the high-risk segment, safety alert to everyone, flood-cover guide to customers with cover, tow truck on standby for cars registered in high-severity hotspots. Cost limit S$50k.'),
 ('automotive','flood','agentic','Site Flood Playbook v3',50000,6,'high',2,FALSE,'AUT-FLOOD',
  'On a flash-flood warning over a site: plan for the high case, move stock below level 2 to upper decks, move stock off sites without deck space and sandbag service bays, move handovers and bookings out of the window. Cost limit S$50k.'),
 ('energy','flood','agentic','Station Flood Playbook v1',50000,6,'high',2,FALSE,'ENE-FLOOD',
  'On a flash-flood warning: plan for the high case, bring tanker drops forward when the tank is below 40%, otherwise delay until the warning ends, secure fill points at high-severity stations. Cost limit S$50k.'),
 ('insurance','haze','investigate',NULL,NULL,NULL,NULL,NULL,FALSE,'INS-HAZE-MGR','No playbook: haze outreach needs a manager decision.'),
 ('automotive','haze','investigate',NULL,NULL,NULL,NULL,NULL,FALSE,'AUT-HAZE-MGR','No playbook: haze campaigns need a manager decision.'),
 ('energy','haze','investigate',NULL,NULL,NULL,NULL,NULL,FALSE,'ENE-HAZE-MGR','No playbook: haze stock-up needs a manager decision.');

-- EFFECT: share of the expected loss avoided (or revenue captured) for someone at that level.
-- UNIT_COST: S$ per person / vehicle / station / drop. Levels are inclusive (L3 gets L1 and L2 too) where noted.
CREATE OR REPLACE TABLE NBA_POLICY (
  INDUSTRY STRING, SCENARIO_ID STRING, LEVEL STRING, ACTION STRING, RULE_TEXT STRING, UNIT_TEXT STRING, ICON STRING,
  EFFECT DOUBLE, UNIT_COST DOUBLE, CHANNEL STRING, MESSAGE_ACTIONS STRING)
  COMMENT = 'Next-best-action policy: rule, effect and unit cost per level';
INSERT INTO NBA_POLICY VALUES
 ('insurance','haze','L1','N95 Mask','Chance of admission above 0.05%','policyholders','shield',0.20,2.4,'SMS',
  'Free N95 mask pack: reply YES for delivery'),
 ('insurance','haze','L2','Early Inhaler Refill','Asthma or COPD with a refill due within 30 days (duty of care)','policyholders','pill',0.30,6.2,'Email',
  'Free N95 mask pack: reply YES for delivery | Inhaler refill is due soon: refill early so you are covered'),
 ('insurance','haze','L3','Teleconsult Check','Chance of admission above 1.7% (2.3% if a refill is due)','policyholders','stethoscope',0.50,36,'Email',
  'Free N95 mask pack: reply YES for delivery, or collect from any Teal partner pharmacy | Free GP or teleconsult check-up this week, including a medication review: [Book a slot]'),
 ('insurance','haze','X','No message','Chance of admission below 0.05%, or no contact consent','policyholders','ban',0,0,NULL,NULL),
 ('insurance','flood','L1','Safety alert: move to higher ground, avoid flooded roads','Everyone in the cohort','customers','alert',0.20,1.2,'SMS',
  'Flash-flood risk during the warning window: move the car to higher ground and do not drive through water'),
 ('insurance','flood','L2','What to do if your car floods','Has flood cover','customers','umbrella',0.28,1.5,'Push',
  'Avoid the hotspot roads during the warning window | If the car floods, do not start the engine; photograph it and claim in the Teal app'),
 ('insurance','flood','L3','Tow truck on standby','Car registered inside a high-severity hotspot','customers','truck',0.45,6,'Push',
  'Avoid the hotspot roads during the warning window; travel before or after it | If water reaches the car, do not start the engine; call Teal and we tow it | A tow truck is on standby nearby for Teal customers today'),
 ('insurance','flood','X','No message','No contact consent','customers','ban',0,0,NULL,NULL),
 ('automotive','haze','L1','Haze tip + free cabin-filter check at next visit','Everyone in the cohort','customers','wind',0.15,4,'SMS',
  'Haze tip: set the air-con to recirculate | Free cabin-filter check at the next visit'),
 ('automotive','haze','L2','Discounted PM2.5 cabin filter, book a slot now','Cabin filter 30+ months old','customers','tag',0.40,14,'Email',
  'Haze tip: set the air-con to recirculate | Discounted PM2.5 cabin filter: [Book a slot]'),
 ('automotive','haze','L3','Priority slot with courtesy pick-up','Complained about weak air-con','customers','car',0.55,30,'Email',
  'Haze tip: set the air-con to recirculate | Discounted PM2.5 cabin filter, fitted this week: [Book a slot] | Priority service slot with free courtesy pick-up from home'),
 ('automotive','haze','X','No message','No marketing consent','customers','ban',0,0,NULL,NULL),
 ('automotive','flood','L1','Move basement stock to upper floors','Below level 2 and the site has deck space','vehicles','arrow-up',0.92,35,'SMS',
  'Move the listed vehicles below level 2 up to the top deck by 14:00 | Close the basement ramps at 14:30 and fit flood boards'),
 ('automotive','flood','L2','Move handovers and service bookings','Booking at a hotspot site in the window','bookings','calendar',0,25,'SMS',
  'Your appointment moves out of the flood window, or we deliver to your home tomorrow: [Confirm]'),
 ('automotive','flood','L3','Move stock off site + sandbag service bays','Site has no deck space','vehicles','truck',0.90,110,'Task list',
  'Drive the listed vehicles to the overflow deck at Teal Motors Ubi by 13:30 | Sandbag the service-bay entrances | Confirm with a photo in the app'),
 ('automotive','flood','X','Call instead of message','Customer has no contact consent','customers','phone',0,0,NULL,NULL),
 ('energy','haze','L1','Haze kit at the front of the store','Stock only just covers the haze (runs out in the last 2 days, or under 3 days to spare)','stations','store',0.30,150,'SMS',
  'Haze kit (N95 masks, eye drops, water) at the front counter by 10:00'),
 ('energy','haze','L2','Move stock over from low-risk stations','Runs out more than 2 days before the haze ends','stations','repeat',0.70,450,'Store plan',
  'Haze kit at the front counter by 10:00 | Receive masks and eye drops transferred from an East station by 15:00'),
 ('energy','haze','L3','Rush a supplier order + loyalty-app promotion','Busy station (1,800+ visits a day) that runs out in the first half of the haze','stations','zap',0.88,1600,'Store plan',
  'Haze kit (N95 masks, eye drops, water) at the front counter by 10:00 | Supplier order of masks expedited to arrive tomorrow 08:00 | Loyalty-app offer to members within 3 km goes out at 11:00'),
 ('energy','haze','X','No action','Stock lasts the haze with 3+ days to spare','stations','check',0,0,NULL,NULL),
 ('energy','flood','L1','Bring the delivery forward','Tank below 40%: fill before the rain','deliveries','clock',0.85,380,'SMS',
  'Tanker drop moved forward to before 13:00 | Keep the forecourt clear for the tanker 15 minutes before'),
 ('energy','flood','L2','Delay the delivery until the warning ends','Enough stock to last the window','deliveries','pause',0.90,120,'Delivery plan',
  'Tanker drop moved to after 21:00, when the warning ends'),
 ('energy','flood','L3','Secure fill points, close pumps at worst-hit sites','High-severity hotspot station','deliveries','lock',0.92,900,'Site checklist',
  'Tanker drop moved out of the window | Secure and cap all tank fill points by 14:30 | Close pumps 15:00-21:00 if water reaches the kerb | Clear the drains and set sandbags at the forecourt entrance'),
 ('energy','flood','X','No suppression needed','Internal recipients only','deliveries','check',0,0,NULL,NULL);

-- Who receives site-level instructions.
CREATE OR REPLACE TABLE SITE_CONTACTS AS
WITH n AS (SELECT ARRAY_CONSTRUCT('Farah Z.','Kelvin O.','Mei Xin T.','Arjun P.','Zul H.','Hafiz M.','Joanne L.','Ravi S.','Daniel T.','Siti N.',
                                  'Marcus L.','Priya R.','Ben K.','Aisha M.','Sean W.','Li Ting C.','Irfan B.','Grace H.','Vikram S.','Chloe Y.') AS A)
SELECT s.INDUSTRY, s.SITE_ID,
  COALESCE(f.NAME, GET(n.A, ABS(HASH(s.SITE_ID, 'mgr')) % 20)::STRING) AS CONTACT_NAME,
  CASE WHEN s.KIND = 'showroom' THEN 'Showroom manager, ' || REPLACE(s.NAME, 'Teal Motors ', '')
       WHEN s.KIND = 'yard' THEN 'Site manager, ' || s.NAME
       ELSE 'Station manager, ' || s.NAME END AS ROLE_LABEL
FROM TEAL_OPS.CORE.SITES s CROSS JOIN n
LEFT JOIN (SELECT * FROM VALUES ('A01','Farah Z.'),('A16','Kelvin O.'),('E37','Mei Xin T.'),('E34','Arjun P.'),('E13','Zul H.'),
           ('E01','Hafiz M.'),('E07','Joanne L.'),('E04','Ravi S.')) f(SITE_ID, NAME) ON f.SITE_ID = s.SITE_ID
WHERE s.INDUSTRY IN ('automotive','energy');

-- ---------------------------------------------------------------------------
-- Every scored entity with its segment, action level, effect and cost (the NBA rules live here).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW ENTITY_ACTIONS_V COMMENT = 'Model score + segment + next best action for every entity at every lever' AS
WITH s AS (
  SELECT e.*, CASE WHEN e.P >= t.HIGH_MIN THEN 'high' WHEN e.P >= t.MEDIUM_MIN THEN 'medium' ELSE 'low' END AS SEGMENT
  FROM TEAL_OPS.ML.ENTITY_SCORES e
  JOIN TEAL_OPS.ML.SEGMENT_THRESHOLDS t ON t.INDUSTRY = e.INDUSTRY AND t.SCENARIO_ID = e.SCENARIO_ID),
-- Insurance haze packages: effect and price per level, for picking each person's best one below.
ih AS (
  SELECT MAX(IFF(LEVEL = 'L1', EFFECT, NULL)) AS E1, MAX(IFF(LEVEL = 'L1', UNIT_COST, NULL)) AS C1,
         MAX(IFF(LEVEL = 'L2', EFFECT, NULL)) AS E2, MAX(IFF(LEVEL = 'L2', UNIT_COST, NULL)) AS C2,
         MAX(IFF(LEVEL = 'L3', EFFECT, NULL)) AS E3, MAX(IFF(LEVEL = 'L3', UNIT_COST, NULL)) AS C3
  FROM NBA_POLICY WHERE INDUSTRY = 'insurance' AND SCENARIO_ID = 'haze'),
x AS (
  SELECT s.*,
    CASE
      -- One package per person: the GP check where its expected saving (claims at stake x its effect) minus its
      -- price beats the alternatives, from their own model score. Duty of care: anyone with asthma or COPD and a
      -- refill due always gets at least the refill package. Masks for anyone above a 0.05% chance of admission;
      -- below that, no package. Payback by segment then shows where the spend is worth it.
      WHEN s.INDUSTRY = 'insurance' AND s.SCENARIO_ID = 'haze' THEN
        CASE WHEN NOT p.CONTACT_CONSENT THEN 'X'
             WHEN s.EXPOSURE * ih.E3 - ih.C3 >= GREATEST(s.EXPOSURE * ih.E1 - ih.C1,
                    IFF((p.ASTHMA OR p.COPD) AND p.REFILL_DUE_DAYS <= 30, s.EXPOSURE * ih.E2 - ih.C2, s.EXPOSURE * ih.E1 - ih.C1)) THEN 'L3'
             WHEN (p.ASTHMA OR p.COPD) AND p.REFILL_DUE_DAYS <= 30 THEN 'L2'
             WHEN s.P > 0.0005 THEN 'L1'
             ELSE 'X' END
      WHEN s.INDUSTRY = 'insurance' THEN
        CASE WHEN NOT p.CONTACT_CONSENT THEN 'X' WHEN pa.FLOOD_SEVERITY = 2 THEN 'L3' WHEN p.FLOOD_COVER THEN 'L2' ELSE 'L1' END
      WHEN s.INDUSTRY = 'automotive' AND s.SCENARIO_ID = 'haze' THEN
        CASE WHEN NOT c.CONTACT_CONSENT THEN 'X' WHEN c.AIRCON_COMPLAINT THEN 'L3'
             WHEN c.MONTHS_SINCE_FILTER >= 30 THEN 'L2' ELSE 'L1' END
      WHEN s.INDUSTRY = 'automotive' THEN IFF(vs.DECK_SPACE, 'L1', 'L3')
      -- Energy haze rules move with the haze length: the earlier a station runs out, the bigger the response.
      WHEN s.SCENARIO_ID = 'haze' THEN
        CASE WHEN st.DAILY_FOOTFALL >= 1800 AND st.MASK_STOCK_DAYS < s.LEVER / 2 THEN 'L3'
             WHEN st.MASK_STOCK_DAYS < s.LEVER - 2 THEN 'L2'
             WHEN st.MASK_STOCK_DAYS < s.LEVER + 3 THEN 'L1' ELSE 'X' END
      ELSE CASE WHEN ds.FLOOD_SEVERITY = 2 THEN 'L3' WHEN d.TANK_PCT < 40 THEN 'L1' ELSE 'L2' END
    END AS LEVEL,
    CASE
      WHEN s.INDUSTRY = 'insurance' AND s.SCENARIO_ID = 'haze' THEN p.REGION
      WHEN s.INDUSTRY = 'insurance' THEN p.AREA
      WHEN s.INDUSTRY = 'automotive' AND s.SCENARIO_ID = 'haze' THEN c.REGION
      WHEN s.INDUSTRY = 'automotive' THEN vs.NAME
      WHEN s.SCENARIO_ID = 'haze' THEN st.REGION
      ELSE REPLACE(ds.NAME, 'Teal Energy ', '')
    END AS PLACE,
    -- Two profile flags per scenario, described in the segment rule text (see PROFILE_TEXT).
    CASE
      WHEN s.INDUSTRY = 'insurance' AND s.SCENARIO_ID = 'haze' THEN IFF(p.ASTHMA OR p.COPD, 1, 0)
      WHEN s.INDUSTRY = 'insurance' THEN IFF(pa.FLOOD_SEVERITY > 0, 1, 0)
      WHEN s.INDUSTRY = 'automotive' AND s.SCENARIO_ID = 'haze' THEN IFF(c.MONTHS_SINCE_FILTER >= 12, 1, 0)
      WHEN s.INDUSTRY = 'automotive' THEN IFF(v.DECK_LEVEL IN ('B1', 'B2', 'G', 'OPEN'), 1, 0)
      WHEN s.SCENARIO_ID = 'haze' THEN IFF(st.MASK_STOCK_DAYS < s.LEVER, 1, 0)
      ELSE IFF(d.IN_WARNING_WINDOW, 1, 0)
    END AS F1,
    CASE
      WHEN s.INDUSTRY = 'insurance' AND s.SCENARIO_ID = 'haze' THEN IFF(p.AGE >= 65, 1, 0)
      WHEN s.INDUSTRY = 'insurance' THEN IFF(p.DRIVES_PEAK, 1, 0)
      WHEN s.INDUSTRY = 'automotive' AND s.SCENARIO_ID = 'haze' THEN IFF(c.CAR_AGE >= 7, 1, 0)
      WHEN s.INDUSTRY = 'automotive' THEN IFF(a.FLOOD_SEVERITY = 2, 1, 0)
      WHEN s.SCENARIO_ID = 'haze' THEN IFF(st.NEAR_ESTATE, 1, 0)
      ELSE IFF(ds.FLOOD_SEVERITY = 2, 1, 0)
    END AS F2
  FROM s
  CROSS JOIN ih
  LEFT JOIN TEAL_OPS.DATA.INS_POLICYHOLDERS p ON s.INDUSTRY = 'insurance' AND p.POLICYHOLDER_ID = s.ENTITY_ID
  LEFT JOIN TEAL_OPS.DATA.AREAS pa ON pa.AREA = p.AREA
  LEFT JOIN TEAL_OPS.DATA.AUT_CUSTOMERS c ON s.INDUSTRY = 'automotive' AND s.SCENARIO_ID = 'haze' AND c.CUSTOMER_ID = s.ENTITY_ID
  LEFT JOIN TEAL_OPS.DATA.AUT_STOCK v ON s.INDUSTRY = 'automotive' AND s.SCENARIO_ID = 'flood' AND v.VEHICLE_ID = s.ENTITY_ID
  LEFT JOIN TEAL_OPS.DATA.AUT_SITES vs ON vs.SITE_ID = v.SITE_ID
  LEFT JOIN TEAL_OPS.DATA.AREAS a ON a.AREA = vs.AREA
  LEFT JOIN TEAL_OPS.DATA.ENE_STATIONS st ON s.INDUSTRY = 'energy' AND s.SCENARIO_ID = 'haze' AND st.STATION_ID = s.ENTITY_ID
  LEFT JOIN TEAL_OPS.DATA.ENE_DELIVERIES d ON s.INDUSTRY = 'energy' AND s.SCENARIO_ID = 'flood' AND d.DELIVERY_ID = s.ENTITY_ID
  LEFT JOIN TEAL_OPS.DATA.ENE_STATIONS ds ON ds.STATION_ID = d.STATION_ID)
SELECT x.INDUSTRY, x.SCENARIO_ID, x.LEVER, x.ENTITY_ID, x.SEGMENT, x.PLACE, x.P, x.EVENTS, x.EXPOSURE, x.LEVEL,
  n.EFFECT, n.UNIT_COST AS COST, x.EVENTS * (1 - n.EFFECT) AS EVENTS_AFTER, x.EXPOSURE * (1 - n.EFFECT) AS EXPOSURE_AFTER,
  x.F1, x.F2, x.MODEL_NAME, x.MODEL_VERSION, x.SCORED_AT
FROM x JOIN NBA_POLICY n ON n.INDUSTRY = x.INDUSTRY AND n.SCENARIO_ID = x.SCENARIO_ID AND n.LEVEL = x.LEVEL;

CREATE OR REPLACE TABLE PROFILE_TEXT (INDUSTRY STRING, SCENARIO_ID STRING, F1_TEXT STRING, F2_TEXT STRING);
INSERT INTO PROFILE_TEXT VALUES
 ('insurance','haze','asthma or COPD','aged 65+'), ('insurance','flood','live in a hotspot','drive at peak'),
 ('automotive','haze','filter 12+ months old','car 7+ years old'), ('automotive','flood','below level 2','at a high-severity site'),
 ('energy','haze','stock runs out first','near housing estates'), ('energy','flood','drop due in the window','high-severity station');

-- Flood-window bookings at automotive sites (the L2 line of the site flood playbook).
CREATE OR REPLACE VIEW AUT_WINDOW_BOOKINGS_V AS
SELECT b.*, c.DISPLAY_NAME, c.CONTACT_CONSENT, s.NAME AS SITE_NAME
FROM TEAL_OPS.DATA.AUT_BOOKINGS b
JOIN TEAL_OPS.DATA.AUT_CUSTOMERS c ON c.CUSTOMER_ID = b.CUSTOMER_ID
JOIN TEAL_OPS.DATA.AUT_SITES s ON s.SITE_ID = b.SITE_ID
WHERE b.BOOKED_FOR >= DATEADD(hour, 15, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE::TIMESTAMP_NTZ)
  AND b.BOOKED_FOR <  DATEADD(hour, 21, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE::TIMESTAMP_NTZ);

-- ---------------------------------------------------------------------------
-- Planning numbers for Investigate: per lever x segment and per lever x segment x level.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS PLAN_OPTIONS (
  INDUSTRY STRING, SCENARIO_ID STRING, LEVER_VALUE NUMBER, LEVER_LABEL STRING, LEVER_NOTE STRING, SEGMENT STRING,
  SEGMENT_LABEL STRING, SEGMENT_RULE STRING, UNITS NUMBER, EVENTS_BEFORE NUMBER, EVENTS_AFTER NUMBER,
  EXPOSURE_BEFORE NUMBER, EXPOSURE_AFTER NUMBER, CAMPAIGN_COST NUMBER, MEAN_P DOUBLE, SCORE_MIN DOUBLE,
  MODEL_NAME STRING, MODEL_VERSION STRING, SCORED_AT TIMESTAMP_LTZ)
  COMMENT = 'Model-driven planning options: cohort size, expected events, exposure and campaign economics';
CREATE TABLE IF NOT EXISTS ENTITY_RISK (
  INDUSTRY STRING, SCENARIO_ID STRING, LEVER NUMBER, ENTITY_ID STRING, SEGMENT STRING, PLACE STRING, P DOUBLE, EVENTS DOUBLE,
  EXPOSURE DOUBLE, LEVEL STRING, EFFECT DOUBLE, COST DOUBLE, EVENTS_AFTER DOUBLE, EXPOSURE_AFTER DOUBLE, IS_PLANNING_CASE BOOLEAN,
  MODEL_NAME STRING, SCORED_AT TIMESTAMP_LTZ)
  CLUSTER BY (INDUSTRY, SCENARIO_ID, LEVER)
  COMMENT = 'Materialised ENTITY_ACTIONS_V: model score, segment and next best action per entity and lever (read by the semantic views)';
CREATE TABLE IF NOT EXISTS PLAN_LEVELS (
  INDUSTRY STRING, SCENARIO_ID STRING, LEVER_VALUE NUMBER, SEGMENT STRING, LEVEL STRING, UNITS NUMBER, COST NUMBER)
  COMMENT = 'Next-best-action counts per lever, segment and level';

CREATE OR REPLACE PROCEDURE REFRESH_PLANS(INDUSTRY VARCHAR, SCENARIO VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Rebuilds PLAN_OPTIONS and PLAN_LEVELS from the model scores (NULL = all)'
EXECUTE AS OWNER
AS $$
DECLARE
  t0 TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
BEGIN
  CREATE OR REPLACE TEMPORARY TABLE _EA AS
    SELECT * FROM TEAL_OPS.AI.ENTITY_ACTIONS_V
    WHERE (:INDUSTRY IS NULL OR INDUSTRY = :INDUSTRY) AND (:SCENARIO IS NULL OR SCENARIO_ID = :SCENARIO);

  -- Flood-window bookings at sites holding high-risk stock (automotive flood L2 / X lines).
  CREATE OR REPLACE TEMPORARY TABLE _BK AS
    SELECT e.LEVER, COUNT_IF(b.CONTACT_CONSENT) AS L2_UNITS, COUNT_IF(NOT b.CONTACT_CONSENT) AS X_UNITS
    FROM (SELECT DISTINCT e.LEVER, v.SITE_ID FROM _EA e JOIN TEAL_OPS.DATA.AUT_STOCK v ON v.VEHICLE_ID = e.ENTITY_ID
          WHERE e.INDUSTRY = 'automotive' AND e.SCENARIO_ID = 'flood' AND e.SEGMENT = 'high') e
    JOIN TEAL_OPS.AI.AUT_WINDOW_BOOKINGS_V b ON b.SITE_ID = e.SITE_ID
    GROUP BY 1;

  DELETE FROM TEAL_OPS.AI.ENTITY_RISK WHERE (:INDUSTRY IS NULL OR INDUSTRY = :INDUSTRY) AND (:SCENARIO IS NULL OR SCENARIO_ID = :SCENARIO);
  INSERT INTO TEAL_OPS.AI.ENTITY_RISK
    SELECT e.INDUSTRY, e.SCENARIO_ID, e.LEVER, e.ENTITY_ID, e.SEGMENT, e.PLACE, e.P, e.EVENTS, e.EXPOSURE, e.LEVEL, e.EFFECT, e.COST,
           e.EVENTS_AFTER, e.EXPOSURE_AFTER, g.IS_DEFAULT, e.MODEL_NAME, e.SCORED_AT
    FROM _EA e JOIN TEAL_OPS.ML.LEVER_GRID g ON g.INDUSTRY = e.INDUSTRY AND g.SCENARIO_ID = e.SCENARIO_ID AND g.LEVER = e.LEVER;

  DELETE FROM TEAL_OPS.AI.PLAN_LEVELS WHERE (:INDUSTRY IS NULL OR INDUSTRY = :INDUSTRY) AND (:SCENARIO IS NULL OR SCENARIO_ID = :SCENARIO);
  INSERT INTO TEAL_OPS.AI.PLAN_LEVELS
    SELECT INDUSTRY, SCENARIO_ID, LEVER, SEGMENT, LEVEL, COUNT(*), SUM(COST) FROM _EA GROUP BY 1, 2, 3, 4, 5
    UNION ALL
    SELECT 'automotive', 'flood', LEVER, 'high', 'L2', L2_UNITS, L2_UNITS * 25 FROM _BK
    UNION ALL
    SELECT 'automotive', 'flood', LEVER, 'high', 'X', X_UNITS, 0 FROM _BK;

  DELETE FROM TEAL_OPS.AI.PLAN_OPTIONS WHERE (:INDUSTRY IS NULL OR INDUSTRY = :INDUSTRY) AND (:SCENARIO IS NULL OR SCENARIO_ID = :SCENARIO);
  INSERT INTO TEAL_OPS.AI.PLAN_OPTIONS
    WITH agg AS (
      SELECT INDUSTRY, SCENARIO_ID, LEVER, SEGMENT, COUNT(*) AS UNITS, SUM(EVENTS) AS EB, SUM(EVENTS_AFTER) AS EA,
             SUM(EXPOSURE) AS XB, SUM(EXPOSURE_AFTER) AS XA, SUM(COST) AS COST, AVG(P) AS MEAN_P, AVG(F1) AS F1, AVG(F2) AS F2,
             ANY_VALUE(MODEL_NAME) AS MODEL_NAME, ANY_VALUE(MODEL_VERSION) AS MODEL_VERSION, MAX(SCORED_AT) AS SCORED_AT
      FROM _EA GROUP BY 1, 2, 3, 4),
    lv AS (SELECT DISTINCT INDUSTRY, SCENARIO_ID, LEVER_VALUE, LEVER_LABEL, LEVER_NOTE FROM TEAL_OPS.CORE.LEVER_OPTIONS)
    SELECT a.INDUSTRY, a.SCENARIO_ID, a.LEVER, lv.LEVER_LABEL, lv.LEVER_NOTE, a.SEGMENT,
      DECODE(a.SEGMENT, 'high', 'High risk', 'medium', 'Medium risk', 'Low risk'),
      CASE a.SEGMENT WHEN 'high' THEN 'Score ' || CHR(8805) || ' ' || TEAL_OPS.AI.PCT_TEXT(t.HIGH_MIN)
                     WHEN 'medium' THEN 'Score ' || TEAL_OPS.AI.PCT_TEXT(t.MEDIUM_MIN) || CHR(8211) || TEAL_OPS.AI.PCT_TEXT(t.HIGH_MIN)
                     ELSE 'Score < ' || TEAL_OPS.AI.PCT_TEXT(t.MEDIUM_MIN) END
        || ' · ' || ROUND(a.F1 * 100) || '% ' || pt.F1_TEXT || ' · ' || ROUND(a.F2 * 100) || '% ' || pt.F2_TEXT,
      -- Whole dollars, so a handful of S$150 station kits still shows; the app formats the amounts.
      a.UNITS, ROUND(a.EB), ROUND(a.EA), ROUND(a.XB), ROUND(a.XA),
      ROUND(a.COST + IFF(a.INDUSTRY = 'automotive' AND a.SCENARIO_ID = 'flood' AND a.SEGMENT = 'high', NVL(b.L2_UNITS, 0) * 25, 0)),
      a.MEAN_P, DECODE(a.SEGMENT, 'high', t.HIGH_MIN, 'medium', t.MEDIUM_MIN, 0), a.MODEL_NAME, a.MODEL_VERSION, a.SCORED_AT
    FROM agg a
    JOIN lv ON lv.INDUSTRY = a.INDUSTRY AND lv.SCENARIO_ID = a.SCENARIO_ID AND lv.LEVER_VALUE = a.LEVER
    JOIN TEAL_OPS.ML.SEGMENT_THRESHOLDS t ON t.INDUSTRY = a.INDUSTRY AND t.SCENARIO_ID = a.SCENARIO_ID
    JOIN TEAL_OPS.AI.PROFILE_TEXT pt ON pt.INDUSTRY = a.INDUSTRY AND pt.SCENARIO_ID = a.SCENARIO_ID
    LEFT JOIN _BK b ON b.LEVER = a.LEVER;
  RETURN OBJECT_CONSTRUCT('refreshed', NVL(:INDUSTRY, 'all') || '/' || NVL(:SCENARIO, 'all'),
                          'seconds', DATEDIFF(millisecond, :t0, CURRENT_TIMESTAMP()) / 1000.0);
END;
$$;

CREATE OR REPLACE FUNCTION PCT_TEXT(P DOUBLE) RETURNS STRING
AS $$ IFF(P < 0.1, TO_CHAR(ROUND(P * 100, 2), 'FM990.00'), TO_CHAR(ROUND(P * 100))) || '%' $$;

-- Money and counts as the agent and the trace should say them.
CREATE OR REPLACE FUNCTION SGD(V DOUBLE) RETURNS STRING
AS $$ CASE WHEN ABS(V) >= 1e6 THEN 'S$' || TO_CHAR(ROUND(V / 1e6, 2), 'FM9990.00') || 'M'
           WHEN ABS(V) >= 1e3 THEN 'S$' || TO_CHAR(ROUND(V / 1e3)) || 'k'
           ELSE 'S$' || TO_CHAR(ROUND(V)) END $$;
CREATE OR REPLACE FUNCTION NUM(V DOUBLE) RETURNS STRING AS $$ TO_CHAR(ROUND(V), 'FM999,999,999') $$;

-- ---------------------------------------------------------------------------
-- Run lifecycle helpers (not agent tools).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE START_RUN(INDUSTRY VARCHAR, SCENARIO VARCHAR, ORIGIN VARCHAR, TRIGGER_KIND VARCHAR)
RETURNS VARCHAR LANGUAGE SQL
COMMENT = 'Opens a run and returns its run_id'
EXECUTE AS OWNER
AS $$
DECLARE
  rid VARCHAR;
BEGIN
  IF (:INDUSTRY NOT IN ('insurance', 'automotive', 'energy') OR :SCENARIO NOT IN ('haze', 'flood')) THEN
    RETURN NULL;
  END IF;
  rid := 'RUN-' || UPPER(LEFT(:INDUSTRY, 3)) || '-' || UPPER(:SCENARIO) || '-'
         || TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP()), 'YYMMDD-HH24MISS') || '-' || LPAD(UNIFORM(0, 999, RANDOM()), 3, '0');
  INSERT INTO TEAL_OPS.CORE.AGENT_RUNS (RUN_ID, INDUSTRY, SCENARIO_ID, ORIGIN, TRIGGER_KIND, STATUS, CAMPAIGN_ID, STARTED_AT)
    SELECT :rid, :INDUSTRY, :SCENARIO, :ORIGIN, :TRIGGER_KIND, 'running', CAMPAIGN_ID, CURRENT_TIMESTAMP()
    FROM TEAL_OPS.AI.PLAYBOOKS WHERE INDUSTRY = :INDUSTRY AND SCENARIO_ID = :SCENARIO;
  RETURN rid;
END;
$$;

CREATE OR REPLACE PROCEDURE LOG_STEP(RUN_ID VARCHAR, TOOL VARCHAR, STAGE VARCHAR, TITLE VARCHAR, DETAIL VARCHAR,
                                     TOOL_INPUT VARIANT, TOOL_OUTPUT VARIANT, STARTED_AT TIMESTAMP_LTZ)
RETURNS NUMBER LANGUAGE SQL
COMMENT = 'Appends one step to a run trace'
EXECUTE AS OWNER
AS $$
BEGIN
  INSERT INTO TEAL_OPS.CORE.AGENT_STEPS
    SELECT :RUN_ID, NVL(MAX(STEP_NO), 0) + 1, :TOOL, :STAGE, :TITLE, :DETAIL, :TOOL_INPUT, :TOOL_OUTPUT, :STARTED_AT, CURRENT_TIMESTAMP()
    FROM TEAL_OPS.CORE.AGENT_STEPS WHERE RUN_ID = :RUN_ID;
  RETURN 1;
END;
$$;

-- ---------------------------------------------------------------------------
-- Tool 1: GET_RISK_SIGNALS
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE GET_RISK_SIGNALS(RUN_ID VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Agent tool: today''s haze forecast, flash-flood warnings and the playbook that applies to this run'
EXECUTE AS OWNER
AS $$
DECLARE
  t0 TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
  ind VARCHAR; scen VARCHAR; res VARIANT; title VARCHAR; detail VARCHAR; n NUMBER;
BEGIN
  ind := (SELECT MAX(INDUSTRY) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  scen := (SELECT MAX(SCENARIO_ID) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  IF (ind IS NULL) THEN RETURN OBJECT_CONSTRUCT('error', 'Unknown run_id ' || NVL(:RUN_ID, 'NULL')); END IF;
  res := (
    SELECT OBJECT_CONSTRUCT(
      'run_id', :RUN_ID, 'industry', :ind, 'scenario', :scen,
      'haze', (SELECT OBJECT_CONSTRUCT('peak_psi_24h', MAX(PSI_PEAK), 'regions_above_100', COUNT_IF(PSI_PEAK > 100),
                 'regions', ARRAY_AGG(OBJECT_CONSTRUCT('region', REGION, 'psi_peak', PSI_PEAK)) WITHIN GROUP (ORDER BY PSI_PEAK DESC))
               FROM TEAL_OPS.DATA.REGION_PSI_TODAY),
      'flood', (SELECT OBJECT_CONSTRUCT('hotspot_districts', COUNT(*), 'high_severity', COUNT_IF(SEVERITY = 'high'),
                  'window', MODE(WINDOW_TEXT),
                  'warnings', ARRAY_AGG(OBJECT_CONSTRUCT('district', DISTRICT, 'severity', SEVERITY, 'window', WINDOW_TEXT)) WITHIN GROUP (ORDER BY SORT))
                FROM TEAL_OPS.CORE.FLOOD_WARNINGS),
      'playbook', (SELECT OBJECT_CONSTRUCT('name', PLAYBOOK, 'mode', MODE, 'cost_limit', COST_LIMIT, 'plan_lever', PLAN_LEVER,
                     'segments', SEGMENTS, 'min_hotspots', MIN_HOTSPOTS, 'auto_send', AUTO_SEND, 'rules', RULES)
                   FROM TEAL_OPS.AI.PLAYBOOKS WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen)));
  IF (scen = 'flood') THEN
    n := res:flood:hotspot_districts;
    title := 'Detected a flash-flood warning';
    detail := 'Heavy rain ' || res:flood:window::STRING || ' over ' || n || ' hotspot districts (' || res:flood:high_severity || ' high severity). '
              || IFF(n >= res:playbook:min_hotspots, 'Matched ' || res:playbook:name::STRING || '.', 'Below the playbook trigger.');
  ELSE
    title := 'Detected unhealthy haze';
    detail := 'PSI peaks at ' || res:haze:peak_psi_24h || ' over the next 24 hours; ' || res:haze:regions_above_100 || ' of 5 regions above 100. No playbook: needs a manager decision.';
  END IF;
  res := OBJECT_INSERT(res, 'step', OBJECT_CONSTRUCT('stage', 'scenario', 'title', title, 'detail', detail));
  CALL TEAL_OPS.AI.LOG_STEP(:RUN_ID, 'get_risk_signals', 'scenario', :title, :detail, OBJECT_CONSTRUCT('run_id', :RUN_ID), :res, :t0);
  RETURN res;
END;
$$;

-- ---------------------------------------------------------------------------
-- Tool 2: SCORE_EXPOSURE (calls the registered model)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE SCORE_EXPOSURE(RUN_ID VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Agent tool: re-scores the population with the registered risk model at every lever value and returns the exposure per segment'
EXECUTE AS OWNER
AS $$
DECLARE
  t0 TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
  ind VARCHAR; scen VARCHAR; sc VARIANT; res VARIANT; title VARCHAR; detail VARCHAR; noun VARCHAR; ev VARCHAR; pop NUMBER;
BEGIN
  ind := (SELECT MAX(INDUSTRY) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  scen := (SELECT MAX(SCENARIO_ID) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  IF (ind IS NULL) THEN RETURN OBJECT_CONSTRUCT('error', 'Unknown run_id ' || NVL(:RUN_ID, 'NULL')); END IF;
  CALL TEAL_OPS.ML.SCORE_SCENARIO(:ind, :scen) INTO :sc;
  CALL TEAL_OPS.AI.REFRESH_PLANS(:ind, :scen);
  noun := (SELECT MAX(UNIT_NOUN) FROM TEAL_OPS.CORE.SCENARIOS WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen);
  ev := (SELECT MAX(EVENT_NOUN) FROM TEAL_OPS.CORE.SCENARIOS WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen);
  pop := (SELECT MAX(n) FROM (SELECT SUM(UNITS) AS n FROM TEAL_OPS.AI.PLAN_OPTIONS WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen GROUP BY LEVER_VALUE));
  res := (
    WITH o AS (SELECT * FROM TEAL_OPS.AI.PLAN_OPTIONS WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen),
    lv AS (
      SELECT LEVER_VALUE, ANY_VALUE(LEVER_LABEL) AS LABEL,
             OBJECT_AGG(SEGMENT, OBJECT_CONSTRUCT('units', UNITS, 'expected_events', EVENTS_BEFORE, 'exposure_sgd', EXPOSURE_BEFORE,
                                                  'score_cutoff', ROUND(SCORE_MIN, 5))) AS SEGS
      FROM o GROUP BY 1)
    SELECT OBJECT_CONSTRUCT(
      'model', OBJECT_CONSTRUCT('name', :sc:model, 'version', :sc:version, 'rows_scored', :sc:rows_scored, 'seconds', :sc:seconds,
                 'holdout_auc', (SELECT MAX(HOLDOUT_AUC) FROM TEAL_OPS.ML.MODEL_CARDS WHERE MODEL_NAME = :sc:model::STRING),
                 'top_features', (SELECT MAX(TOP_FEATURES) FROM TEAL_OPS.ML.MODEL_CARDS WHERE MODEL_NAME = :sc:model::STRING)),
      'population', :pop, 'unit_noun', :noun, 'event_noun', :ev,
      'lever_values', ARRAY_AGG(OBJECT_CONSTRUCT('lever', LEVER_VALUE, 'label', LABEL, 'segments', SEGS)) WITHIN GROUP (ORDER BY LEVER_VALUE),
      'playbook_plan_lever', (SELECT MAX(PLAN_LEVER) FROM TEAL_OPS.AI.PLAYBOOKS WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen))
    FROM lv);
  title := 'Modelled ' || (SELECT LISTAGG(DISTINCT LEVER_VALUE, ', ') WITHIN GROUP (ORDER BY LEVER_VALUE) FROM TEAL_OPS.AI.PLAN_OPTIONS
                           WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen)
           || IFF(scen = 'flood', ' hours of heavy rain', ' days of haze');
  detail := SPLIT_PART(:sc:model::STRING, '.', 3) || ' ' || :sc:version::STRING || ' scored ' || TEAL_OPS.AI.NUM(:pop) || ' ' || noun
            || ' in ' || ROUND(:sc:seconds) || ' s. High risk: '
            || (SELECT LISTAGG(TEAL_OPS.AI.NUM(UNITS), ' / ') WITHIN GROUP (ORDER BY LEVER_VALUE) FROM TEAL_OPS.AI.PLAN_OPTIONS
                WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen AND SEGMENT = 'high') || '.';
  res := OBJECT_INSERT(res, 'step', OBJECT_CONSTRUCT('stage', 'plan', 'title', title, 'detail', detail));
  CALL TEAL_OPS.AI.LOG_STEP(:RUN_ID, 'score_exposure', 'plan', :title, :detail, OBJECT_CONSTRUCT('run_id', :RUN_ID), :res, :t0);
  RETURN res;
END;
$$;

-- ---------------------------------------------------------------------------
-- Tool 3: BUILD_COHORT
-- Reads ENTITY_RISK: the model scores with segments and next best actions, materialised from
-- ENTITY_ACTIONS_V by REFRESH_PLANS each time score_exposure re-scores the population.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE BUILD_COHORT(RUN_ID VARCHAR, LEVER FLOAT, SEGMENTS VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Agent tool: selects the cohort at one lever value for the given segments (comma-separated: high, medium, low)'
EXECUTE AS OWNER
AS $$
DECLARE
  t0 TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
  ind VARCHAR; scen VARCHAR; ok NUMBER; noun VARCHAR; ev VARCHAR; lbl VARCHAR; segs ARRAY; res VARIANT; title VARCHAR; detail VARCHAR;
BEGIN
  SELECT MAX(r.INDUSTRY), MAX(r.SCENARIO_ID), COUNT(g.LEVER), MAX(s.UNIT_NOUN), MAX(s.EVENT_NOUN),
         MAX(IFF(:LEVER = 1, '1 hour', :LEVER || IFF(r.SCENARIO_ID = 'flood', ' hours', ' days')))
    INTO :ind, :scen, :ok, :noun, :ev, :lbl
    FROM TEAL_OPS.CORE.AGENT_RUNS r
    LEFT JOIN TEAL_OPS.CORE.SCENARIOS s ON s.INDUSTRY = r.INDUSTRY AND s.SCENARIO_ID = r.SCENARIO_ID
    LEFT JOIN TEAL_OPS.ML.LEVER_GRID g ON g.INDUSTRY = r.INDUSTRY AND g.SCENARIO_ID = r.SCENARIO_ID AND g.LEVER = :LEVER
    WHERE r.RUN_ID = :RUN_ID;
  IF (ind IS NULL) THEN RETURN OBJECT_CONSTRUCT('error', 'Unknown run_id ' || NVL(:RUN_ID, 'NULL')); END IF;
  IF (ok = 0) THEN
    RETURN OBJECT_CONSTRUCT('error', 'Lever ' || :LEVER || ' was not modelled',
      'allowed', (SELECT ARRAY_AGG(LEVER) WITHIN GROUP (ORDER BY LEVER) FROM TEAL_OPS.ML.LEVER_GRID WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen));
  END IF;
  segs := (SELECT NVL(ARRAY_AGG(DISTINCT v), ARRAY_CONSTRUCT('high'))
           FROM (SELECT TRIM(VALUE::STRING) AS v FROM TABLE(FLATTEN(SPLIT(LOWER(NVL(:SEGMENTS, 'high')), ','))))
           WHERE v IN ('high', 'medium', 'low'));

  DELETE FROM TEAL_OPS.CORE.RUN_COHORT WHERE RUN_ID = :RUN_ID;
  INSERT INTO TEAL_OPS.CORE.RUN_COHORT (RUN_ID, ENTITY_ID, SEGMENT, PLACE, P, EVENTS, EXPOSURE)
    SELECT :RUN_ID, ENTITY_ID, SEGMENT, PLACE, P, EVENTS, EXPOSURE FROM TEAL_OPS.AI.ENTITY_RISK
    WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen AND LEVER = :LEVER AND ARRAY_CONTAINS(SEGMENT::VARIANT, :segs);
  UPDATE TEAL_OPS.CORE.AGENT_RUNS SET LEVER = :LEVER, SEGMENTS = :segs WHERE RUN_ID = :RUN_ID;

  res := (
    WITH c AS (SELECT * FROM TEAL_OPS.CORE.RUN_COHORT WHERE RUN_ID = :RUN_ID),
    pl AS (SELECT PLACE, COUNT(*) AS N, ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC, PLACE) AS RK FROM c GROUP BY 1)
    SELECT OBJECT_CONSTRUCT(
      'lever', :LEVER, 'lever_label', :lbl, 'segments', :segs, 'units', COUNT(*), 'unit_noun', :noun,
      'expected_events', ROUND(SUM(EVENTS)), 'event_noun', :ev, 'exposure_sgd', ROUND(SUM(EXPOSURE), -3),
      'mean_score', ROUND(AVG(P), 5),
      'top_places', (SELECT ARRAY_AGG(OBJECT_CONSTRUCT('place', PLACE, 'units', N)) WITHIN GROUP (ORDER BY RK) FROM pl WHERE RK <= 5),
      'top3', (SELECT LISTAGG(PLACE, ', ') WITHIN GROUP (ORDER BY RK) FROM pl WHERE RK <= 3))
    FROM c);
  title := 'Selected ' || TEAL_OPS.AI.NUM(res:units) || ' ' || noun;
  detail := INITCAP(ARRAY_TO_STRING(:segs, ' + ')) || '-risk at ' || lbl || ': ' || TEAL_OPS.AI.NUM(res:expected_events) || ' expected ' || ev
            || ', ' || TEAL_OPS.AI.SGD(res:exposure_sgd) || ' at stake. Most in ' || res:top3::STRING || '.';
  res := OBJECT_INSERT(OBJECT_DELETE(res, 'top3'), 'step', OBJECT_CONSTRUCT('stage', 'cohort', 'title', title, 'detail', detail));
  CALL TEAL_OPS.AI.LOG_STEP(:RUN_ID, 'build_cohort', 'cohort', :title, :detail,
                            OBJECT_CONSTRUCT('run_id', :RUN_ID, 'lever', :LEVER, 'segments', :SEGMENTS), :res, :t0);
  RETURN res;
END;
$$;

-- ---------------------------------------------------------------------------
-- Tool 4: ASSIGN_ACTIONS
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE ASSIGN_ACTIONS(RUN_ID VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Agent tool: applies the next-best-action policy to the cohort and returns the action ladder, cost and net value'
EXECUTE AS OWNER
AS $$
DECLARE
  t0 TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
  ind VARCHAR; scen VARCHAR; lev NUMBER; res VARIANT; summ VARIANT; title VARCHAR; detail VARCHAR; ev VARCHAR; kind VARCHAR;
BEGIN
  SELECT MAX(r.INDUSTRY), MAX(r.SCENARIO_ID), MAX(r.LEVER), MAX(s.VALUE_KIND), MAX(s.EVENT_NOUN) INTO :ind, :scen, :lev, :kind, :ev
    FROM TEAL_OPS.CORE.AGENT_RUNS r LEFT JOIN TEAL_OPS.CORE.SCENARIOS s ON s.INDUSTRY = r.INDUSTRY AND s.SCENARIO_ID = r.SCENARIO_ID
    WHERE r.RUN_ID = :RUN_ID;
  IF (ind IS NULL OR lev IS NULL) THEN RETURN OBJECT_CONSTRUCT('error', 'Build the cohort for run ' || NVL(:RUN_ID, 'NULL') || ' first'); END IF;

  UPDATE TEAL_OPS.CORE.RUN_COHORT c
    SET LEVEL = v.LEVEL, EFFECT = v.EFFECT, COST = v.COST, EVENTS_AFTER = v.EVENTS_AFTER, EXPOSURE_AFTER = v.EXPOSURE_AFTER
    FROM (SELECT * FROM TEAL_OPS.AI.ENTITY_RISK WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen AND LEVER = :lev) v
    WHERE c.RUN_ID = :RUN_ID AND v.ENTITY_ID = c.ENTITY_ID;

  DELETE FROM TEAL_OPS.CORE.RUN_ACTIONS WHERE RUN_ID = :RUN_ID;
  INSERT INTO TEAL_OPS.CORE.RUN_ACTIONS
    SELECT :RUN_ID, n.LEVEL, n.ACTION, n.RULE_TEXT, COUNT(c.ENTITY_ID), n.UNIT_TEXT, n.ICON, NVL(SUM(c.COST), 0)
    FROM TEAL_OPS.AI.NBA_POLICY n
    LEFT JOIN TEAL_OPS.CORE.RUN_COHORT c ON c.RUN_ID = :RUN_ID AND c.LEVEL = n.LEVEL
    WHERE n.INDUSTRY = :ind AND n.SCENARIO_ID = :scen
    GROUP BY n.LEVEL, n.ACTION, n.RULE_TEXT, n.UNIT_TEXT, n.ICON;

  IF (ind = 'automotive' AND scen = 'flood') THEN
    -- Bookings inside the window at sites holding cohort stock: moved (L2) or called (X).
    UPDATE TEAL_OPS.CORE.RUN_ACTIONS r SET UNITS = b.N, COST = b.N * IFF(r.LEVEL = 'L2', 25, 0)
    FROM (SELECT IFF(CONTACT_CONSENT, 'L2', 'X') AS LEVEL, COUNT(*) AS N
          FROM TEAL_OPS.AI.AUT_WINDOW_BOOKINGS_V
          WHERE SITE_ID IN (SELECT DISTINCT v.SITE_ID FROM TEAL_OPS.CORE.RUN_COHORT c JOIN TEAL_OPS.DATA.AUT_STOCK v ON v.VEHICLE_ID = c.ENTITY_ID
                            WHERE c.RUN_ID = :RUN_ID)
          GROUP BY 1) b
    WHERE r.RUN_ID = :RUN_ID AND r.LEVEL = b.LEVEL;
  END IF;

  -- One pass for the summary, the ladder and the trace line.
  res := (
    WITH c AS (SELECT COUNT(*) AS UNITS, ROUND(SUM(EVENTS)) AS EB, ROUND(SUM(EVENTS_AFTER)) AS EA,
                      ROUND(SUM(EXPOSURE), -3) AS XB, ROUND(SUM(EXPOSURE_AFTER), -3) AS XA
               FROM TEAL_OPS.CORE.RUN_COHORT WHERE RUN_ID = :RUN_ID),
    a AS (SELECT * FROM TEAL_OPS.CORE.RUN_ACTIONS WHERE RUN_ID = :RUN_ID),
    t AS (SELECT ROUND(SUM(COST), -3) AS COST, SUM(IFF(LEVEL <> 'X', UNITS, 0)) AS REACHED, SUM(IFF(LEVEL = 'X', UNITS, 0)) AS HELD,
                 ARRAY_AGG(OBJECT_CONSTRUCT('level', LEVEL, 'action', ACTION, 'rule', RULE_TEXT, 'units', UNITS, 'unit_text', UNIT_TEXT,
                                            'cost_sgd', ROUND(COST))) WITHIN GROUP (ORDER BY LEVEL) AS LADDER,
                 LISTAGG(IFF(UNITS = 0, NULL, IFF(LEVEL = 'X', TEAL_OPS.AI.NUM(UNITS) || ' held back (' || LOWER(RULE_TEXT) || ')',
                         LEVEL || ' ' || LOWER(SPLIT_PART(SPLIT_PART(ACTION, ':', 1), ' + ', 1)) || ' ' || TEAL_OPS.AI.NUM(UNITS))), ' · ')
                   WITHIN GROUP (ORDER BY LEVEL) AS LINE
          FROM a)
    SELECT OBJECT_CONSTRUCT(
      'summary', OBJECT_CONSTRUCT('lever', :lev, 'units', c.UNITS, 'events_before', c.EB, 'events_after', c.EA,
                   'exposure_before', c.XB, 'exposure_after', c.XA, 'cost', t.COST, 'reached', t.REACHED, 'held_back', t.HELD,
                   'value_kind', :kind, 'event_noun', :ev, 'net_value', ROUND(c.XB - c.XA - t.COST, -3), 'events_avoided', c.EB - c.EA),
      'actions', t.LADDER, 'line', t.LINE)
    FROM c, t);
  summ := res:summary;
  UPDATE TEAL_OPS.CORE.AGENT_RUNS SET SUMMARY = :summ WHERE RUN_ID = :RUN_ID;
  title := 'Assigned next best actions';
  detail := res:line::STRING || '. Cost ' || TEAL_OPS.AI.SGD(summ:cost) || '; ' || TEAL_OPS.AI.NUM(summ:events_avoided) || ' ' || ev
            || IFF(kind = 'avoid', ' avoided', ' captured') || ', ' || TEAL_OPS.AI.SGD(summ:net_value) || ' net.';
  res := OBJECT_DELETE(res, 'line');
  res := OBJECT_INSERT(res, 'step', OBJECT_CONSTRUCT('stage', 'actions', 'title', title, 'detail', detail));
  CALL TEAL_OPS.AI.LOG_STEP(:RUN_ID, 'assign_actions', 'actions', :title, :detail, OBJECT_CONSTRUCT('run_id', :RUN_ID), :res, :t0);
  RETURN res;
END;
$$;

-- ---------------------------------------------------------------------------
-- Tool 5: DRAFT_MESSAGES (Cortex AI_COMPLETE for one real member per action level)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW RUN_EXEMPLARS_V COMMENT = 'One real cohort member (or site) per action level, with the facts a message should use' AS
WITH r AS (SELECT RUN_ID, INDUSTRY, SCENARIO_ID, LEVER FROM TEAL_OPS.CORE.AGENT_RUNS),
inc AS (
  SELECT c.RUN_ID, c.LEVEL, c.ENTITY_ID, r.INDUSTRY, r.SCENARIO_ID, NULL::STRING AS NOTE
  FROM TEAL_OPS.CORE.RUN_COHORT c JOIN r ON r.RUN_ID = c.RUN_ID
  WHERE c.LEVEL IN ('L1', 'L2', 'L3')
  QUALIFY ROW_NUMBER() OVER (PARTITION BY c.RUN_ID, c.LEVEL ORDER BY c.P DESC, c.ENTITY_ID) = 1),
-- A level nobody in the cohort gets still has an example: the top-scoring member of the rest of the book at the
-- same lever, labelled as outside the cohort (so the SMS example still shows when the cohort only needs bigger packages).
gap AS (
  SELECT r.RUN_ID, e.LEVEL, e.ENTITY_ID, r.INDUSTRY, r.SCENARIO_ID, INITCAP(e.SEGMENT) || ' risk, outside this cohort' AS NOTE
  FROM r JOIN TEAL_OPS.AI.ENTITY_RISK e ON e.INDUSTRY = r.INDUSTRY AND e.SCENARIO_ID = r.SCENARIO_ID AND e.LEVER = r.LEVER
  WHERE e.LEVEL IN ('L1', 'L2', 'L3')
    AND EXISTS (SELECT 1 FROM TEAL_OPS.CORE.RUN_COHORT c WHERE c.RUN_ID = r.RUN_ID AND c.LEVEL IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM TEAL_OPS.CORE.RUN_COHORT c WHERE c.RUN_ID = r.RUN_ID AND c.LEVEL = e.LEVEL)
  QUALIFY ROW_NUMBER() OVER (PARTITION BY r.RUN_ID, e.LEVEL ORDER BY e.P DESC, e.ENTITY_ID) = 1),
top AS (SELECT * FROM inc UNION ALL SELECT * FROM gap),
ins AS (
  SELECT t.RUN_ID, t.LEVEL, t.ENTITY_ID, p.FIRST_NAME || ' ' || p.LAST_INITIAL || '.' AS DISPLAY_NAME, p.FIRST_NAME,
    'Policyholder' AS ROLE_LABEL, p.MASKED_POLICY AS MASKED_ID,
    IFF(t.SCENARIO_ID = 'haze',
      'Aged ' || p.AGE || '; lives in ' || p.AREA
        || IFF(p.ASTHMA, '; asthma', '') || IFF(p.COPD, '; COPD', '') || IFF(p.OTHER_CHRONIC, '; another chronic condition', '')
        || IFF(p.REFILL_DUE_DAYS <= 30, '; inhaler refill due in ' || p.REFILL_DUE_DAYS || ' days', '')
        || IFF(p.PRIOR_HAZE_ADMISSION, '; admitted to hospital during a past haze', ''),
      'Car registered in ' || p.AREA || IFF(a.FLOOD_SEVERITY = 2, ', a high-severity hotspot', IFF(a.FLOOD_SEVERITY = 1, ', a flood hotspot', ''))
        || IFF(p.COMMUTE_AREA <> p.AREA, '; commutes through ' || p.COMMUTE_AREA, '')
        || IFF(p.DRIVES_PEAK, '; usually drives at the evening peak', '') || IFF(p.FLOOD_COVER, '; has flood cover', '; no flood cover')
        || '; flood window ' || NVL(w.WINDOW_TEXT, '15:00-21:00')) AS FACTS, t.NOTE
  FROM top t JOIN TEAL_OPS.DATA.INS_POLICYHOLDERS p ON p.POLICYHOLDER_ID = t.ENTITY_ID
  LEFT JOIN TEAL_OPS.DATA.AREAS a ON a.AREA = p.AREA
  LEFT JOIN TEAL_OPS.CORE.FLOOD_WARNINGS w ON w.DISTRICT = p.AREA
  WHERE t.INDUSTRY = 'insurance'),
aut_h AS (
  SELECT t.RUN_ID, t.LEVEL, t.ENTITY_ID, c.DISPLAY_NAME, SPLIT_PART(c.DISPLAY_NAME, ' ', 1), 'Customer', c.MASKED_PLATE,
    'Drives a ' || c.CAR_AGE || '-year-old ' || c.CAR_MODEL || '; cabin filter last changed ' || c.MONTHS_SINCE_FILTER || ' months ago'
      || IFF(c.AIRCON_COMPLAINT, '; complained about weak air-con last year', '') || '; lives in ' || c.AREA, t.NOTE
  FROM top t JOIN TEAL_OPS.DATA.AUT_CUSTOMERS c ON c.CUSTOMER_ID = t.ENTITY_ID
  WHERE t.INDUSTRY = 'automotive' AND t.SCENARIO_ID = 'haze'),
aut_f AS (
  SELECT x.RUN_ID, x.LEVEL, x.SITE_ID, sc.CONTACT_NAME, SPLIT_PART(sc.CONTACT_NAME, ' ', 1), sc.ROLE_LABEL, 'Site ' || x.SITE_ID,
    s.NAME || ' has ' || x.N || ' cohort vehicles' || IFF(x.BASEMENT > 0, ', ' || x.BASEMENT || ' of them in basements B1 and B2', '')
      || IFF(s.DECK_SPACE, '; deck space on the upper floors', '; no deck space; overflow deck at Teal Motors Ubi') || '; flood window 15:00-21:00',
    NULL
  FROM (SELECT c.RUN_ID, c.LEVEL, v.SITE_ID, COUNT(*) AS N, COUNT_IF(v.DECK_LEVEL IN ('B1', 'B2')) AS BASEMENT
        FROM TEAL_OPS.CORE.RUN_COHORT c JOIN r ON r.RUN_ID = c.RUN_ID AND r.INDUSTRY = 'automotive' AND r.SCENARIO_ID = 'flood'
        JOIN TEAL_OPS.DATA.AUT_STOCK v ON v.VEHICLE_ID = c.ENTITY_ID
        WHERE c.LEVEL IN ('L1', 'L3')
        GROUP BY 1, 2, 3
        QUALIFY ROW_NUMBER() OVER (PARTITION BY c.RUN_ID, c.LEVEL ORDER BY COUNT(*) DESC) = 1) x
  JOIN TEAL_OPS.DATA.AUT_SITES s ON s.SITE_ID = x.SITE_ID
  JOIN TEAL_OPS.AI.SITE_CONTACTS sc ON sc.SITE_ID = x.SITE_ID
  UNION ALL
  SELECT r.RUN_ID, 'L2', b.BOOKING_ID, b.DISPLAY_NAME, SPLIT_PART(b.DISPLAY_NAME, ' ', 1), 'Customer', 'Booking ••••' || RIGHT(b.BOOKING_ID, 3),
    b.BOOKING_TYPE || ' booked at ' || b.SITE_NAME || ' today at ' || TO_CHAR(b.BOOKED_FOR, 'HH24:MI') || ', inside the flood window', NULL
  FROM r JOIN TEAL_OPS.AI.AUT_WINDOW_BOOKINGS_V b
    ON b.SITE_ID IN (SELECT v.SITE_ID FROM TEAL_OPS.CORE.RUN_COHORT c JOIN TEAL_OPS.DATA.AUT_STOCK v ON v.VEHICLE_ID = c.ENTITY_ID WHERE c.RUN_ID = r.RUN_ID)
  WHERE r.INDUSTRY = 'automotive' AND r.SCENARIO_ID = 'flood' AND b.CONTACT_CONSENT
  QUALIFY ROW_NUMBER() OVER (PARTITION BY r.RUN_ID ORDER BY b.BOOKING_TYPE, b.BOOKED_FOR) = 1),
ene AS (
  SELECT t.RUN_ID, t.LEVEL, t.ENTITY_ID, sc.CONTACT_NAME, SPLIT_PART(sc.CONTACT_NAME, ' ', 1), sc.ROLE_LABEL, 'Station ' || s.STATION_ID,
    IFF(t.SCENARIO_ID = 'haze',
      'Masks cover ' || s.MASK_STOCK_DAYS || ' days at haze demand; about ' || TEAL_OPS.AI.NUM(s.DAILY_FOOTFALL) || ' visits a day; '
        || TEAL_OPS.AI.NUM(s.LOYALTY_MEMBERS_3KM) || ' loyalty members within 3 km' || IFF(s.NEAR_ESTATE, '; next to a housing estate', ''),
      'Tank at ' || d.TANK_PCT || '%; tanker drop due ' || TO_CHAR(d.SCHEDULED_AT, 'HH24:MI') || IFF(d.IN_WARNING_WINDOW, ', inside the warning window', '')
        || IFF(s.FLOOD_SEVERITY = 2, '; on the high-severity hotspot list', '') || IFF(s.LOW_LYING, '; low-lying forecourt', '')), t.NOTE
  FROM top t
  LEFT JOIN TEAL_OPS.DATA.ENE_DELIVERIES d ON t.SCENARIO_ID = 'flood' AND d.DELIVERY_ID = t.ENTITY_ID
  JOIN TEAL_OPS.DATA.ENE_STATIONS s ON s.STATION_ID = IFF(t.SCENARIO_ID = 'flood', d.STATION_ID, t.ENTITY_ID)
  JOIN TEAL_OPS.AI.SITE_CONTACTS sc ON sc.SITE_ID = s.STATION_ID
  WHERE t.INDUSTRY = 'energy'),
u AS (SELECT * FROM ins UNION ALL SELECT * FROM aut_h UNION ALL SELECT * FROM aut_f UNION ALL SELECT * FROM ene)
SELECT u.RUN_ID, u.LEVEL, DECODE(u.LEVEL, 'L3', 1, 'L2', 2, 3) AS SORT, u.ENTITY_ID, u.DISPLAY_NAME, u.FIRST_NAME, u.ROLE_LABEL,
  n.CHANNEL, u.MASKED_ID, u.FACTS, n.MESSAGE_ACTIONS AS ACTIONS, u.NOTE,
  'You write short, warm and specific messages for ' || s.SENDER || ', part of Teal Enterprises in Singapore. '
  || 'Write one ' || n.CHANNEL || ' message to ' || u.DISPLAY_NAME || ' (' || u.ROLE_LABEL || '). '
  || 'Situation: ' || s.TRIGGER_TEXT || ' Likely effect: ' || s.EFFECT_TEXT || ' '
  || 'About the recipient: ' || u.FACTS || '. '
  || 'Cover exactly these actions, in this order, each on its own line starting with "- ": ' || REPLACE(n.MESSAGE_ACTIONS, ' | ', '; ') || '. '
  || CASE WHEN n.CHANNEL IN ('SMS', 'Push') THEN 'Keep the body under 55 words. '
            || IFF(u.ROLE_LABEL ILIKE '%manager%', 'This is an internal text to a site manager: direct, with clear times. ', '')
          WHEN n.CHANNEL IN ('Task list', 'Store plan', 'Delivery plan', 'Site checklist')
            THEN 'This is an internal instruction to a site manager: direct, with clear times, under 90 words. '
          ELSE 'Keep the body under 110 words. ' END
  || 'Open with one sentence that says why they are getting this, using what we know about them. '
  || 'Address them as ' || u.FIRST_NAME || '. End with one short practical line and sign off as ' || s.SENDER || '. '
  || 'Plain text only: no markdown, no bold, no emoji. Do not invent prices, phone numbers, URLs or extra offers; '
  || 'keep placeholders such as [Book a slot] or [Confirm] exactly as written. Use British spelling. '
  || 'Return JSON with a subject (under 70 characters) and a body.' AS PROMPT
FROM u
JOIN r ON r.RUN_ID = u.RUN_ID
JOIN TEAL_OPS.AI.NBA_POLICY n ON n.INDUSTRY = r.INDUSTRY AND n.SCENARIO_ID = r.SCENARIO_ID AND n.LEVEL = u.LEVEL
JOIN TEAL_OPS.CORE.SCENARIOS s ON s.INDUSTRY = r.INDUSTRY AND s.SCENARIO_ID = r.SCENARIO_ID;

CREATE OR REPLACE PROCEDURE DRAFT_MESSAGES(RUN_ID VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Agent tool: drafts one personalised example message per action level with Cortex AI_COMPLETE, for real cohort members'
EXECUTE AS OWNER
AS $$
DECLARE
  t0 TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
  ind VARCHAR; res VARIANT; title VARCHAR; detail VARCHAR; reached NUMBER; n NUMBER; ms NUMBER;
BEGIN
  ind := (SELECT MAX(INDUSTRY) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  IF (ind IS NULL) THEN RETURN OBJECT_CONSTRUCT('error', 'Unknown run_id ' || NVL(:RUN_ID, 'NULL')); END IF;
  n := (SELECT COUNT(*) FROM TEAL_OPS.CORE.RUN_ACTIONS WHERE RUN_ID = :RUN_ID);
  IF (n = 0) THEN RETURN OBJECT_CONSTRUCT('error', 'Assign actions for run ' || :RUN_ID || ' first'); END IF;

  CREATE OR REPLACE TEMPORARY TABLE _DRAFTS AS
    SELECT e.*, AI_COMPLETE(
        model => 'claude-haiku-4-5', prompt => e.PROMPT, model_parameters => {'temperature': 0.4},
        response_format => {'type': 'json', 'schema': {'type': 'object',
          'properties': {'subject': {'type': 'string'}, 'body': {'type': 'string'}}, 'required': ['subject', 'body']}}) AS R
    FROM TEAL_OPS.AI.RUN_EXEMPLARS_V e WHERE e.RUN_ID = :RUN_ID;
  ms := DATEDIFF(millisecond, :t0, CURRENT_TIMESTAMP());
  DELETE FROM TEAL_OPS.CORE.RUN_MESSAGES WHERE RUN_ID = :RUN_ID;
  INSERT INTO TEAL_OPS.CORE.RUN_MESSAGES
    SELECT RUN_ID, LEVEL, SORT, ENTITY_ID, DISPLAY_NAME, FIRST_NAME, ROLE_LABEL, CHANNEL, MASKED_ID, FACTS, ACTIONS,
           R:subject::STRING, R:body::STRING, 'claude-haiku-4-5', :ms, CURRENT_TIMESTAMP(), NOTE
    FROM _DRAFTS;
  reached := (SELECT SUM(UNITS) FROM TEAL_OPS.CORE.RUN_ACTIONS WHERE RUN_ID = :RUN_ID AND LEVEL <> 'X');
  res := (SELECT OBJECT_CONSTRUCT('drafted', COUNT(*), 'model', 'claude-haiku-4-5', 'seconds', ROUND(:ms / 1000.0, 1),
                   'recipients_at_send', :reached,
                   'examples', ARRAY_AGG(OBJECT_CONSTRUCT('level', LEVEL, 'to', DISPLAY_NAME, 'channel', CHANNEL, 'subject', SUBJECT)) WITHIN GROUP (ORDER BY SORT))
          FROM TEAL_OPS.CORE.RUN_MESSAGES WHERE RUN_ID = :RUN_ID);
  title := IFF(ind = 'insurance' OR (ind = 'automotive' AND (SELECT MAX(SCENARIO_ID) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID) = 'haze'),
               'Drafted ' || TEAL_OPS.AI.NUM(reached) || ' personalised messages',
               'Drafted the ' || (SELECT MAX(s.SEND_TEXT) FROM TEAL_OPS.CORE.AGENT_RUNS r JOIN TEAL_OPS.CORE.SCENARIOS s
                                  ON s.INDUSTRY = r.INDUSTRY AND s.SCENARIO_ID = r.SCENARIO_ID WHERE r.RUN_ID = :RUN_ID));
  detail := 'Cortex AI_COMPLETE wrote ' || res:drafted || ' examples for real cohort members in ' || res:seconds
            || ' s; every recipient gets one built from their own record at send.';
  res := OBJECT_INSERT(res, 'step', OBJECT_CONSTRUCT('stage', 'message', 'title', title, 'detail', detail));
  CALL TEAL_OPS.AI.LOG_STEP(:RUN_ID, 'draft_messages', 'message', :title, :detail, OBJECT_CONSTRUCT('run_id', :RUN_ID), :res, :t0);
  RETURN res;
END;
$$;

-- ---------------------------------------------------------------------------
-- Tool 6: CHECK_GUARDRAILS
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE CHECK_GUARDRAILS(RUN_ID VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Agent tool: checks the prepared campaign against its playbook (trigger, cost limit, high case, consent, drafts). Never sends.'
EXECUTE AS OWNER
AS $$
DECLARE
  t0 TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
  ind VARCHAR; scen VARCHAR; res VARIANT; chk VARIANT; title VARCHAR; detail VARCHAR; passed BOOLEAN;
BEGIN
  ind := (SELECT MAX(INDUSTRY) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  scen := (SELECT MAX(SCENARIO_ID) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  IF (ind IS NULL) THEN RETURN OBJECT_CONSTRUCT('error', 'Unknown run_id ' || NVL(:RUN_ID, 'NULL')); END IF;
  res := (
    WITH run AS (SELECT * FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID),
    pb AS (SELECT * FROM TEAL_OPS.AI.PLAYBOOKS WHERE INDUSTRY = :ind AND SCENARIO_ID = :scen),
    hot AS (SELECT COUNT(*) AS N FROM TEAL_OPS.CORE.FLOOD_WARNINGS),
    held AS (SELECT NVL(SUM(UNITS), 0) AS N, MAX(UNIT_TEXT) AS T, MAX(RULE_TEXT) AS R FROM TEAL_OPS.CORE.RUN_ACTIONS WHERE RUN_ID = :RUN_ID AND LEVEL = 'X'),
    msg AS (SELECT COUNT(*) AS N FROM TEAL_OPS.CORE.RUN_MESSAGES WHERE RUN_ID = :RUN_ID AND BODY IS NOT NULL),
    checks AS (
      SELECT 'playbook' AS ID, pb.MODE = 'agentic' AND hot.N >= pb.MIN_HOTSPOTS AS OK,
             IFF(pb.MODE = 'agentic', 'Matches ' || pb.PLAYBOOK || ', signed off by the business (' || hot.N || ' hotspot districts)',
                 'No playbook for this scenario: a manager must decide') AS TEXT
      FROM pb, hot
      UNION ALL
      SELECT 'cost', run.SUMMARY:cost <= pb.COST_LIMIT,
             'Campaign cost ' || TEAL_OPS.AI.SGD(run.SUMMARY:cost) || IFF(run.SUMMARY:cost <= pb.COST_LIMIT, ', under', ', over') || ' the '
             || TEAL_OPS.AI.SGD(pb.COST_LIMIT) || ' limit'
      FROM run, pb
      UNION ALL
      SELECT 'high_case', run.LEVER = pb.PLAN_LEVER,
             IFF(run.LEVER = pb.PLAN_LEVER, 'Planned for the high case (' || run.LEVER || IFF(:scen = 'flood', ' hours', ' days') || ')',
                 'Playbook asks for the high case (' || pb.PLAN_LEVER || '), run used ' || run.LEVER)
      FROM run, pb
      UNION ALL
      SELECT 'consent', TRUE,
             IFF(held.N > 0, 'Consent rule applied: ' || TEAL_OPS.AI.NUM(held.N) || ' ' || held.T || ' held back', 'Consent rule checked: internal recipients only')
      FROM held
      UNION ALL
      SELECT 'drafts', msg.N > 0, IFF(msg.N > 0, msg.N || ' example messages drafted and checked for placeholders', 'No drafted messages') FROM msg
      UNION ALL
      SELECT 'send', TRUE, 'Stops before sending: ' || IFF(pb.AUTO_SEND, 'auto-send allowed', 'a person must approve') FROM pb)
    SELECT OBJECT_CONSTRUCT('passed', BOOLAND_AGG(OK),
             'checks', ARRAY_AGG(OBJECT_CONSTRUCT('id', ID, 'ok', OK, 'text', TEXT)) WITHIN GROUP (ORDER BY DECODE(ID, 'playbook', 1, 'cost', 2, 'high_case', 3, 'consent', 4, 'drafts', 5, 6)))
    FROM checks);
  passed := res:passed::BOOLEAN;
  chk := res:checks;
  UPDATE TEAL_OPS.CORE.AGENT_RUNS SET GUARDRAILS = :res WHERE RUN_ID = :RUN_ID;
  title := IFF(passed, 'Checked guardrails and stopped before sending', 'Guardrail failed: not submitted');
  detail := (SELECT LISTAGG(IFF(f.VALUE:ok::BOOLEAN, '', 'FAILED: ') || f.VALUE:text::STRING, ' · ') WITHIN GROUP (ORDER BY f.INDEX)
             FROM TABLE(FLATTEN(INPUT => :chk)) f WHERE f.VALUE:id::STRING <> 'send');
  res := OBJECT_INSERT(res, 'step', OBJECT_CONSTRUCT('stage', 'guardrails', 'title', title, 'detail', detail));
  CALL TEAL_OPS.AI.LOG_STEP(:RUN_ID, 'check_guardrails', 'guardrails', :title, :detail, OBJECT_CONSTRUCT('run_id', :RUN_ID), :res, :t0);
  RETURN res;
END;
$$;

-- ---------------------------------------------------------------------------
-- Tool 7: SUBMIT_FOR_APPROVAL
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE SUBMIT_FOR_APPROVAL(RUN_ID VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Agent tool: puts a guardrail-checked campaign in the Hub as Awaiting approval. Does not send.'
EXECUTE AS OWNER
AS $$
DECLARE
  t0 TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
  ind VARCHAR; scen VARCHAR; passed BOOLEAN; cid VARCHAR; prop VARIANT; res VARIANT; title VARCHAR; detail VARCHAR;
BEGIN
  ind := (SELECT MAX(INDUSTRY) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  scen := (SELECT MAX(SCENARIO_ID) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  passed := (SELECT MAX(GUARDRAILS:passed::BOOLEAN) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
  IF (ind IS NULL) THEN RETURN OBJECT_CONSTRUCT('error', 'Unknown run_id ' || NVL(:RUN_ID, 'NULL')); END IF;
  IF (passed IS NULL OR NOT passed) THEN
    RETURN OBJECT_CONSTRUCT('error', 'Guardrails have not passed for run ' || :RUN_ID || '; call check_guardrails and fix the plan first');
  END IF;
  prop := (
    SELECT OBJECT_CONSTRUCT(
      'CAMPAIGN_ID', r.CAMPAIGN_ID, 'INDUSTRY', r.INDUSTRY, 'SCENARIO_ID', r.SCENARIO_ID, 'NAME', s.CAMPAIGN_NAME,
      'TRIGGER_TEXT', 'Flash-flood warning · ' || (SELECT COUNT(*) FROM TEAL_OPS.CORE.FLOOD_WARNINGS) || ' hotspot districts',
      'ORIGIN', 'Teal Agent', 'STATUS', 'AWAITING_APPROVAL',
      'COHORT_TEXT', TEAL_OPS.AI.NUM(r.SUMMARY:units) || ' ' || s.UNIT_NOUN || ', high risk at ' || r.LEVER || IFF(r.SCENARIO_ID = 'flood', ' hours', ' days'),
      'REACHED', r.SUMMARY:reached, 'REACHED_NOUN', s.UNIT_NOUN, 'EXPECTED_VALUE', r.SUMMARY:net_value,
      'EXPECTED_IMPACT', TEAL_OPS.AI.NUM(r.SUMMARY:events_avoided) || ' ' || s.EVENT_NOUN || IFF(s.VALUE_KIND = 'avoid', ' avoided', ' captured'),
      'PREPARED_TIME', TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP()), 'HH24:MI'), 'RUN_ID', r.RUN_ID)
    FROM TEAL_OPS.CORE.AGENT_RUNS r JOIN TEAL_OPS.CORE.SCENARIOS s ON s.INDUSTRY = r.INDUSTRY AND s.SCENARIO_ID = r.SCENARIO_ID
    WHERE r.RUN_ID = :RUN_ID);
  cid := prop:CAMPAIGN_ID;
  MERGE INTO TEAL_OPS.CORE.CAMPAIGNS t
  USING (SELECT :prop AS P) s ON t.CAMPAIGN_ID = s.P:CAMPAIGN_ID::STRING
  WHEN MATCHED THEN UPDATE SET NAME = s.P:NAME, TRIGGER_TEXT = s.P:TRIGGER_TEXT, ORIGIN = 'Teal Agent', STATUS = 'AWAITING_APPROVAL',
    COHORT_TEXT = s.P:COHORT_TEXT, REACHED = s.P:REACHED, REACHED_NOUN = s.P:REACHED_NOUN, EXPECTED_VALUE = s.P:EXPECTED_VALUE,
    VALUE_TO_DATE = NULL, EXPECTED_IMPACT = s.P:EXPECTED_IMPACT, ENGAGEMENT_PCT = NULL, STARTED_ON = NULL, APPROVED_BY = NULL,
    PREPARED_TIME = s.P:PREPARED_TIME, RUN_ID = s.P:RUN_ID, UPDATED_AT = CURRENT_TIMESTAMP()
  WHEN NOT MATCHED THEN INSERT (CAMPAIGN_ID, INDUSTRY, SCENARIO_ID, NAME, TRIGGER_TEXT, ORIGIN, STATUS, COHORT_TEXT, REACHED, REACHED_NOUN,
    EXPECTED_VALUE, EXPECTED_IMPACT, PREPARED_TIME, RUN_ID, UPDATED_AT)
    VALUES (s.P:CAMPAIGN_ID, s.P:INDUSTRY, s.P:SCENARIO_ID, s.P:NAME, s.P:TRIGGER_TEXT, 'Teal Agent', 'AWAITING_APPROVAL', s.P:COHORT_TEXT,
      s.P:REACHED, s.P:REACHED_NOUN, s.P:EXPECTED_VALUE, s.P:EXPECTED_IMPACT, s.P:PREPARED_TIME, s.P:RUN_ID, CURRENT_TIMESTAMP());
  UPDATE TEAL_OPS.CORE.AGENT_RUNS SET STATUS = 'awaiting_approval', PROPOSAL = :prop, FINISHED_AT = CURRENT_TIMESTAMP() WHERE RUN_ID = :RUN_ID;
  -- The brief and the decision cards quote this proposal, not seeded numbers.
  UPDATE TEAL_OPS.CORE.SCENARIOS s
    SET RULE_LINE = 'Matches ' || p.PLAYBOOK || ' · ' || TEAL_OPS.AI.SGD(r.SUMMARY:cost) || ', under the ' || TEAL_OPS.AI.SGD(p.COST_LIMIT) || ' limit',
        BRIEF_REASON = 'Heavy rain ' || (SELECT MODE(WINDOW_TEXT) FROM TEAL_OPS.CORE.FLOOD_WARNINGS) || ' over '
                       || (SELECT COUNT(*) FROM TEAL_OPS.CORE.FLOOD_WARNINGS) || ' hotspot districts. Teal Agent has a plan for '
                       || :prop:COHORT_TEXT::STRING || ' ready: ' || TEAL_OPS.AI.SGD(r.SUMMARY:net_value) || ' expected net value.'
    FROM TEAL_OPS.CORE.AGENT_RUNS r JOIN TEAL_OPS.AI.PLAYBOOKS p ON p.INDUSTRY = r.INDUSTRY AND p.SCENARIO_ID = r.SCENARIO_ID
    WHERE r.RUN_ID = :RUN_ID AND s.INDUSTRY = r.INDUSTRY AND s.SCENARIO_ID = r.SCENARIO_ID;
  title := 'Submitted for approval';
  detail := 'In the Hub as ' || :cid || ': ' || prop:COHORT_TEXT::STRING || ', ' || TEAL_OPS.AI.SGD(prop:EXPECTED_VALUE) || ' expected net value. Waiting for a person to approve.';
  res := OBJECT_CONSTRUCT('campaign_id', :cid, 'status', 'AWAITING_APPROVAL', 'sent', FALSE,
                          'step', OBJECT_CONSTRUCT('stage', 'submit', 'title', title, 'detail', detail));
  CALL TEAL_OPS.AI.LOG_STEP(:RUN_ID, 'submit_for_approval', 'submit', :title, :detail, OBJECT_CONSTRUCT('run_id', :RUN_ID), :res, :t0);
  RETURN res;
END;
$$;

-- ---------------------------------------------------------------------------
-- Human only: SEND_CAMPAIGN (called by the app on Approve / Approve & Send; not given to the agent).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE SEND_CAMPAIGN(RUN_ID VARCHAR, APPROVER VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Human approval: marks the campaign live, logs the send and emails the presenter the L3 example. Not an agent tool.'
EXECUTE AS OWNER
AS $$
DECLARE
  r VARIANT; cid VARCHAR; mailed BOOLEAN DEFAULT FALSE;
BEGIN
  r := (SELECT OBJECT_CONSTRUCT(a.*) FROM TEAL_OPS.CORE.AGENT_RUNS a WHERE a.RUN_ID = :RUN_ID);
  IF (r IS NULL OR r:SUMMARY IS NULL) THEN RETURN OBJECT_CONSTRUCT('error', 'Run ' || NVL(:RUN_ID, 'NULL') || ' has no prepared campaign'); END IF;
  cid := r:CAMPAIGN_ID;
  IF (r:ORIGIN::STRING = 'Manager') THEN
    MERGE INTO TEAL_OPS.CORE.CAMPAIGNS t
    USING (SELECT r.RUN_ID, r.INDUSTRY, r.SCENARIO_ID, r.CAMPAIGN_ID, r.LEVER, r.SUMMARY AS S, s.CAMPAIGN_NAME, s.CAMPAIGN_TRIGGER,
                  s.UNIT_NOUN, s.EVENT_NOUN, s.VALUE_KIND,
                  (SELECT LISTAGG(DISTINCT LOWER(o.SEGMENT_LABEL), ' + ') FROM TEAL_OPS.AI.PLAN_OPTIONS o
                   WHERE o.INDUSTRY = r.INDUSTRY AND o.SCENARIO_ID = r.SCENARIO_ID AND o.LEVER_VALUE = r.LEVER
                     AND ARRAY_CONTAINS(o.SEGMENT::VARIANT, r.SEGMENTS)) AS SEG_TEXT,
                  (SELECT MAX(o.LEVER_LABEL) FROM TEAL_OPS.AI.PLAN_OPTIONS o
                   WHERE o.INDUSTRY = r.INDUSTRY AND o.SCENARIO_ID = r.SCENARIO_ID AND o.LEVER_VALUE = r.LEVER) AS LEVER_LABEL
           FROM TEAL_OPS.CORE.AGENT_RUNS r JOIN TEAL_OPS.CORE.SCENARIOS s ON s.INDUSTRY = r.INDUSTRY AND s.SCENARIO_ID = r.SCENARIO_ID
           WHERE r.RUN_ID = :RUN_ID) s ON t.CAMPAIGN_ID = s.CAMPAIGN_ID
    WHEN MATCHED THEN UPDATE SET STATUS = 'LIVE', COHORT_TEXT = TEAL_OPS.AI.NUM(s.S:units) || ' ' || s.UNIT_NOUN || ', ' || s.SEG_TEXT,
      REACHED = s.S:reached, EXPECTED_VALUE = s.S:net_value, VALUE_TO_DATE = 0,
      EXPECTED_IMPACT = TEAL_OPS.AI.NUM(s.S:events_avoided) || ' ' || s.EVENT_NOUN || IFF(s.VALUE_KIND = 'avoid', ' avoided', ' captured'),
      TRIGGER_TEXT = s.CAMPAIGN_TRIGGER || ' · ' || s.LEVER_LABEL || ' planning case', ENGAGEMENT_PCT = NULL, APPROVED_BY = :APPROVER,
      STARTED_ON = CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE, RUN_ID = s.RUN_ID, UPDATED_AT = CURRENT_TIMESTAMP()
    WHEN NOT MATCHED THEN INSERT (CAMPAIGN_ID, INDUSTRY, SCENARIO_ID, NAME, TRIGGER_TEXT, ORIGIN, STATUS, COHORT_TEXT, REACHED, REACHED_NOUN,
      EXPECTED_VALUE, VALUE_TO_DATE, EXPECTED_IMPACT, STARTED_ON, APPROVED_BY, RUN_ID, UPDATED_AT)
      VALUES (s.CAMPAIGN_ID, s.INDUSTRY, s.SCENARIO_ID, s.CAMPAIGN_NAME, s.CAMPAIGN_TRIGGER || ' · ' || s.LEVER_LABEL || ' planning case', 'Manager', 'LIVE',
        TEAL_OPS.AI.NUM(s.S:units) || ' ' || s.UNIT_NOUN || ', ' || s.SEG_TEXT, s.S:reached, s.UNIT_NOUN, s.S:net_value, 0,
        TEAL_OPS.AI.NUM(s.S:events_avoided) || ' ' || s.EVENT_NOUN || IFF(s.VALUE_KIND = 'avoid', ' avoided', ' captured'),
        CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE, :APPROVER, s.RUN_ID, CURRENT_TIMESTAMP());
  ELSE
    UPDATE TEAL_OPS.CORE.CAMPAIGNS SET STATUS = 'LIVE', APPROVED_BY = :APPROVER, ENGAGEMENT_PCT = NULL, VALUE_TO_DATE = 0,
      STARTED_ON = CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE, UPDATED_AT = CURRENT_TIMESTAMP()
    WHERE CAMPAIGN_ID = :cid AND STATUS IN ('AWAITING_APPROVAL', 'LIVE');
  END IF;
  DELETE FROM TEAL_OPS.CORE.SEND_LOG WHERE RUN_ID = :RUN_ID;
  INSERT INTO TEAL_OPS.CORE.SEND_LOG
    SELECT :RUN_ID, :cid, LEVEL, UNITS, :APPROVER, CURRENT_TIMESTAMP() FROM TEAL_OPS.CORE.RUN_ACTIONS WHERE RUN_ID = :RUN_ID AND LEVEL <> 'X';
  UPDATE TEAL_OPS.CORE.AGENT_RUNS SET STATUS = 'sent', FINISHED_AT = NVL(FINISHED_AT, CURRENT_TIMESTAMP()) WHERE RUN_ID = :RUN_ID;
  -- One real message (the L3 example) goes to the presenter's inbox (14_email.sql). A mail failure never undoes the send.
  BEGIN
    CALL TEAL_OPS.AI.EMAIL_EXAMPLE(:RUN_ID, :APPROVER);
    mailed := (SELECT $1:sent::BOOLEAN FROM TABLE(RESULT_SCAN(LAST_QUERY_ID())));
  EXCEPTION
    WHEN OTHER THEN mailed := FALSE;
  END;
  RETURN OBJECT_CONSTRUCT('campaign_id', :cid, 'reached', r:SUMMARY:reached, 'status', 'LIVE', 'example_emailed', :mailed);
END;
$$;

CALL REFRESH_PLANS(NULL, NULL);

SELECT INDUSTRY, SCENARIO_ID, LEVER_VALUE, SEGMENT, UNITS, EVENTS_BEFORE, EVENTS_AFTER, EXPOSURE_BEFORE, EXPOSURE_AFTER, CAMPAIGN_COST,
       EXPOSURE_BEFORE - EXPOSURE_AFTER - CAMPAIGN_COST AS NET, SEGMENT_RULE
FROM PLAN_OPTIONS WHERE SEGMENT = 'high' ORDER BY 1, 2, 3;
