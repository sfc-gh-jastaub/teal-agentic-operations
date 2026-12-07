-- Teal Agentic Operations: what moves each haze risk score, from the models' own explanations.
--   ML.RISK_DRIVERS  per business x haze lever x input: share of the score's movement (mean |Shapley value|)
--                    and whether a higher input raises or lowers the score. Read by the Investigate page.
-- MODEL(...)!EXPLAIN returns Shapley values (Snowflake Model Registry explainability, SHAP on XGBoost):
-- how far each input pushed one entity's score away from the training background, in log-odds.
-- 3,000 sampled policyholders or customers per lever (every station for energy). Takes about a minute.
-- Re-run after retraining a model (07_models.sql). Only the haze inputs are reported: the flood ones are
-- zero for every haze row, so they shift every score equally and explain nothing about who is at risk.

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
USE SCHEMA TEAL_OPS.ML;

CREATE OR REPLACE TABLE RISK_DRIVERS (
  INDUSTRY STRING, SCENARIO_ID STRING, LEVER NUMBER, FEATURE STRING, LABEL STRING, DETAIL STRING,
  SHARE DOUBLE COMMENT 'Share of the mean |Shapley value| across the reported inputs at this lever',
  MEAN_ABS DOUBLE COMMENT 'Mean |Shapley value| (log-odds)',
  MEAN_SHAP DOUBLE COMMENT 'Mean Shapley value: below zero pulls the average score down, above zero pushes it up',
  DIRECTION STRING COMMENT 'up = a higher input raises the score, down = lowers it (sign of the input-Shapley correlation)',
  SAMPLE_N NUMBER, MODEL_NAME STRING, MODEL_VERSION STRING, EXPLAINED_AT TIMESTAMP_LTZ)
  COMMENT = 'Haze risk drivers from MODEL(...)!EXPLAIN (Shapley values) on a sample of each scored population';

CREATE OR REPLACE TEMPORARY TABLE _LABELS (INDUSTRY STRING, FEATURE STRING, LABEL STRING, DETAIL STRING) AS
SELECT * FROM VALUES
  ('insurance', 'LEVER', 'Length of haze', 'Longer haze scores higher (set in Plan)'),
  ('insurance', 'ASTHMA', 'Asthma', 'On the policyholder''s health record'),
  ('insurance', 'AGE', 'Age', 'Older policyholders score higher'),
  ('insurance', 'REGION_PSI', 'Air quality where they live', 'Today''s peak PSI forecast for their region'),
  ('insurance', 'OTHER_CHRONIC', 'Other chronic condition', 'Any other long-term condition on record'),
  ('insurance', 'COPD', 'COPD', 'Chronic lung disease'),
  ('insurance', 'REFILL_DUE_SOON', 'Inhaler refill due', 'Within the next 30 days'),
  ('insurance', 'PRIOR_HAZE_ADMISSION', 'Admitted in a past haze', 'Hospital stay in an earlier haze episode'),
  ('automotive', 'LEVER', 'Length of haze', 'Longer haze scores higher (set in Plan)'),
  ('automotive', 'MONTHS_SINCE_FILTER', 'Months since cabin-filter change', 'Older filters clog first'),
  ('automotive', 'CAR_AGE', 'Car age', 'Older cars need the job sooner'),
  ('automotive', 'REGION_PSI', 'Air quality where they drive', 'Today''s peak PSI forecast for their region'),
  ('automotive', 'AIRCON_COMPLAINT', 'Past air-con complaint', 'On the customer''s service record'),
  ('energy', 'LEVER', 'Length of haze', 'Longer haze scores higher (set in Plan)'),
  ('energy', 'MASK_STOCK_DAYS', 'Days of mask stock', 'Fewer days on the shelf scores higher'),
  ('energy', 'REGION_PSI', 'Air quality at the station', 'Today''s peak PSI forecast for its region'),
  ('energy', 'DAILY_FOOTFALL', 'Daily footfall', 'Busier stores sell out sooner'),
  ('energy', 'NEAR_ESTATE', 'Near housing estates', 'Walk-in demand from nearby homes')
  t(INDUSTRY, FEATURE, LABEL, DETAIL);

CREATE OR REPLACE TEMPORARY TABLE _SHAP (INDUSTRY STRING, LEVER NUMBER, ENTITY_ID STRING, FEATURE STRING, X DOUBLE, SHAP DOUBLE);

INSERT INTO _SHAP
WITH s AS (SELECT * FROM TEAL_OPS.DATA.SCORING_INS_V WHERE SCENARIO_ID = 'haze' ORDER BY HASH(ENTITY_ID) LIMIT 3000)
SELECT 'insurance', g.LEVER, s.ENTITY_ID, f.KEY, f.VALUE:v::DOUBLE, f.VALUE:s::DOUBLE
FROM s JOIN LEVER_GRID g ON g.INDUSTRY = 'insurance' AND g.SCENARIO_ID = 'haze',
  TABLE(MODEL(TEAL_OPS.ML.TEAL_INS_RISK, V1)!EXPLAIN(s.IS_FLOOD, g.LEVER::DOUBLE, s.AGE, s.ASTHMA, s.COPD, s.OTHER_CHRONIC, s.PRIOR_HAZE_ADMISSION,
        s.REFILL_DUE_SOON, s.REGION_PSI, s.CAR_AGE, s.DRIVES_PEAK, s.HOME_FLOOD_SEV, s.COMMUTE_FLOOD_SEV)) e,
  LATERAL FLATTEN(INPUT => OBJECT_CONSTRUCT(
    'LEVER', OBJECT_CONSTRUCT('v', g.LEVER, 's', e.LEVER_EXPLANATION),
    'AGE', OBJECT_CONSTRUCT('v', s.AGE, 's', e.AGE_EXPLANATION),
    'ASTHMA', OBJECT_CONSTRUCT('v', s.ASTHMA, 's', e.ASTHMA_EXPLANATION),
    'COPD', OBJECT_CONSTRUCT('v', s.COPD, 's', e.COPD_EXPLANATION),
    'OTHER_CHRONIC', OBJECT_CONSTRUCT('v', s.OTHER_CHRONIC, 's', e.OTHER_CHRONIC_EXPLANATION),
    'PRIOR_HAZE_ADMISSION', OBJECT_CONSTRUCT('v', s.PRIOR_HAZE_ADMISSION, 's', e.PRIOR_HAZE_ADMISSION_EXPLANATION),
    'REFILL_DUE_SOON', OBJECT_CONSTRUCT('v', s.REFILL_DUE_SOON, 's', e.REFILL_DUE_SOON_EXPLANATION),
    'REGION_PSI', OBJECT_CONSTRUCT('v', s.REGION_PSI, 's', e.REGION_PSI_EXPLANATION))) f;

INSERT INTO _SHAP
WITH s AS (SELECT * FROM TEAL_OPS.DATA.SCORING_AUT_V WHERE SCENARIO_ID = 'haze' ORDER BY HASH(ENTITY_ID) LIMIT 3000)
SELECT 'automotive', g.LEVER, s.ENTITY_ID, f.KEY, f.VALUE:v::DOUBLE, f.VALUE:s::DOUBLE
FROM s JOIN LEVER_GRID g ON g.INDUSTRY = 'automotive' AND g.SCENARIO_ID = 'haze',
  TABLE(MODEL(TEAL_OPS.ML.TEAL_AUT_RISK, V1)!EXPLAIN(s.IS_FLOOD, g.LEVER::DOUBLE, s.MONTHS_SINCE_FILTER, s.CAR_AGE, s.AIRCON_COMPLAINT, s.REGION_PSI,
        s.SITE_FLOOD_SEV, s.DECK_RANK)) e,
  LATERAL FLATTEN(INPUT => OBJECT_CONSTRUCT(
    'LEVER', OBJECT_CONSTRUCT('v', g.LEVER, 's', e.LEVER_EXPLANATION),
    'MONTHS_SINCE_FILTER', OBJECT_CONSTRUCT('v', s.MONTHS_SINCE_FILTER, 's', e.MONTHS_SINCE_FILTER_EXPLANATION),
    'CAR_AGE', OBJECT_CONSTRUCT('v', s.CAR_AGE, 's', e.CAR_AGE_EXPLANATION),
    'AIRCON_COMPLAINT', OBJECT_CONSTRUCT('v', s.AIRCON_COMPLAINT, 's', e.AIRCON_COMPLAINT_EXPLANATION),
    'REGION_PSI', OBJECT_CONSTRUCT('v', s.REGION_PSI, 's', e.REGION_PSI_EXPLANATION))) f;

INSERT INTO _SHAP
SELECT 'energy', g.LEVER, s.ENTITY_ID, f.KEY, f.VALUE:v::DOUBLE, f.VALUE:s::DOUBLE
FROM TEAL_OPS.DATA.SCORING_ENE_V s JOIN LEVER_GRID g ON g.INDUSTRY = 'energy' AND g.SCENARIO_ID = 'haze',
  TABLE(MODEL(TEAL_OPS.ML.TEAL_ENE_RISK, V1)!EXPLAIN(s.IS_FLOOD, g.LEVER::DOUBLE, s.MASK_STOCK_DAYS, s.DAILY_FOOTFALL, s.NEAR_ESTATE, s.REGION_PSI,
        s.STATION_FLOOD_SEV, s.LOW_LYING, s.TANK_PCT, s.DROP_OFFSET_H)) e,
  LATERAL FLATTEN(INPUT => OBJECT_CONSTRUCT(
    'LEVER', OBJECT_CONSTRUCT('v', g.LEVER, 's', e.LEVER_EXPLANATION),
    'MASK_STOCK_DAYS', OBJECT_CONSTRUCT('v', s.MASK_STOCK_DAYS, 's', e.MASK_STOCK_DAYS_EXPLANATION),
    'DAILY_FOOTFALL', OBJECT_CONSTRUCT('v', s.DAILY_FOOTFALL, 's', e.DAILY_FOOTFALL_EXPLANATION),
    'NEAR_ESTATE', OBJECT_CONSTRUCT('v', s.NEAR_ESTATE, 's', e.NEAR_ESTATE_EXPLANATION),
    'REGION_PSI', OBJECT_CONSTRUCT('v', s.REGION_PSI, 's', e.REGION_PSI_EXPLANATION))) f
WHERE s.SCENARIO_ID = 'haze';

INSERT INTO RISK_DRIVERS
WITH dir AS (SELECT INDUSTRY, FEATURE, CORR(X, SHAP) AS C FROM _SHAP GROUP BY 1, 2),
agg AS (
  SELECT INDUSTRY, LEVER, FEATURE, AVG(ABS(SHAP)) AS MEAN_ABS, AVG(SHAP) AS MEAN_SHAP, COUNT(DISTINCT ENTITY_ID) AS N
  FROM _SHAP GROUP BY 1, 2, 3)
SELECT a.INDUSTRY, 'haze', a.LEVER, a.FEATURE, l.LABEL, l.DETAIL,
  a.MEAN_ABS / SUM(a.MEAN_ABS) OVER (PARTITION BY a.INDUSTRY, a.LEVER), a.MEAN_ABS, a.MEAN_SHAP,
  IFF(d.C >= 0, 'up', 'down'), a.N,
  DECODE(a.INDUSTRY, 'insurance', 'TEAL_OPS.ML.TEAL_INS_RISK', 'automotive', 'TEAL_OPS.ML.TEAL_AUT_RISK', 'TEAL_OPS.ML.TEAL_ENE_RISK'), 'V1',
  CURRENT_TIMESTAMP()
FROM agg a
JOIN dir d ON d.INDUSTRY = a.INDUSTRY AND d.FEATURE = a.FEATURE
JOIN _LABELS l ON l.INDUSTRY = a.INDUSTRY AND l.FEATURE = a.FEATURE;

SELECT INDUSTRY, LEVER, LABEL, ROUND(SHARE * 100, 1) AS PCT, DIRECTION, ROUND(MEAN_SHAP, 3) AS MEAN_SHAP, SAMPLE_N
FROM RISK_DRIVERS ORDER BY INDUSTRY, LEVER, SHARE DESC;
