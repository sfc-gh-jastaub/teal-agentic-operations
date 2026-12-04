-- Teal Agentic Operations: dashboard KPIs, trend and brief numbers computed through the semantic views.
-- REFRESH_KPIS() queries SV_INSURANCE_OPS / SV_AUTOMOTIVE_OPS / SV_ENERGY_OPS with SEMANTIC_VIEW() and
-- rewrites CORE.KPIS, CORE.DAILY_METRIC and the model-driven CORE.BRIEF_STATS rows. Runs each morning.

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
USE SCHEMA TEAL_OPS.AI;

CREATE OR REPLACE FUNCTION PCT1(V DOUBLE) RETURNS STRING AS $$ TO_CHAR(ROUND(V * 100, 1), 'FM990.0') || '%' $$;
CREATE OR REPLACE FUNCTION SIGNED_PCT(V DOUBLE) RETURNS STRING
AS $$ IFF(V >= 0, '+', CHR(8722)) || TO_CHAR(ROUND(ABS(V) * 100, 1), 'FM990.0') || '%' $$;
CREATE OR REPLACE FUNCTION SIGNED_PP(V DOUBLE) RETURNS STRING
AS $$ IFF(V >= 0, '+', CHR(8722)) || TO_CHAR(ROUND(ABS(V) * 100, 1), 'FM990.0') || ' pp' $$;
CREATE OR REPLACE FUNCTION SGD1(V DOUBLE) RETURNS STRING
AS $$ CASE WHEN ABS(V) >= 1e6 THEN 'S$' || TO_CHAR(ROUND(V / 1e6, 1), 'FM9990.0') || 'M'
           WHEN ABS(V) >= 1e3 THEN 'S$' || TO_CHAR(ROUND(V / 1e3)) || 'k' ELSE 'S$' || TO_CHAR(ROUND(V)) END $$;

CREATE OR REPLACE PROCEDURE REFRESH_KPIS()
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Recomputes dashboard KPIs, sparklines, trend and brief numbers from the semantic views'
EXECUTE AS OWNER
AS $$
DECLARE
  t0 TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP();
  v1 DOUBLE; v2 DOUBLE; v3 DOUBLE; v4 DOUBLE; s1 ARRAY; s2 ARRAY; s3 ARRAY; s4 ARRAY; t1 STRING; t2 STRING;
BEGIN
  CREATE OR REPLACE TEMPORARY TABLE _KPI (INDUSTRY STRING, SORT NUMBER, KPI_ID STRING, LABEL STRING, VALUE_TEXT STRING, DELTA_TEXT STRING,
    DELTA_DIR STRING, DELTA_TONE STRING, COMPARE_TEXT STRING, SUB_TEXT STRING, SPARK ARRAY);

  -- ---------------- Insurance ----------------
  v1 := (SELECT PREMIUM_WRITTEN FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.premium_written WHERE daily.this_year));
  v2 := (SELECT PREMIUM_VS_PLAN FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.premium_vs_plan WHERE daily.this_year));
  s1 := (SELECT ARRAY_AGG(ROUND(PREMIUM_WRITTEN / 1e6, 2)) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS DIMENSIONS FLOOR(daily.days_ago / 7) AS WK METRICS daily.premium_written WHERE daily.days_ago < 84));
  INSERT INTO _KPI SELECT 'insurance', 1, 'premium', 'Premium vs plan', TEAL_OPS.AI.SGD1(:v1), TEAL_OPS.AI.SIGNED_PCT(:v2),
    IFF(:v2 >= 0, 'up', 'down'), IFF(:v2 >= 0, 'good', 'bad'), 'vs plan, year to date', 'Written premium, health and motor', :s1;

  v1 := (SELECT LOSS_RATIO FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.loss_ratio WHERE daily.days_ago < 365));
  v2 := (SELECT LOSS_RATIO FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.loss_ratio WHERE daily.days_ago BETWEEN 365 AND 729));
  t1 := (SELECT LISTAGG(LINE || ' ' || TEAL_OPS.AI.PCT1(LOSS_RATIO), ' · ') WITHIN GROUP (ORDER BY LINE)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS DIMENSIONS daily.line METRICS daily.loss_ratio WHERE daily.days_ago < 365));
  s1 := (SELECT ARRAY_AGG(ROUND(LOSS_RATIO * 100, 1)) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS DIMENSIONS FLOOR(daily.days_ago / 30) AS WK METRICS daily.loss_ratio WHERE daily.days_ago < 360));
  INSERT INTO _KPI SELECT 'insurance', 2, 'loss_ratio', 'Loss ratio', TEAL_OPS.AI.PCT1(:v1), TEAL_OPS.AI.SIGNED_PP(:v1 - :v2),
    IFF(:v1 >= :v2, 'up', 'down'), IFF(:v1 >= :v2, 'bad', 'good'), 'vs prior 12 months', :t1, :s1;

  v1 := (SELECT CLAIMS_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.claims_count WHERE daily.days_ago < 7));
  v2 := (SELECT CLAIMS_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.claims_count WHERE daily.days_ago BETWEEN 7 AND 13));
  t1 := (SELECT LISTAGG(LINE || ' ' || TEAL_OPS.AI.NUM(CLAIMS_COUNT), ' · ') WITHIN GROUP (ORDER BY LINE)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS DIMENSIONS daily.line METRICS daily.claims_count WHERE daily.days_ago < 7));
  s1 := (SELECT ARRAY_AGG(CLAIMS_COUNT) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS DIMENSIONS FLOOR(daily.days_ago / 7) AS WK METRICS daily.claims_count WHERE daily.days_ago < 84));
  INSERT INTO _KPI SELECT 'insurance', 3, 'claims_week', 'Claims this week', TEAL_OPS.AI.NUM(:v1), TEAL_OPS.AI.SIGNED_PCT(:v1 / :v2 - 1),
    IFF(:v1 >= :v2, 'up', 'down'), IFF(:v1 >= :v2, 'bad', 'good'), 'vs prior 7 days', :t1, :s1;

  v1 := (SELECT RETENTION_RATE FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.retention_rate WHERE daily.days_ago < 365));
  v2 := (SELECT RETENTION_RATE FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.retention_rate WHERE daily.days_ago BETWEEN 365 AND 729));
  s1 := (SELECT ARRAY_AGG(ROUND(RETENTION_RATE * 100, 1)) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS DIMENSIONS FLOOR(daily.days_ago / 30) AS WK METRICS daily.retention_rate WHERE daily.days_ago < 360));
  INSERT INTO _KPI SELECT 'insurance', 4, 'retention', 'Retention', TEAL_OPS.AI.PCT1(:v1), TEAL_OPS.AI.SIGNED_PP(:v1 - :v2),
    IFF(:v1 >= :v2, 'up', 'down'), IFF(:v1 >= :v2, 'good', 'bad'), 'rolling 12 months', 'Policies renewed on time', :s1;

  -- ---------------- Automotive ----------------
  v1 := (SELECT UNITS_SOLD FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS daily.units_sold WHERE daily.days_ago < 30));
  v2 := (SELECT UNITS_TARGET FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS daily.units_target WHERE daily.days_ago < 30));
  v3 := (SELECT SALES_REVENUE FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS daily.sales_revenue WHERE daily.days_ago < 30));
  s1 := (SELECT ARRAY_AGG(UNITS_SOLD) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS DIMENSIONS FLOOR(daily.days_ago / 7) AS WK METRICS daily.units_sold WHERE daily.days_ago < 84));
  INSERT INTO _KPI SELECT 'automotive', 1, 'sales', 'Sales vs target', TEAL_OPS.AI.NUM(:v1) || ' units', TEAL_OPS.AI.SIGNED_PCT(:v1 / :v2 - 1),
    IFF(:v1 >= :v2, 'up', 'down'), IFF(:v1 >= :v2, 'good', 'bad'), 'vs target, last 30 days',
    'Target ' || TEAL_OPS.AI.NUM(:v2) || ' units · ' || TEAL_OPS.AI.SGD1(:v3) || ' revenue', :s1;

  v1 := (SELECT STOCK_VALUE_DAILY FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS daily.stock_value_daily WHERE daily.days_ago = 0));
  v2 := (SELECT STOCK_VALUE_DAILY FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS daily.stock_value_daily WHERE daily.days_ago = 30));
  v3 := (SELECT VEHICLE_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS stock.vehicle_count));
  v4 := (SELECT SITE_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS sites.site_count));
  s1 := (SELECT ARRAY_AGG(ROUND(STOCK_VALUE_DAILY / 1e6, 1)) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS DIMENSIONS FLOOR(daily.days_ago / 7) AS WK METRICS daily.stock_value_daily WHERE daily.days_ago < 84));
  INSERT INTO _KPI SELECT 'automotive', 2, 'stock', 'Stock value on lots', TEAL_OPS.AI.SGD1(:v1), TEAL_OPS.AI.SIGNED_PCT(:v1 / :v2 - 1),
    IFF(:v1 >= :v2, 'up', 'down'), 'neutral', 'vs last month', TEAL_OPS.AI.NUM(:v3) || ' vehicles across ' || :v4 || ' sites', :s1;

  v1 := (SELECT BOOKING_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS bookings.booking_count));
  v2 := (SELECT SERVICE_JOBS FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS daily.service_jobs WHERE daily.days_ago < 7));
  s1 := (SELECT ARRAY_AGG(SERVICE_JOBS) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS DIMENSIONS FLOOR(daily.days_ago / 7) AS WK METRICS daily.service_jobs WHERE daily.days_ago < 84));
  INSERT INTO _KPI SELECT 'automotive', 3, 'service', 'Service bookings', TEAL_OPS.AI.NUM(:v1), TEAL_OPS.AI.SIGNED_PCT(:v1 / :v2 - 1),
    IFF(:v1 >= :v2, 'up', 'down'), IFF(:v1 >= :v2, 'good', 'bad'), 'next 7 days vs last 7', TEAL_OPS.AI.NUM(:v2) || ' jobs done last 7 days', :s1;

  v1 := (SELECT VEHICLES_AT_RISK FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS stock_risk.vehicles_at_risk WHERE stock_risk.stock_planning_case));
  v2 := (SELECT COUNT(*) FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS DIMENSIONS sites.site_id METRICS stock_risk.vehicles_at_risk
         WHERE stock_risk.stock_planning_case) WHERE VEHICLES_AT_RISK > 0);
  INSERT INTO _KPI SELECT 'automotive', 4, 'weather', 'Vehicles at weather risk', TEAL_OPS.AI.NUM(:v1), '+' || TEAL_OPS.AI.NUM(:v1),
    'up', 'bad', 'flash-flood warning today', 'TEAL_AUT_RISK high case · ' || :v2 || ' sites',
    ARRAY_CONSTRUCT(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, :v1);

  -- ---------------- Energy ----------------
  v1 := (SELECT FUEL_LITRES / 7 FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS daily.fuel_litres WHERE daily.days_ago < 7));
  v2 := (SELECT FUEL_PLAN / 7 FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS daily.fuel_plan WHERE daily.days_ago < 7));
  v3 := (SELECT STATION_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS stations.station_count));
  s1 := (SELECT ARRAY_AGG(ROUND(FUEL_LITRES / 7e6, 3)) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS DIMENSIONS FLOOR(daily.days_ago / 7) AS WK METRICS daily.fuel_litres WHERE daily.days_ago < 84));
  INSERT INTO _KPI SELECT 'energy', 1, 'fuel', 'Fuel volume vs plan', TO_CHAR(ROUND(:v1 / 1e6, 2), 'FM990.00') || 'M L/day',
    TEAL_OPS.AI.SIGNED_PCT(:v1 / :v2 - 1), IFF(:v1 >= :v2, 'up', 'down'), IFF(:v1 >= :v2, 'good', 'bad'), 'vs plan, 7-day average',
    :v3 || ' stations · ' || ROUND(100 * :v1 / :v2) || '% of plan', :s1;

  v1 := (SELECT STORE_SALES / 28 FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS daily.store_sales WHERE daily.days_ago < 28));
  v2 := (SELECT STORE_SALES / 28 FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS daily.store_sales WHERE daily.days_ago BETWEEN 28 AND 55));
  v3 := (SELECT STORE_BUDGET / 28 FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS daily.store_budget WHERE daily.days_ago < 28));
  s1 := (SELECT ARRAY_AGG(ROUND(STORE_SALES / 7e3, 1)) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS DIMENSIONS FLOOR(daily.days_ago / 7) AS WK METRICS daily.store_sales WHERE daily.days_ago < 84));
  INSERT INTO _KPI SELECT 'energy', 2, 'store', 'Convenience store sales', TEAL_OPS.AI.SGD1(:v1) || '/day', TEAL_OPS.AI.SIGNED_PCT(:v1 / :v2 - 1),
    IFF(:v1 >= :v2, 'up', 'down'), IFF(:v1 >= :v2, 'good', 'bad'), 'vs prior 4 weeks', 'Budget ' || TEAL_OPS.AI.SGD1(:v3) || '/day', :s1;

  v1 := (SELECT STOCKOUT_RATE FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS daily.stockout_rate WHERE daily.days_ago < 7));
  v2 := (SELECT STOCKOUT_RATE FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS daily.stockout_rate WHERE daily.days_ago BETWEEN 7 AND 34));
  s1 := (SELECT ARRAY_AGG(ROUND(STOCKOUT_RATE * 100, 2)) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS DIMENSIONS FLOOR(daily.days_ago / 7) AS WK METRICS daily.stockout_rate WHERE daily.days_ago < 84));
  INSERT INTO _KPI SELECT 'energy', 3, 'stockouts', 'Stock-outs', TEAL_OPS.AI.PCT1(:v1), TEAL_OPS.AI.SIGNED_PP(:v1 - :v2),
    IFF(:v1 >= :v2, 'up', 'down'), IFF(:v1 >= :v2, 'bad', 'good'), 'of SKUs, last 7 days', 'Masks and eye drops lead', :s1;

  v1 := (SELECT ON_TIME_RATE FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS daily.on_time_rate WHERE daily.days_ago < 30));
  v2 := (SELECT ON_TIME_RATE FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS daily.on_time_rate WHERE daily.days_ago BETWEEN 30 AND 59));
  v3 := (SELECT DELIVERY_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS deliveries.delivery_count));
  s1 := (SELECT ARRAY_AGG(ROUND(ON_TIME_RATE * 100, 1)) WITHIN GROUP (ORDER BY WK DESC)
         FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS DIMENSIONS FLOOR(daily.days_ago / 7) AS WK METRICS daily.on_time_rate WHERE daily.days_ago < 84));
  INSERT INTO _KPI SELECT 'energy', 4, 'deliveries', 'Deliveries on time', TEAL_OPS.AI.PCT1(:v1), TEAL_OPS.AI.SIGNED_PP(:v1 - :v2),
    IFF(:v1 >= :v2, 'up', 'down'), IFF(:v1 >= :v2, 'good', 'bad'), 'last 30 days', :v3 || ' tanker drops due today', :s1;

  DELETE FROM TEAL_OPS.CORE.KPIS;
  INSERT INTO TEAL_OPS.CORE.KPIS SELECT * FROM _KPI;

  -- ---------------- Trend: 90 days, S$ thousands per day ----------------
  DELETE FROM TEAL_OPS.CORE.DAILY_METRIC;
  INSERT INTO TEAL_OPS.CORE.DAILY_METRIC
    SELECT 'insurance', -DAYS_AGO, ROUND(CLAIMS_COST / 1e3, 1), ROUND(CLAIMS_BUDGET / 1e3, 1)
    FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS DIMENSIONS daily.days_ago METRICS daily.claims_cost, daily.claims_budget WHERE daily.days_ago < 90);
  INSERT INTO TEAL_OPS.CORE.DAILY_METRIC
    SELECT 'automotive', -DAYS_AGO, ROUND(SERVICE_REVENUE / 1e3, 1), ROUND(SERVICE_BUDGET / 1e3, 1)
    FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS DIMENSIONS daily.days_ago METRICS daily.service_revenue, daily.service_budget WHERE daily.days_ago < 90);
  INSERT INTO TEAL_OPS.CORE.DAILY_METRIC
    SELECT 'energy', -DAYS_AGO, ROUND(STORE_SALES / 1e3, 1), ROUND(STORE_BUDGET / 1e3, 1)
    FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS DIMENSIONS daily.days_ago METRICS daily.store_sales, daily.store_budget WHERE daily.days_ago < 90);

  -- ---------------- Morning brief numbers that come from the models ----------------
  v1 := (SELECT CLAIMS_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.claims_count WHERE daily.days_ago < 7 AND daily.line = 'Health'));
  v2 := (SELECT CLAIMS_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_INSURANCE_OPS METRICS daily.claims_count WHERE daily.days_ago BETWEEN 7 AND 13 AND daily.line = 'Health'));
  UPDATE TEAL_OPS.CORE.BRIEF_STATS SET VALUE_TEXT = TEAL_OPS.AI.NUM(:v1), SUB_TEXT = TEAL_OPS.AI.SIGNED_PCT(:v1 / :v2 - 1) || ' vs prior 7 days'
    WHERE INDUSTRY = 'insurance' AND SORT = 1;
  v1 := (SELECT MAX(PSI_PEAK) FROM TEAL_OPS.DATA.REGION_PSI_TODAY);
  t1 := (SELECT MAX_BY(REGION, PSI_PEAK) FROM TEAL_OPS.DATA.REGION_PSI_TODAY);
  UPDATE TEAL_OPS.CORE.BRIEF_STATS SET VALUE_TEXT = TO_CHAR(:v1), SUB_TEXT = :t1 || ' · ' || IFF(:v1 > 200, 'Very unhealthy', IFF(:v1 > 100, 'Unhealthy', 'Moderate'))
    WHERE SORT = 3;
  v1 := (SELECT COUNT(*) FROM TEAL_OPS.CORE.FLOOD_WARNINGS);
  UPDATE TEAL_OPS.CORE.BRIEF_STATS SET VALUE_TEXT = TO_CHAR(:v1) WHERE INDUSTRY = 'insurance' AND SORT = 4;
  v1 := (SELECT CUSTOMERS_AT_RISK FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS customer_risk.customers_at_risk WHERE customer_risk.customer_planning_case));
  UPDATE TEAL_OPS.CORE.BRIEF_STATS SET LABEL = 'Customers at haze risk', VALUE_TEXT = TEAL_OPS.AI.NUM(:v1), SUB_TEXT = 'TEAL_AUT_RISK, 7-day haze'
    WHERE INDUSTRY = 'automotive' AND SORT = 2;
  v1 := (SELECT VEHICLES_AT_RISK FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS METRICS stock_risk.vehicles_at_risk WHERE stock_risk.stock_planning_case));
  v2 := (SELECT COUNT(*) FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_AUTOMOTIVE_OPS DIMENSIONS sites.site_id METRICS stock_risk.vehicles_at_risk
         WHERE stock_risk.stock_planning_case) WHERE VEHICLES_AT_RISK > 0);
  UPDATE TEAL_OPS.CORE.BRIEF_STATS SET VALUE_TEXT = TEAL_OPS.AI.NUM(:v1), SUB_TEXT = 'at ' || :v2 || ' sites' WHERE INDUSTRY = 'automotive' AND SORT = 4;
  v1 := (SELECT STATIONS_AT_RISK FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS station_risk.stations_at_risk WHERE station_risk.station_planning_case));
  v2 := (SELECT STATION_COUNT FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS stations.station_count));
  UPDATE TEAL_OPS.CORE.BRIEF_STATS SET VALUE_TEXT = TO_CHAR(:v1), SUB_TEXT = 'of ' || :v2 WHERE INDUSTRY = 'energy' AND SORT = 2;
  v1 := (SELECT DROPS_AT_RISK FROM SEMANTIC_VIEW(TEAL_OPS.AI.SV_ENERGY_OPS METRICS delivery_risk.drops_at_risk WHERE delivery_risk.delivery_planning_case));
  v2 := (SELECT COUNT(DISTINCT d.STATION_ID) FROM TEAL_OPS.AI.ENTITY_RISK r JOIN TEAL_OPS.DATA.ENE_DELIVERIES d ON d.DELIVERY_ID = r.ENTITY_ID
         WHERE r.INDUSTRY = 'energy' AND r.SCENARIO_ID = 'flood' AND r.IS_PLANNING_CASE AND r.SEGMENT = 'high');
  UPDATE TEAL_OPS.CORE.BRIEF_STATS SET LABEL = 'Drops at flood risk', VALUE_TEXT = TO_CHAR(:v1), SUB_TEXT = 'at ' || :v2 || ' stations'
    WHERE INDUSTRY = 'energy' AND SORT = 4;

  RETURN OBJECT_CONSTRUCT('kpis', (SELECT COUNT(*) FROM TEAL_OPS.CORE.KPIS), 'trend_days', (SELECT COUNT(*) FROM TEAL_OPS.CORE.DAILY_METRIC),
                          'seconds', DATEDIFF(millisecond, :t0, CURRENT_TIMESTAMP()) / 1000.0);
END;
$$;

CALL REFRESH_KPIS();
SELECT INDUSTRY, LABEL, VALUE_TEXT, DELTA_TEXT, DELTA_TONE, COMPARE_TEXT, SUB_TEXT, ARRAY_SIZE(SPARK) AS PTS FROM TEAL_OPS.CORE.KPIS ORDER BY INDUSTRY, SORT;
