-- Teal Agentic Operations: one semantic view per business (TEAL_OPS.AI.SV_*_OPS).
-- Used three ways: Cortex Analyst inside the agents (Ask, and the agent's own lookups), the
-- dashboard KPIs (REFRESH_KPIS queries them with SEMANTIC_VIEW()), and anyone in Snowsight.

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
USE SCHEMA TEAL_OPS.AI;

-- Thin per-business views so each semantic view only sees its own rows.
CREATE OR REPLACE VIEW TEAL_OPS.DATA.FLOOD_WARNINGS_V AS
SELECT DISTRICT, SEVERITY, WINDOW_TEXT FROM TEAL_OPS.CORE.FLOOD_WARNINGS;

CREATE OR REPLACE VIEW TEAL_OPS.DATA.INS_RISK_V AS
SELECT ENTITY_ID AS POLICYHOLDER_ID, SCENARIO_ID, LEVER, SEGMENT, P AS RISK_SCORE, EVENTS AS EXPECTED_EVENTS, EXPOSURE AS EXPOSURE_SGD,
       LEVEL AS ACTION_LEVEL, COST AS ACTION_COST, EXPOSURE - EXPOSURE_AFTER AS VALUE_PROTECTED, IS_PLANNING_CASE, MODEL_NAME
FROM TEAL_OPS.AI.ENTITY_RISK WHERE INDUSTRY = 'insurance';
CREATE OR REPLACE VIEW TEAL_OPS.DATA.AUT_CUSTOMER_RISK_V AS
SELECT ENTITY_ID AS CUSTOMER_ID, LEVER AS HAZE_DAYS, SEGMENT, P AS RISK_SCORE, EVENTS AS EXPECTED_JOBS, EXPOSURE AS REVENUE_AT_RISK,
       LEVEL AS ACTION_LEVEL, COST AS ACTION_COST, EXPOSURE - EXPOSURE_AFTER AS REVENUE_CAPTURED, IS_PLANNING_CASE, MODEL_NAME
FROM TEAL_OPS.AI.ENTITY_RISK WHERE INDUSTRY = 'automotive' AND SCENARIO_ID = 'haze';
CREATE OR REPLACE VIEW TEAL_OPS.DATA.AUT_STOCK_RISK_V AS
SELECT ENTITY_ID AS VEHICLE_ID, LEVER AS RAIN_HOURS, SEGMENT, P AS RISK_SCORE, EVENTS AS EXPECTED_WRITE_OFFS, EXPOSURE AS EXPOSURE_SGD,
       LEVEL AS ACTION_LEVEL, COST AS ACTION_COST, EXPOSURE - EXPOSURE_AFTER AS VALUE_PROTECTED, IS_PLANNING_CASE, MODEL_NAME
FROM TEAL_OPS.AI.ENTITY_RISK WHERE INDUSTRY = 'automotive' AND SCENARIO_ID = 'flood';
CREATE OR REPLACE VIEW TEAL_OPS.DATA.ENE_STATION_RISK_V AS
SELECT ENTITY_ID AS STATION_ID, LEVER AS HAZE_DAYS, SEGMENT, P AS RISK_SCORE, EVENTS AS EXPECTED_STOCKOUT_DAYS, EXPOSURE AS LOST_SALES_SGD,
       LEVEL AS ACTION_LEVEL, COST AS ACTION_COST, EXPOSURE - EXPOSURE_AFTER AS VALUE_PROTECTED, IS_PLANNING_CASE, MODEL_NAME
FROM TEAL_OPS.AI.ENTITY_RISK WHERE INDUSTRY = 'energy' AND SCENARIO_ID = 'haze';
CREATE OR REPLACE VIEW TEAL_OPS.DATA.ENE_DELIVERY_RISK_V AS
SELECT ENTITY_ID AS DELIVERY_ID, LEVER AS RAIN_HOURS, SEGMENT, P AS RISK_SCORE, EVENTS AS EXPECTED_FAILURES, EXPOSURE AS EXPOSURE_SGD,
       LEVEL AS ACTION_LEVEL, COST AS ACTION_COST, EXPOSURE - EXPOSURE_AFTER AS VALUE_PROTECTED, IS_PLANNING_CASE, MODEL_NAME
FROM TEAL_OPS.AI.ENTITY_RISK WHERE INDUSTRY = 'energy' AND SCENARIO_ID = 'flood';

CREATE OR REPLACE VIEW TEAL_OPS.DATA.INS_CAMPAIGNS_V AS SELECT * FROM TEAL_OPS.CORE.CAMPAIGNS WHERE INDUSTRY = 'insurance';
CREATE OR REPLACE VIEW TEAL_OPS.DATA.AUT_CAMPAIGNS_V AS SELECT * FROM TEAL_OPS.CORE.CAMPAIGNS WHERE INDUSTRY = 'automotive';
CREATE OR REPLACE VIEW TEAL_OPS.DATA.ENE_CAMPAIGNS_V AS SELECT * FROM TEAL_OPS.CORE.CAMPAIGNS WHERE INDUSTRY = 'energy';

-- ===========================================================================
-- Insurance
-- ===========================================================================
CREATE OR REPLACE SEMANTIC VIEW SV_INSURANCE_OPS
  TABLES (
    policyholders AS TEAL_OPS.DATA.INS_POLICYHOLDERS PRIMARY KEY (POLICYHOLDER_ID)
      WITH SYNONYMS ('customers', 'members', 'policy holders') COMMENT = 'Teal Insurance health and motor policyholders in Singapore',
    daily AS TEAL_OPS.DATA.INS_DAILY PRIMARY KEY (DAY, LINE)
      WITH SYNONYMS ('premium', 'claims', 'finance') COMMENT = 'Daily written premium, plan, claims and renewals by line (Health, Motor)',
    risk AS TEAL_OPS.DATA.INS_RISK_V PRIMARY KEY (POLICYHOLDER_ID, SCENARIO_ID, LEVER)
      WITH SYNONYMS ('risk scores', 'weather risk', 'model scores')
      COMMENT = 'TEAL_INS_RISK model scores for today: haze admission risk (health) and flash-flood claim risk (motor) at each lever value',
    campaigns AS TEAL_OPS.DATA.INS_CAMPAIGNS_V PRIMARY KEY (CAMPAIGN_ID)
      WITH SYNONYMS ('outreach', 'campaign hub') COMMENT = 'Campaigns in the Agentic Campaign Hub: live, awaiting approval and completed',
    psi AS TEAL_OPS.DATA.REGION_PSI_TODAY PRIMARY KEY (REGION) COMMENT = 'Forecast peak PSI per region over the next 24 hours',
    floods AS TEAL_OPS.DATA.FLOOD_WARNINGS_V PRIMARY KEY (DISTRICT) COMMENT = 'Today''s flash-flood warnings by district'
  )
  RELATIONSHIPS (
    risk_to_policyholder AS risk (POLICYHOLDER_ID) REFERENCES policyholders,
    policyholder_to_psi AS policyholders (REGION) REFERENCES psi,
    policyholder_to_flood AS policyholders (AREA) REFERENCES floods
  )
  DIMENSIONS (
    policyholders.policyholder_id AS POLICYHOLDER_ID,
    policyholders.area AS AREA WITH SYNONYMS = ('town', 'district', 'neighbourhood') COMMENT = 'Home area in Singapore',
    policyholders.region AS REGION COMMENT = 'West, North, East, Central or South',
    policyholders.age AS AGE,
    policyholders.age_band AS CASE WHEN AGE < 35 THEN '18-34' WHEN AGE < 50 THEN '35-49' WHEN AGE < 65 THEN '50-64' ELSE '65+' END,
    policyholders.has_health AS HAS_HEALTH COMMENT = 'Holds a Teal Health plan',
    policyholders.has_motor AS HAS_MOTOR COMMENT = 'Holds a Teal Motor policy',
    policyholders.asthma AS ASTHMA, policyholders.copd AS COPD,
    policyholders.respiratory_condition AS ASTHMA OR COPD WITH SYNONYMS = ('chronic respiratory condition', 'lung condition'),
    policyholders.other_chronic AS OTHER_CHRONIC,
    policyholders.prior_haze_admission AS PRIOR_HAZE_ADMISSION COMMENT = 'Admitted to hospital during a past haze',
    policyholders.flood_cover AS FLOOD_COVER COMMENT = 'Motor policy includes flood cover',
    policyholders.contact_consent AS CONTACT_CONSENT,
    policyholders.commute_area AS COMMUTE_AREA,
    daily.day AS DAY WITH SYNONYMS = ('date'),
    daily.line AS LINE WITH SYNONYMS = ('business line', 'product line') COMMENT = 'Health or Motor',
    daily.month AS DATE_TRUNC('month', DAY),
    daily.week AS DATE_TRUNC('week', DAY),
    daily.days_ago AS DATEDIFF(day, DAY, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE) COMMENT = '0 = today (Singapore time)',
    daily.this_year AS YEAR(DAY) = YEAR(CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())) COMMENT = 'Year to date',
    risk.scenario AS SCENARIO_ID COMMENT = 'haze (respiratory admissions, health) or flood (motor claims)',
    risk.lever AS LEVER COMMENT = 'Haze days (3, 7, 14) or hours of heavy rain (1, 3, 6)',
    risk.segment AS SEGMENT COMMENT = 'high, medium or low risk band on the model score',
    risk.action_level AS ACTION_LEVEL COMMENT = 'Next best action: L1, L2, L3, or X (held back: no consent)',
    risk.is_planning_case AS IS_PLANNING_CASE COMMENT = 'TRUE for the planning case: 7 days of haze, 6 hours of rain',
    risk.model_name AS MODEL_NAME,
    campaigns.campaign_name AS NAME, campaigns.campaign_status AS STATUS COMMENT = 'LIVE, AWAITING_APPROVAL or COMPLETED',
    campaigns.campaign_origin AS ORIGIN COMMENT = 'Manager or Teal Agent', campaigns.campaign_scenario AS SCENARIO_ID,
    campaigns.started_on AS STARTED_ON,
    psi.psi_region AS REGION, psi.psi_peak AS PSI_PEAK COMMENT = 'Forecast peak PSI next 24h; above 100 is unhealthy',
    floods.flood_district AS DISTRICT, floods.flood_severity AS SEVERITY, floods.flood_window AS WINDOW_TEXT
  )
  METRICS (
    policyholders.policyholder_count AS COUNT(POLICYHOLDER_ID) WITH SYNONYMS = ('number of customers'),
    policyholders.health_policyholders AS SUM(IFF(HAS_HEALTH, 1, 0)),
    policyholders.motor_policyholders AS SUM(IFF(HAS_MOTOR, 1, 0)),
    daily.premium_written AS SUM(PREMIUM_WRITTEN) WITH SYNONYMS = ('written premium', 'GWP', 'premium') COMMENT = 'S$',
    daily.premium_plan AS SUM(PREMIUM_PLAN) COMMENT = 'S$',
    daily.premium_vs_plan AS daily.premium_written / NULLIF(daily.premium_plan, 0) - 1 COMMENT = 'Fraction above (+) or below (-) plan',
    daily.earned_premium AS SUM(EARNED_PREMIUM) COMMENT = 'S$',
    daily.claims_cost AS SUM(CLAIMS_COST) WITH SYNONYMS = ('claims paid', 'incurred claims') COMMENT = 'S$',
    daily.claims_budget AS SUM(CLAIMS_BUDGET) COMMENT = 'S$',
    daily.claims_count AS SUM(CLAIMS_COUNT) WITH SYNONYMS = ('number of claims'),
    daily.loss_ratio AS daily.claims_cost / NULLIF(daily.earned_premium, 0) COMMENT = 'Claims cost / earned premium',
    daily.renewals_due AS SUM(RENEWALS_DUE),
    daily.renewals_done AS SUM(RENEWALS_DONE),
    daily.retention_rate AS daily.renewals_done / NULLIF(daily.renewals_due, 0) WITH SYNONYMS = ('renewal rate'),
    risk.people_scored AS COUNT(POLICYHOLDER_ID),
    risk.high_risk_count AS SUM(IFF(SEGMENT = 'high', 1, 0)) WITH SYNONYMS = ('at-risk policyholders', 'high-risk customers'),
    risk.expected_events AS SUM(EXPECTED_EVENTS) WITH SYNONYMS = ('expected admissions', 'expected claims')
      COMMENT = 'Model-expected admissions (haze) or motor claims (flood) if we do nothing',
    risk.exposure_sgd AS SUM(EXPOSURE_SGD) WITH SYNONYMS = ('cost of doing nothing', 'at stake') COMMENT = 'S$',
    risk.value_protected AS SUM(VALUE_PROTECTED) COMMENT = 'S$ avoided if every scored person got their next best action',
    risk.action_cost AS SUM(ACTION_COST) COMMENT = 'S$',
    risk.avg_risk_score AS AVG(RISK_SCORE),
    campaigns.campaign_count AS COUNT(CAMPAIGN_ID),
    campaigns.expected_value AS SUM(EXPECTED_VALUE) COMMENT = 'S$ net value expected',
    campaigns.value_to_date AS SUM(VALUE_TO_DATE) COMMENT = 'S$ realised so far',
    campaigns.reached AS SUM(REACHED)
  )
  COMMENT = 'Teal Insurance operations: premium, claims, retention, weather risk from TEAL_INS_RISK, and campaigns'
  AI_SQL_GENERATION 'Money is Singapore dollars (S$). Today is the latest DAY. Risk rows exist for every lever value: unless the user names a haze duration or rain hours, filter risk.is_planning_case = TRUE, and always filter risk.scenario to haze or flood. Haze risk applies to health policyholders, flood risk to motor policyholders. Round money to the nearest thousand.';

-- ===========================================================================
-- Automotive
-- ===========================================================================
CREATE OR REPLACE SEMANTIC VIEW SV_AUTOMOTIVE_OPS
  TABLES (
    customers AS TEAL_OPS.DATA.AUT_CUSTOMERS PRIMARY KEY (CUSTOMER_ID) WITH SYNONYMS ('service customers', 'owners')
      COMMENT = 'Teal Motors service customers',
    sites AS TEAL_OPS.DATA.AUT_SITES PRIMARY KEY (SITE_ID) WITH SYNONYMS ('showrooms', 'yards', 'dealerships')
      COMMENT = 'Showrooms and stock yards',
    stock AS TEAL_OPS.DATA.AUT_STOCK PRIMARY KEY (VEHICLE_ID) WITH SYNONYMS ('vehicles', 'inventory', 'cars on lots')
      COMMENT = 'Vehicles in stock with deck level',
    bookings AS TEAL_OPS.DATA.AUT_BOOKINGS PRIMARY KEY (BOOKING_ID) WITH SYNONYMS ('appointments', 'service bookings')
      COMMENT = 'Service and handover bookings for the next 7 days',
    daily AS TEAL_OPS.DATA.AUT_DAILY PRIMARY KEY (DAY) COMMENT = 'Daily sales, service revenue and stock value',
    customer_risk AS TEAL_OPS.DATA.AUT_CUSTOMER_RISK_V PRIMARY KEY (CUSTOMER_ID, HAZE_DAYS)
      COMMENT = 'TEAL_AUT_RISK haze scores: chance a customer needs a cabin-filter or air-con job',
    stock_risk AS TEAL_OPS.DATA.AUT_STOCK_RISK_V PRIMARY KEY (VEHICLE_ID, RAIN_HOURS)
      COMMENT = 'TEAL_AUT_RISK flood scores: chance a stock vehicle is flood-damaged',
    campaigns AS TEAL_OPS.DATA.AUT_CAMPAIGNS_V PRIMARY KEY (CAMPAIGN_ID) COMMENT = 'Campaigns in the Agentic Campaign Hub',
    psi AS TEAL_OPS.DATA.REGION_PSI_TODAY PRIMARY KEY (REGION) COMMENT = 'Forecast peak PSI per region, next 24 hours',
    floods AS TEAL_OPS.DATA.FLOOD_WARNINGS_V PRIMARY KEY (DISTRICT) COMMENT = 'Today''s flash-flood warnings'
  )
  RELATIONSHIPS (
    stock_to_site AS stock (SITE_ID) REFERENCES sites,
    booking_to_site AS bookings (SITE_ID) REFERENCES sites,
    booking_to_customer AS bookings (CUSTOMER_ID) REFERENCES customers,
    customer_risk_to_customer AS customer_risk (CUSTOMER_ID) REFERENCES customers,
    stock_risk_to_stock AS stock_risk (VEHICLE_ID) REFERENCES stock,
    customer_to_psi AS customers (REGION) REFERENCES psi,
    site_to_flood AS sites (AREA) REFERENCES floods
  )
  DIMENSIONS (
    customers.customer_id AS CUSTOMER_ID, customers.customer_area AS AREA, customers.customer_region AS REGION,
    customers.car_model AS CAR_MODEL, customers.car_age AS CAR_AGE COMMENT = 'Years',
    customers.months_since_filter AS MONTHS_SINCE_FILTER WITH SYNONYMS = ('cabin filter age'),
    customers.aircon_complaint AS AIRCON_COMPLAINT, customers.contact_consent AS CONTACT_CONSENT,
    sites.site_id AS SITE_ID, sites.site_name AS NAME, sites.site_kind AS KIND COMMENT = 'showroom or yard',
    sites.site_area AS AREA, sites.deck_space AS DECK_SPACE COMMENT = 'Has upper decks to move stock to',
    stock.vehicle_id AS VEHICLE_ID, stock.vehicle_model AS MODEL, stock.deck_level AS DECK_LEVEL COMMENT = 'B2, B1, G, OPEN (yard), L2, L3, L4',
    stock.below_level_2 AS DECK_LEVEL IN ('B1', 'B2', 'G', 'OPEN'),
    bookings.booking_type AS BOOKING_TYPE COMMENT = 'Service or Handover', bookings.booked_for AS BOOKED_FOR,
    bookings.booking_day AS BOOKED_FOR::DATE,
    daily.day AS DAY, daily.month AS DATE_TRUNC('month', DAY), daily.week AS DATE_TRUNC('week', DAY),
    daily.days_ago AS DATEDIFF(day, DAY, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE) COMMENT = '0 = today',
    customer_risk.haze_days AS HAZE_DAYS, customer_risk.customer_segment AS SEGMENT,
    customer_risk.customer_action_level AS ACTION_LEVEL, customer_risk.customer_planning_case AS IS_PLANNING_CASE,
    stock_risk.rain_hours AS RAIN_HOURS, stock_risk.stock_segment AS SEGMENT,
    stock_risk.stock_action_level AS ACTION_LEVEL, stock_risk.stock_planning_case AS IS_PLANNING_CASE,
    campaigns.campaign_name AS NAME, campaigns.campaign_status AS STATUS, campaigns.campaign_origin AS ORIGIN,
    campaigns.campaign_scenario AS SCENARIO_ID,
    psi.psi_region AS REGION, psi.psi_peak AS PSI_PEAK,
    floods.flood_district AS DISTRICT, floods.flood_severity AS SEVERITY
  )
  METRICS (
    customers.customer_count AS COUNT(CUSTOMER_ID),
    sites.site_count AS COUNT(SITE_ID),
    stock.vehicle_count AS COUNT(VEHICLE_ID) WITH SYNONYMS = ('vehicles in stock'),
    stock.stock_value AS SUM(VALUE_SGD) COMMENT = 'S$',
    bookings.booking_count AS COUNT(BOOKING_ID),
    daily.units_sold AS SUM(UNITS_SOLD) WITH SYNONYMS = ('car sales', 'units'),
    daily.units_target AS SUM(UNITS_TARGET),
    daily.sales_revenue AS SUM(SALES_REVENUE) COMMENT = 'S$',
    daily.service_revenue AS SUM(SERVICE_REVENUE) COMMENT = 'S$',
    daily.service_budget AS SUM(SERVICE_BUDGET) COMMENT = 'S$',
    daily.service_jobs AS SUM(SERVICE_JOBS),
    daily.stock_value_daily AS AVG(STOCK_VALUE) COMMENT = 'S$ value of stock on lots that day',
    customer_risk.customers_at_risk AS SUM(IFF(SEGMENT = 'high', 1, 0)) WITH SYNONYMS = ('high-risk customers', 'overdue cabin filters'),
    customer_risk.expected_jobs AS SUM(EXPECTED_JOBS) COMMENT = 'Model-expected haze service jobs',
    customer_risk.revenue_at_risk AS SUM(REVENUE_AT_RISK) COMMENT = 'S$ of haze jobs that could go elsewhere',
    customer_risk.revenue_captured AS SUM(REVENUE_CAPTURED) COMMENT = 'S$',
    stock_risk.vehicles_at_risk AS SUM(IFF(SEGMENT = 'high', 1, 0)) WITH SYNONYMS = ('vehicles at weather risk', 'vehicles in flood zones'),
    stock_risk.expected_write_offs AS SUM(EXPECTED_WRITE_OFFS),
    stock_risk.flood_exposure AS SUM(EXPOSURE_SGD) COMMENT = 'S$',
    campaigns.campaign_count AS COUNT(CAMPAIGN_ID),
    campaigns.expected_value AS SUM(EXPECTED_VALUE) COMMENT = 'S$',
    campaigns.value_to_date AS SUM(VALUE_TO_DATE) COMMENT = 'S$'
  )
  COMMENT = 'Teal Automotive operations: sales, service, stock, weather risk from TEAL_AUT_RISK, and campaigns'
  AI_SQL_GENERATION 'Money is Singapore dollars (S$). Today is the latest DAY. Risk rows exist per lever value: unless the user names haze days or rain hours, filter the planning case (customer_planning_case or stock_planning_case = TRUE). Customer risk is haze; stock risk is flash flood. Round money to the nearest thousand.';

-- ===========================================================================
-- Energy
-- ===========================================================================
CREATE OR REPLACE SEMANTIC VIEW SV_ENERGY_OPS
  TABLES (
    stations AS TEAL_OPS.DATA.ENE_STATIONS PRIMARY KEY (STATION_ID) WITH SYNONYMS ('petrol stations', 'sites', 'forecourts')
      COMMENT = 'Teal Energy service stations',
    deliveries AS TEAL_OPS.DATA.ENE_DELIVERIES PRIMARY KEY (DELIVERY_ID) WITH SYNONYMS ('tanker drops', 'fuel deliveries')
      COMMENT = 'Today''s tanker drops',
    daily AS TEAL_OPS.DATA.ENE_DAILY PRIMARY KEY (DAY, STATION_ID) COMMENT = 'Daily fuel volume, store sales, stock-outs and deliveries per station',
    station_risk AS TEAL_OPS.DATA.ENE_STATION_RISK_V PRIMARY KEY (STATION_ID, HAZE_DAYS)
      COMMENT = 'TEAL_ENE_RISK haze scores: chance a station runs out of haze masks',
    delivery_risk AS TEAL_OPS.DATA.ENE_DELIVERY_RISK_V PRIMARY KEY (DELIVERY_ID, RAIN_HOURS)
      COMMENT = 'TEAL_ENE_RISK flood scores: chance a tanker drop fails or a station runs dry',
    campaigns AS TEAL_OPS.DATA.ENE_CAMPAIGNS_V PRIMARY KEY (CAMPAIGN_ID) COMMENT = 'Campaigns in the Agentic Campaign Hub',
    psi AS TEAL_OPS.DATA.REGION_PSI_TODAY PRIMARY KEY (REGION) COMMENT = 'Forecast peak PSI per region, next 24 hours'
  )
  RELATIONSHIPS (
    delivery_to_station AS deliveries (STATION_ID) REFERENCES stations,
    daily_to_station AS daily (STATION_ID) REFERENCES stations,
    station_risk_to_station AS station_risk (STATION_ID) REFERENCES stations,
    delivery_risk_to_delivery AS delivery_risk (DELIVERY_ID) REFERENCES deliveries,
    station_to_psi AS stations (REGION) REFERENCES psi
  )
  DIMENSIONS (
    stations.station_id AS STATION_ID, stations.station_name AS NAME, stations.station_region AS REGION,
    stations.mask_stock_days AS MASK_STOCK_DAYS COMMENT = 'Days of haze stock at haze demand',
    stations.flood_severity AS FLOOD_SEVERITY COMMENT = '2 high-severity hotspot, 1 hotspot, 0 none', stations.low_lying AS LOW_LYING,
    stations.near_estate AS NEAR_ESTATE,
    deliveries.delivery_id AS DELIVERY_ID, deliveries.scheduled_at AS SCHEDULED_AT,
    deliveries.in_warning_window AS IN_WARNING_WINDOW, deliveries.tank_pct AS TANK_PCT,
    daily.day AS DAY, daily.week AS DATE_TRUNC('week', DAY), daily.month AS DATE_TRUNC('month', DAY),
    daily.days_ago AS DATEDIFF(day, DAY, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE) COMMENT = '0 = today',
    station_risk.haze_days AS HAZE_DAYS, station_risk.station_segment AS SEGMENT,
    station_risk.station_action_level AS ACTION_LEVEL, station_risk.station_planning_case AS IS_PLANNING_CASE,
    delivery_risk.rain_hours AS RAIN_HOURS, delivery_risk.delivery_segment AS SEGMENT,
    delivery_risk.delivery_action_level AS ACTION_LEVEL, delivery_risk.delivery_planning_case AS IS_PLANNING_CASE,
    campaigns.campaign_name AS NAME, campaigns.campaign_status AS STATUS, campaigns.campaign_origin AS ORIGIN,
    campaigns.campaign_scenario AS SCENARIO_ID,
    psi.psi_region AS REGION, psi.psi_peak AS PSI_PEAK
  )
  METRICS (
    stations.station_count AS COUNT(STATION_ID),
    deliveries.delivery_count AS COUNT(DELIVERY_ID),
    daily.fuel_litres AS SUM(FUEL_LITRES) WITH SYNONYMS = ('fuel volume', 'litres'),
    daily.fuel_plan AS SUM(FUEL_PLAN),
    daily.day_count AS COUNT(DISTINCT DAY),
    daily.fuel_litres_per_day AS daily.fuel_litres / NULLIF(daily.day_count, 0)
      WITH SYNONYMS = ('daily fuel volume', 'litres per day', 'average daily fuel') COMMENT = 'Network total litres per day',
    daily.fuel_plan_per_day AS daily.fuel_plan / NULLIF(daily.day_count, 0) COMMENT = 'Network plan litres per day',
    daily.store_sales AS SUM(STORE_SALES) WITH SYNONYMS = ('convenience store sales', 'shop sales') COMMENT = 'S$',
    daily.store_budget AS SUM(STORE_BUDGET) COMMENT = 'S$',
    daily.store_sales_per_day AS daily.store_sales / NULLIF(daily.day_count, 0)
      WITH SYNONYMS = ('daily store sales', 'average daily store sales') COMMENT = 'S$ network total per day',
    daily.skus_out AS SUM(SKUS_OUT),
    daily.skus_stocked AS SUM(SKUS_STOCKED),
    daily.stockout_rate AS daily.skus_out / NULLIF(daily.skus_stocked, 0) WITH SYNONYMS = ('stock-outs'),
    daily.drops_scheduled AS SUM(DROPS_SCHEDULED),
    daily.drops_on_time AS SUM(DROPS_ON_TIME),
    daily.on_time_rate AS daily.drops_on_time / NULLIF(daily.drops_scheduled, 0) WITH SYNONYMS = ('deliveries on time'),
    station_risk.stations_at_risk AS SUM(IFF(SEGMENT = 'high', 1, 0)) WITH SYNONYMS = ('stations at stock-out risk'),
    station_risk.expected_stockout_days AS SUM(EXPECTED_STOCKOUT_DAYS),
    station_risk.lost_sales AS SUM(LOST_SALES_SGD) COMMENT = 'S$',
    delivery_risk.drops_at_risk AS SUM(IFF(SEGMENT = 'high', 1, 0)) WITH SYNONYMS = ('drops in the flood window'),
    delivery_risk.expected_failures AS SUM(EXPECTED_FAILURES),
    delivery_risk.flood_exposure AS SUM(EXPOSURE_SGD) COMMENT = 'S$',
    campaigns.campaign_count AS COUNT(CAMPAIGN_ID),
    campaigns.expected_value AS SUM(EXPECTED_VALUE) COMMENT = 'S$',
    campaigns.value_to_date AS SUM(VALUE_TO_DATE) COMMENT = 'S$'
  )
  COMMENT = 'Teal Energy operations: fuel, store sales, stock-outs, deliveries, weather risk from TEAL_ENE_RISK, and campaigns'
  AI_SQL_GENERATION 'Money is Singapore dollars (S$). Today is the latest DAY. Daily rows are per station: for network figures per day use fuel_litres_per_day, fuel_plan_per_day and store_sales_per_day, never an average of station rows. Risk rows exist per lever value: unless the user names haze days or rain hours, filter the planning case (station_planning_case or delivery_planning_case = TRUE).';

-- Smoke tests: one query per view.
SELECT * FROM SEMANTIC_VIEW(SV_INSURANCE_OPS METRICS daily.premium_written, daily.premium_vs_plan WHERE daily.this_year);
SELECT * FROM SEMANTIC_VIEW(SV_INSURANCE_OPS DIMENSIONS risk.scenario METRICS risk.high_risk_count, risk.expected_events, risk.exposure_sgd WHERE risk.is_planning_case);
SELECT * FROM SEMANTIC_VIEW(SV_AUTOMOTIVE_OPS METRICS stock_risk.vehicles_at_risk, stock_risk.flood_exposure WHERE stock_risk.stock_planning_case);
SELECT * FROM SEMANTIC_VIEW(SV_ENERGY_OPS METRICS station_risk.stations_at_risk, station_risk.expected_stockout_days WHERE station_risk.station_planning_case);
