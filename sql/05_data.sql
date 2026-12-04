-- Teal Agentic Operations: entity-level synthetic data (TEAL_OPS.DATA).
-- Every value comes from HASH(id, salt), never RANDOM(), so rebuilds give identical numbers.
-- Run after sql/01-04. Creates: areas, policyholders, service customers, stock vehicles,
-- stations, today's tanker drops, daily business facts, and past weather episodes.

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
CREATE SCHEMA IF NOT EXISTS TEAL_OPS.DATA COMMENT = 'Synthetic entity and fact tables';
CREATE SCHEMA IF NOT EXISTS TEAL_OPS.ML COMMENT = 'Model Registry: weather risk models';
CREATE SCHEMA IF NOT EXISTS TEAL_OPS.AI COMMENT = 'Semantic views, agent tools and the Cortex Agent';
USE SCHEMA TEAL_OPS.DATA;

-- ---------------------------------------------------------------------------
-- Places. FLOOD_SEVERITY is today's warning (2 high, 1 medium, 0 none).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE TABLE AREAS (AREA STRING, REGION STRING, LAT FLOAT, LON FLOAT, WEIGHT FLOAT, FLOOD_SEVERITY INT);
INSERT INTO AREAS VALUES
 ('Jurong West','West',1.3404,103.7090,38,1), ('Woodlands','North',1.4360,103.7860,34,0),
 ('Tampines','East',1.3530,103.9450,41,1), ('Bedok','East',1.3240,103.9300,36,0),
 ('Ang Mo Kio','Central',1.3700,103.8490,29,0), ('Toa Payoh','Central',1.3340,103.8560,22,0),
 ('Bukit Batok','West',1.3490,103.7490,24,0), ('Clementi','West',1.3150,103.7646,19,0),
 ('Sengkang','East',1.3920,103.8955,31,0), ('Punggol','East',1.4050,103.9020,23,0),
 ('Yishun','North',1.4300,103.8350,27,0), ('Hougang','Central',1.3710,103.8930,25,0),
 ('Bukit Timah','Central',1.3300,103.8080,15,2), ('Queenstown','South',1.2940,103.7860,17,0),
 ('Pasir Ris','East',1.3730,103.9490,20,0), ('Choa Chu Kang','West',1.3850,103.7450,19,0),
 ('Ubi / Kaki Bukit','East',1.3345,103.9010,9,2), ('Upper Paya Lebar','Central',1.3480,103.8790,7,1),
 ('Orchard','Central',1.3040,103.8320,4,1), ('Tuas','West',1.3200,103.6400,0,0), ('Senoko','North',1.4600,103.8000,0,0);

-- Forecast peak PSI per region over the next 24 hours (from the shared forecast).
CREATE OR REPLACE VIEW REGION_PSI_TODAY AS
SELECT REGION, MAX(PSI) AS PSI_PEAK FROM TEAL_OPS.CORE.PSI_FORECAST WHERE HOUR_OFFSET BETWEEN 0 AND 24 GROUP BY 1;

CREATE OR REPLACE VIEW AREA_PICK AS
SELECT AREA, REGION,
       (SUM(WEIGHT) OVER (ORDER BY AREA) - WEIGHT) / SUM(WEIGHT) OVER () AS LO,
       SUM(WEIGHT) OVER (ORDER BY AREA) / SUM(WEIGHT) OVER () AS HI
FROM AREAS WHERE WEIGHT > 0;

-- ---------------------------------------------------------------------------
-- Insurance: 420,000 policyholders (health and/or motor).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE TABLE INS_POLICYHOLDERS AS
WITH g AS (SELECT SEQ4() AS N FROM TABLE(GENERATOR(ROWCOUNT => 420000))),
u AS (
  SELECT N,
    (ABS(HASH(N,'area'))%1000003)/1000003.0 AS U_AREA, (ABS(HASH(N,'age'))%1000003)/1000003.0 AS U_AGE,
    (ABS(HASH(N,'hl'))%1000003)/1000003.0 AS U_HEALTH, (ABS(HASH(N,'mt'))%1000003)/1000003.0 AS U_MOTOR,
    (ABS(HASH(N,'as'))%1000003)/1000003.0 AS U_ASTHMA, (ABS(HASH(N,'cp'))%1000003)/1000003.0 AS U_COPD,
    (ABS(HASH(N,'oc'))%1000003)/1000003.0 AS U_CHRONIC, (ABS(HASH(N,'ph'))%1000003)/1000003.0 AS U_PRIOR,
    (ABS(HASH(N,'rf'))%1000003)/1000003.0 AS U_REFILL, (ABS(HASH(N,'cs'))%1000003)/1000003.0 AS U_CONSENT,
    (ABS(HASH(N,'ca'))%1000003)/1000003.0 AS U_CARAGE, (ABS(HASH(N,'dp'))%1000003)/1000003.0 AS U_PEAK,
    (ABS(HASH(N,'fc'))%1000003)/1000003.0 AS U_COVER, (ABS(HASH(N,'cm'))%1000003)/1000003.0 AS U_SAME,
    (ABS(HASH(N,'cm2'))%1000003)/1000003.0 AS U_COMMUTE
  FROM g),
b AS (
  SELECT u.*, a.AREA, a.REGION, 18 + FLOOR(POWER(U_AGE, 2) * 72) AS AGE,
         IFF(U_MOTOR < 0.27, U_HEALTH < 0.11, TRUE) AS HAS_HEALTH, U_MOTOR < 0.27 AS HAS_MOTOR
  FROM u JOIN AREA_PICK a ON u.U_AREA >= a.LO AND u.U_AREA < a.HI),
c AS (
  SELECT b.*,
    HAS_HEALTH AND U_ASTHMA < 0.08 AS ASTHMA,
    HAS_HEALTH AND U_COPD < IFF(AGE >= 55, 0.07, 0.008) AS COPD,
    HAS_HEALTH AND U_CHRONIC < IFF(AGE >= 55, 0.30, 0.09) AS OTHER_CHRONIC
  FROM b)
SELECT
  'P' || LPAD(c.N + 1, 7, '0') AS POLICYHOLDER_ID,
  GET(ARRAY_CONSTRUCT('Mei Ling','Wei Jie','Ahmad','Siti','Rajesh','Priya','Hui Min','Jun Hao','Nur','Farah',
      'Kelvin','Grace','Daniel','Aisha','Arjun','Li Ting','Hafiz','Joanne','Ravi','Zul','Shu Fen','Marcus','Divya',
      'Irfan','Yvonne','Ben','Nadia','Ethan','Kavitha','Sean','Amirah','Chloe','Vikram','Xin Yi','Faizal','Rachel',
      'Suresh','Jia Hui','Imran','Valerie'), ABS(HASH(c.N,'fn')) % 40)::STRING AS FIRST_NAME,
  SUBSTR('ABCDEGHKLMNOPRSTWYZ', ABS(HASH(c.N,'ln')) % 19 + 1, 1) AS LAST_INITIAL,
  'Policy ••••' || LPAD(ABS(HASH(c.N,'pn')) % 10000, 4, '0') AS MASKED_POLICY,
  c.AREA, c.REGION, c.AGE, c.HAS_HEALTH, c.HAS_MOTOR, c.ASTHMA, c.COPD, c.OTHER_CHRONIC,
  c.HAS_HEALTH AND c.U_PRIOR < IFF(c.ASTHMA OR c.COPD, 0.10, 0.002) AS PRIOR_HAZE_ADMISSION,
  IFF(c.ASTHMA OR c.COPD, FLOOR(c.U_REFILL * 90), NULL) AS REFILL_DUE_DAYS,
  c.U_CONSENT < 0.96 AS CONTACT_CONSENT,
  IFF(c.HAS_MOTOR, FLOOR(c.U_CARAGE * 15), NULL) AS CAR_AGE,
  c.HAS_MOTOR AND c.U_PEAK < 0.6 AS DRIVES_PEAK,
  c.HAS_MOTOR AND c.U_COVER < 0.42 AS FLOOD_COVER,
  IFF(c.HAS_MOTOR, IFF(c.U_SAME < 0.55, c.AREA, ca.AREA), NULL) AS COMMUTE_AREA
FROM c LEFT JOIN AREA_PICK ca ON c.U_COMMUTE >= ca.LO AND c.U_COMMUTE < ca.HI;

-- ---------------------------------------------------------------------------
-- Automotive: sites, 2,100 stock vehicles, 62,000 service customers, bookings.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE TABLE AUT_SITES AS
SELECT s.SITE_ID, s.NAME, s.KIND, s.LAT, s.LON, s.WEIGHT::INT AS VEHICLES, m.AREA, a.REGION, m.DECK_SPACE
FROM TEAL_OPS.CORE.SITES s
JOIN (SELECT * FROM VALUES
  ('A01','Bukit Timah',TRUE),('A02','Queenstown',TRUE),('A03','Ubi / Kaki Bukit',TRUE),('A04','Tampines',TRUE),
  ('A05','Jurong West',TRUE),('A06','Woodlands',TRUE),('A07','Ang Mo Kio',TRUE),('A08','Toa Payoh',TRUE),
  ('A09','Queenstown',TRUE),('A10','Toa Payoh',TRUE),('A11','Bedok',TRUE),('A12','Yishun',TRUE),
  ('A13','Sengkang',TRUE),('A14','Clementi',TRUE),('A15','Tuas',FALSE),('A16','Ubi / Kaki Bukit',FALSE),
  ('A17','Senoko',FALSE)) m(SITE_ID, AREA, DECK_SPACE) ON m.SITE_ID = s.SITE_ID
JOIN AREAS a ON a.AREA = m.AREA
WHERE s.INDUSTRY = 'automotive';

CREATE OR REPLACE TABLE AUT_STOCK AS
WITH g AS (SELECT SEQ4() AS N FROM TABLE(GENERATOR(ROWCOUNT => 2100))),
s AS (SELECT SITE_ID, KIND, VEHICLES, SUM(VEHICLES) OVER (ORDER BY SITE_ID) - VEHICLES AS LO,
             SUM(VEHICLES) OVER (ORDER BY SITE_ID) AS HI FROM AUT_SITES),
v AS (SELECT g.N, s.SITE_ID, s.KIND, g.N - s.LO AS IDX, s.VEHICLES FROM g JOIN s ON g.N >= s.LO AND g.N < s.HI)
SELECT 'V' || LPAD(N + 1, 5, '0') AS VEHICLE_ID, SITE_ID,
  GET(ARRAY_CONSTRUCT('Toyota Corolla Altis','Honda Civic','Hyundai Ioniq 5','BYD Atto 3','Mazda CX-5','Toyota Camry',
      'Kia Niro EV','BMW 318i','Mercedes C200','Tesla Model 3','Honda Vezel','Toyota Corolla Cross'), ABS(HASH(N,'mdl')) % 12)::STRING AS MODEL,
  ROUND(45000 + POWER((ABS(HASH(N,'val'))%1000003)/1000003.0, 3) * 240000, -2) AS VALUE_SGD,
  CASE
    WHEN KIND = 'yard' THEN 'OPEN'
    WHEN SITE_ID = 'A01' THEN IFF(IDX < 134, IFF(IDX % 2 = 0, 'B1', 'B2'), IFF(IDX % 2 = 0, 'L2', 'L3'))
    WHEN SITE_ID = 'A03' THEN IFF(IDX < 26, 'G', 'L' || (2 + IDX % 3))
    WHEN (ABS(HASH(N,'dk'))%1000)/1000.0 < 0.15 THEN 'B1'
    WHEN (ABS(HASH(N,'dk'))%1000)/1000.0 < 0.40 THEN 'G'
    ELSE 'L' || (2 + ABS(HASH(N,'lv')) % 3)
  END AS DECK_LEVEL
FROM v;

CREATE OR REPLACE TABLE AUT_CUSTOMERS AS
WITH g AS (SELECT SEQ4() AS N FROM TABLE(GENERATOR(ROWCOUNT => 62000))),
u AS (SELECT N, (ABS(HASH(N,'aar'))%1000003)/1000003.0 AS U_AREA FROM g)
SELECT 'C' || LPAD(u.N + 1, 6, '0') AS CUSTOMER_ID,
  GET(ARRAY_CONSTRUCT('Tan K. H.','Nur A.','Jason W.','Lim S.','Wong M. L.','Chua B.','Siti R.','Ravi K.','Ong P.','Lee J.',
      'Goh C. Y.','Ahmad Z.','Teo S.','Ng W. K.','Priya M.','Koh E.','Yeo D.','Low H. T.','Sim A.','Ho R.'), ABS(HASH(u.N,'nm')) % 20)::STRING AS DISPLAY_NAME,
  'Vehicle S' || SUBSTR('ABCDEFGHJKLMNPRSTUXYZ', ABS(HASH(u.N,'pl')) % 21 + 1, 1) || SUBSTR('ABCDEFGHJKLMNPRSTUXYZ', ABS(HASH(u.N,'p2')) % 21 + 1, 1) || ' ••••' AS MASKED_PLATE,
  a.AREA, a.REGION,
  GET(ARRAY_CONSTRUCT('Toyota Camry','Honda Vezel','BYD Atto 3','Toyota Corolla Altis','Mazda 3','Hyundai Kona','Honda Jazz',
      'Kia Cerato','Nissan Qashqai','Toyota Sienta'), ABS(HASH(u.N,'cm')) % 10)::STRING AS CAR_MODEL,
  FLOOR(POWER((ABS(HASH(u.N,'cag'))%1000003)/1000003.0, 1.3) * 16) AS CAR_AGE,
  FLOOR((ABS(HASH(u.N,'mf'))%1000003)/1000003.0 * 36) AS MONTHS_SINCE_FILTER,
  (ABS(HASH(u.N,'ac'))%1000003)/1000003.0 < 0.08 AS AIRCON_COMPLAINT,
  (ABS(HASH(u.N,'cn'))%1000003)/1000003.0 < 0.95 AS CONTACT_CONSENT,
  'A' || LPAD(1 + ABS(HASH(u.N,'hs')) % 14, 2, '0') AS HOME_SITE_ID
FROM u JOIN AREA_PICK a ON u.U_AREA >= a.LO AND u.U_AREA < a.HI;

-- Bookings for the next 7 days, stored as day and minute offsets so "today" is always today.
-- 46 fall at hotspot showrooms inside today's 15:00-21:00 window.
CREATE OR REPLACE TABLE AUT_BOOKINGS_BASE AS
WITH g AS (SELECT SEQ4() AS N FROM TABLE(GENERATOR(ROWCOUNT => 1840)))
SELECT 'BK' || LPAD(N + 1, 5, '0') AS BOOKING_ID,
  'C' || LPAD(1 + ABS(HASH(N,'bc')) % 62000, 6, '0') AS CUSTOMER_ID,
  IFF(N < 46, IFF(N % 3 = 0, 'A03', 'A01'), 'A' || LPAD(1 + ABS(HASH(N,'bs')) % 14, 2, '0')) AS SITE_ID,
  IFF(N < 46, 0, 1 + ABS(HASH(N,'bd')) % 6) AS DAY_OFFSET,
  IFF(N < 46, 15 * 60 + 15 * (N % 24), 8 * 60 + 30 * (ABS(HASH(N,'bt')) % 20)) AS MINUTE_OF_DAY,
  IFF(N < 46 AND N % 4 = 0 OR (ABS(HASH(N,'bk'))%100) < 12, 'Handover', 'Service') AS BOOKING_TYPE
FROM g;
CREATE OR REPLACE VIEW AUT_BOOKINGS COMMENT = 'Service and handover bookings, next 7 days (Singapore time)' AS
SELECT BOOKING_ID, CUSTOMER_ID, SITE_ID,
  DATEADD(minute, MINUTE_OF_DAY, DATEADD(day, DAY_OFFSET, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE)::TIMESTAMP_NTZ) AS BOOKED_FOR, BOOKING_TYPE
FROM AUT_BOOKINGS_BASE;

-- ---------------------------------------------------------------------------
-- Energy: 38 stations and today's 30 tanker drops (11 at hotspot stations in the window).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE TABLE ENE_STATIONS AS
SELECT s.SITE_ID AS STATION_ID, 'Teal Energy ' || s.NAME AS NAME, s.LAT, s.LON,
  CASE WHEN s.LON < 103.765 THEN 'West' WHEN s.LON > 103.895 THEN 'East' WHEN s.LAT > 1.395 THEN 'North'
       WHEN s.LAT < 1.30 THEN 'South' ELSE 'Central' END AS REGION,
  s.WEIGHT::INT AS DAILY_FOOTFALL,
  (ABS(HASH(s.SITE_ID,'est'))%100) < 65 AS NEAR_ESTATE,
  ROUND(CASE s.HAZE_RISK WHEN 'high' THEN 1.2 + (ABS(HASH(s.SITE_ID,'sd'))%1000)/1000.0 * 2.8
                         WHEN 'medium' THEN 4.0 + (ABS(HASH(s.SITE_ID,'sd'))%1000)/1000.0 * 3.0
                         ELSE 8.0 + (ABS(HASH(s.SITE_ID,'sd'))%1000)/1000.0 * 4.0 END, 1) AS MASK_STOCK_DAYS,
  COALESCE(f.SEV, 0) AS FLOOD_SEVERITY,
  s.FLOOD_RISK OR (ABS(HASH(s.SITE_ID,'ll'))%100) < 10 AS LOW_LYING,
  1200 + ABS(HASH(s.SITE_ID,'lm')) % 1600 AS LOYALTY_MEMBERS_3KM
FROM TEAL_OPS.CORE.SITES s
LEFT JOIN (SELECT * FROM VALUES ('E13',2),('E14',2),('E37',2),('E24',1),('E34',1),('E01',1),('E21',1)) f(SID, SEV) ON f.SID = s.SITE_ID
WHERE s.INDUSTRY = 'energy';

CREATE OR REPLACE TABLE ENE_DELIVERIES_BASE AS
SELECT DELIVERY_ID, STATION_ID, DROP_MIN, TANK_PCT
FROM VALUES
 ('D01','E13',16*60+30,31),('D02','E13',19*60,28),('D03','E14',15*60+30,36),('D04','E14',20*60,58),
 ('D05','E37',16*60+30,31),('D06','E24',17*60,62),('D07','E24',20*60+30,66),('D08','E34',18*60,64),
 ('D09','E01',15*60+15,38),('D10','E01',19*60+45,33),('D11','E21',17*60+30,71),
 ('D12','E02',7*60,44),('D13','E03',8*60,52),('D14','E05',9*60+30,47),('D15','E07',10*60,39),
 ('D16','E09',11*60,55),('D17','E11',12*60,61),('D18','E15',13*60,49),('D19','E16',14*60,58),
 ('D20','E18',22*60,42),('D21','E20',22*60+30,57),('D22','E25',8*60+30,63),('D23','E27',9*60,46),
 ('D24','E29',10*60+30,51),('D25','E31',11*60+30,59),('D26','E33',13*60+30,44),('D27','E35',16*60,68),
 ('D28','E36',18*60+30,72),('D29','E38',21*60+30,40),('D30','E30',23*60,53)
 v(DELIVERY_ID, STATION_ID, DROP_MIN, TANK_PCT);
CREATE OR REPLACE VIEW ENE_DELIVERIES COMMENT = 'Today''s tanker drops (Singapore time)' AS
SELECT DELIVERY_ID, STATION_ID, DATEADD(minute, DROP_MIN, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE::TIMESTAMP_NTZ) AS SCHEDULED_AT,
  DROP_MIN BETWEEN 15 * 60 AND 21 * 60 AS IN_WARNING_WINDOW, TANK_PCT
FROM ENE_DELIVERIES_BASE;

-- ---------------------------------------------------------------------------
-- Daily business facts (2 years) behind the dashboard KPIs and trend.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE TABLE INS_DAILY_BASE AS
WITH d AS (SELECT SEQ4() - 729 AS OFF FROM TABLE(GENERATOR(ROWCOUNT => 730))),
l AS (SELECT * FROM VALUES ('Health', 860000, 0.722, 0.784, 270, 0.925, 0.930), ('Motor', 360000, 0.620, 0.641, 32, 0.925, 0.927)
      l(LINE, PREM, LR_PRIOR, LR_NOW, CLAIMS, RET_PRIOR, RET_NOW)),
x AS (
  SELECT DATEADD(day, d.OFF, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE) AS DAY, d.OFF, l.*,
         ((ABS(HASH(d.OFF, l.LINE, 'n1'))%1000)/1000.0 - 0.5) AS Z1, ((ABS(HASH(d.OFF, l.LINE, 'n2'))%1000)/1000.0 - 0.5) AS Z2
  FROM d CROSS JOIN l)
SELECT OFF AS DAY_OFFSET, LINE,
  ROUND(PREM * (1 + 0.035 * OFF / 365.0) * (1 + 0.08 * Z1)) AS PREMIUM_WRITTEN,
  ROUND(PREM * (1 + 0.035 * OFF / 365.0) / 1.021) AS PREMIUM_PLAN,
  ROUND(PREM * (1 + 0.035 * OFF / 365.0) * (1 + 0.02 * Z2)) AS EARNED_PREMIUM,
  ROUND(CLAIMS * (1 + 0.15 * Z1) * IFF(OFF > -7, IFF(LINE = 'Health', 1.125, 1.04), 1.0)) AS CLAIMS_COUNT,
  ROUND(PREM * (1 + 0.035 * OFF / 365.0) * IFF(OFF > -365, LR_NOW, LR_PRIOR) * (1 + 0.10 * Z2) * IFF(OFF > -14, 1.0 + (OFF + 14) * 0.012, 1.0)) AS CLAIMS_COST,
  ROUND(PREM * (1 + 0.035 * OFF / 365.0) * 0.75) AS CLAIMS_BUDGET,
  ROUND(IFF(LINE = 'Health', 860, 290) * (1 + 0.1 * Z1)) AS RENEWALS_DUE,
  ROUND(IFF(LINE = 'Health', 860, 290) * (1 + 0.1 * Z1) * (IFF(OFF > -365, RET_NOW, RET_PRIOR) + 0.02 * Z2)) AS RENEWALS_DONE
FROM x;

CREATE OR REPLACE TABLE AUT_DAILY_BASE AS
WITH d AS (SELECT SEQ4() - 729 AS OFF FROM TABLE(GENERATOR(ROWCOUNT => 730))),
x AS (SELECT DATEADD(day, OFF, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE) AS DAY, OFF,
             ((ABS(HASH(OFF,'a1'))%1000)/1000.0 - 0.5) AS Z1, ((ABS(HASH(OFF,'a2'))%1000)/1000.0 - 0.5) AS Z2 FROM d)
SELECT OFF AS DAY_OFFSET,
  ROUND(13.67 * (1 + 0.5 * Z1) * IFF(OFF > -30, 0.941, 1.0)) AS UNITS_SOLD,
  13.67 AS UNITS_TARGET,
  ROUND(13.67 * (1 + 0.5 * Z1) * IFF(OFF > -30, 0.941, 1.0) * 150700) AS SALES_REVENUE,
  ROUND(186000 * (1 + 0.12 * Z1) * IFF(OFF > -14, 1 - (OFF + 14) * 0.004, 1.0)) AS SERVICE_REVENUE,
  190000 AS SERVICE_BUDGET,
  ROUND(241 * (1 + 0.15 * Z2)) AS SERVICE_JOBS,
  ROUND((SELECT SUM(VALUE_SGD) FROM AUT_STOCK) * (1 + 0.032 * OFF / 30.0) * (1 + 0.004 * Z2)) AS STOCK_VALUE
FROM x;

CREATE OR REPLACE TABLE ENE_DAILY_BASE AS
WITH d AS (SELECT SEQ4() - 364 AS OFF FROM TABLE(GENERATOR(ROWCOUNT => 365))),
x AS (SELECT DATEADD(day, d.OFF, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE) AS DAY, d.OFF, s.STATION_ID, s.DAILY_FOOTFALL,
             ((ABS(HASH(d.OFF, s.STATION_ID,'e1'))%1000)/1000.0 - 0.5) AS Z1, ((ABS(HASH(d.OFF, s.STATION_ID,'e2'))%1000)/1000.0 - 0.5) AS Z2
      FROM d CROSS JOIN ENE_STATIONS s)
SELECT OFF AS DAY_OFFSET, STATION_ID,
  ROUND(DAILY_FOOTFALL * 16.0 * (1 + 0.10 * Z1) * IFF(OFF > -7, 0.974, 1.0)) AS FUEL_LITRES,
  ROUND(DAILY_FOOTFALL * 16.0) AS FUEL_PLAN,
  ROUND(DAILY_FOOTFALL * 2.62 * (1 + 0.10 * Z2) * IFF(OFF > -7, 1.034, 1.0)) AS STORE_SALES,
  ROUND(DAILY_FOOTFALL * 2.60) AS STORE_BUDGET,
  400 AS SKUS_STOCKED,
  ROUND(400 * IFF(OFF > -7, 0.021, 0.015) * (1 + 0.6 * Z1)) AS SKUS_OUT,
  IFF(ABS(HASH(OFF, STATION_ID, 'dr')) % 4 = 0, 1, 0) AS DROPS_SCHEDULED,
  IFF(ABS(HASH(OFF, STATION_ID, 'dr')) % 4 = 0
      AND (ABS(HASH(OFF, STATION_ID, 'ot')) % 1000) < IFF(OFF > -30, 968, 972), 1, 0) AS DROPS_ON_TIME
FROM x;

-- Facts are stored by day offset; these views put them on today's calendar.
CREATE OR REPLACE VIEW INS_DAILY COMMENT = 'Daily premium, plan, claims and renewals by line' AS
SELECT DATEADD(day, DAY_OFFSET, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE) AS DAY, * EXCLUDE (DAY_OFFSET) FROM INS_DAILY_BASE;
CREATE OR REPLACE VIEW AUT_DAILY COMMENT = 'Daily car sales, service revenue and stock value' AS
SELECT DATEADD(day, DAY_OFFSET, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE) AS DAY, * EXCLUDE (DAY_OFFSET) FROM AUT_DAILY_BASE;
CREATE OR REPLACE VIEW ENE_DAILY COMMENT = 'Daily fuel, store sales, stock-outs and deliveries per station' AS
SELECT DATEADD(day, DAY_OFFSET, CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE) AS DAY, * EXCLUDE (DAY_OFFSET) FROM ENE_DAILY_BASE;
