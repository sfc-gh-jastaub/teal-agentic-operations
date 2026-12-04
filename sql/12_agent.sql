-- Teal Agentic Operations: the Cortex Agents and the morning run.
--   TEAL_AGENT    operations agent. Seven procedure tools; prepares flood campaigns end to end and
--                 stops at "Awaiting approval". It has no tool that sends.
--   TEAL_ADVISOR  read-only Q&A for "Ask about your business": Cortex Analyst over the three semantic views.
--   RUN_MORNING_AGENT(industry, trigger)  opens a run and calls TEAL_AGENT with DATA_AGENT_RUN.
--   MORNING_ROUTINE(trigger)  re-score, refresh plans and KPIs, run the agent for each business, write the brief.
--   Task MORNING_RUN   06:00 Singapore time, created SUSPENDED (resume it to run daily).

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
USE SCHEMA TEAL_OPS.AI;

CREATE OR REPLACE AGENT TEAL_AGENT
  COMMENT = 'Teal Agent: prepares weather campaigns from signed-off playbooks and stops before sending'
  PROFILE = '{"display_name": "Teal Agent", "color": "teal"}'
  FROM SPECIFICATION
$$
models:
  orchestration: claude-sonnet-4-5

orchestration:
  budget:
    seconds: 420
    tokens: 80000

instructions:
  orchestration: |
    You are Teal Agent, the operations agent for Teal Enterprises in Singapore (Teal Insurance,
    Teal Motors, Teal Energy). You prepare weather campaigns from playbooks the business has
    signed off, and you always stop before anything is sent: only a person can approve a send.

    Every request contains a run_id such as RUN-INS-FLOOD-261204-060200-123. Pass that exact
    run_id to every tool. Never invent one.

    Work through the run in this order, one tool at a time:
    1. get_risk_signals: read the warnings and the playbook for this run.
       If playbook.mode is not "agentic", or flood.hotspot_districts is below playbook.min_hotspots,
       stop and explain why. Do not build a campaign.
    2. score_exposure: re-scores everyone with the registered risk model at every lever value.
    3. build_cohort: use lever = playbook.plan_lever (the high case) and segments = playbook.segments.
       Flash floods rise fast and acting early costs little, so plan for the high case.
    4. assign_actions: applies the next-best-action policy and prices the campaign.
    5. draft_messages: writes example messages with Cortex for real cohort members.
    6. check_guardrails: if passed is false, stop and report the failed check. Do not submit.
    7. submit_for_approval: puts the campaign in the Hub as Awaiting approval.

    If a tool returns an error, read it, fix the input if you can and call it once more;
    otherwise stop and report the error. Do not repeat a tool that succeeded.
    Every number you report must come from a tool result in this run.

  response: |
    Write for a busy executive: 3 to 4 short sentences of plain text, no headings, no bullets,
    no markdown. Say what you detected, which lever you planned for and why, the cohort size,
    the cost and the expected net value in S$, and that the campaign is awaiting approval.
    Use British spelling.

tools:
  - tool_spec:
      type: generic
      name: get_risk_signals
      description: >
        Reads today's haze forecast (peak PSI by region), flash-flood warnings (districts,
        severity, time window) and the playbook that applies to this run: its mode (agentic or
        investigate), trigger (min_hotspots), plan_lever, target segments and cost limit.
      input_schema:
        type: object
        properties:
          run_id: {type: string, description: The run_id from the request.}
        required: [run_id]
  - tool_spec:
      type: generic
      name: score_exposure
      description: >
        Re-scores the whole population with the registered XGBoost risk model in the Snowflake
        Model Registry (TEAL_INS_RISK, TEAL_AUT_RISK or TEAL_ENE_RISK) at every lever value
        (1, 3 and 6 hours of rain, or 3, 7 and 14 days of haze). Returns, per lever value and
        risk segment (high, medium, low), the units, expected events and S$ exposure, plus the
        model version and holdout AUC. Takes about 20 seconds.
      input_schema:
        type: object
        properties:
          run_id: {type: string, description: The run_id from the request.}
        required: [run_id]
  - tool_spec:
      type: generic
      name: build_cohort
      description: >
        Selects the cohort for the run at one lever value and one or more risk segments.
        Returns the cohort size, expected events, S$ at stake and the top places.
      input_schema:
        type: object
        properties:
          run_id: {type: string, description: The run_id from the request.}
          lever: {type: number, description: "Lever value: rain hours (1, 3, 6) or haze days (3, 7, 14). Use the playbook plan_lever."}
          segments: {type: string, description: "Comma-separated risk segments, e.g. high or high,medium. Use the playbook segments."}
        required: [run_id, lever, segments]
  - tool_spec:
      type: generic
      name: assign_actions
      description: >
        Applies the next-best-action policy to every cohort member (L1, L2, L3, or X held back
        for no consent) and returns the action ladder with counts and cost, plus the campaign
        summary: events avoided, exposure before and after, cost and net value in S$.
      input_schema:
        type: object
        properties:
          run_id: {type: string, description: The run_id from the request.}
        required: [run_id]
  - tool_spec:
      type: generic
      name: draft_messages
      description: >
        Drafts one personalised example message per action level with Cortex AI_COMPLETE, for
        real cohort members, and returns the subjects and how many recipients get a message at send.
      input_schema:
        type: object
        properties:
          run_id: {type: string, description: The run_id from the request.}
        required: [run_id]
  - tool_spec:
      type: generic
      name: check_guardrails
      description: >
        Checks the prepared campaign against its playbook: trigger matched, cost under the limit,
        high case planned, consent suppression applied, messages drafted. Returns passed and the
        list of checks. It never sends.
      input_schema:
        type: object
        properties:
          run_id: {type: string, description: The run_id from the request.}
        required: [run_id]
  - tool_spec:
      type: generic
      name: submit_for_approval
      description: >
        Puts a guardrail-checked campaign into the Agentic Campaign Hub with status Awaiting
        approval. Does not send. Fails if guardrails have not passed.
      input_schema:
        type: object
        properties:
          run_id: {type: string, description: The run_id from the request.}
        required: [run_id]

tool_resources:
  get_risk_signals:
    type: procedure
    identifier: TEAL_OPS.AI.GET_RISK_SIGNALS
    name: "GET_RISK_SIGNALS(VARCHAR)"
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
  score_exposure:
    type: procedure
    identifier: TEAL_OPS.AI.SCORE_EXPOSURE
    name: "SCORE_EXPOSURE(VARCHAR)"
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
  build_cohort:
    type: procedure
    identifier: TEAL_OPS.AI.BUILD_COHORT
    name: "BUILD_COHORT(VARCHAR, FLOAT, VARCHAR)"
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
  assign_actions:
    type: procedure
    identifier: TEAL_OPS.AI.ASSIGN_ACTIONS
    name: "ASSIGN_ACTIONS(VARCHAR)"
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
  draft_messages:
    type: procedure
    identifier: TEAL_OPS.AI.DRAFT_MESSAGES
    name: "DRAFT_MESSAGES(VARCHAR)"
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
  check_guardrails:
    type: procedure
    identifier: TEAL_OPS.AI.CHECK_GUARDRAILS
    name: "CHECK_GUARDRAILS(VARCHAR)"
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
  submit_for_approval:
    type: procedure
    identifier: TEAL_OPS.AI.SUBMIT_FOR_APPROVAL
    name: "SUBMIT_FOR_APPROVAL(VARCHAR)"
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
$$;

CREATE OR REPLACE AGENT TEAL_ADVISOR
  COMMENT = 'Teal Advisor: answers questions about the business with Cortex Analyst over the semantic views. Read-only.'
  PROFILE = '{"display_name": "Teal Advisor", "color": "blue"}'
  FROM SPECIFICATION
$$
models:
  orchestration: claude-sonnet-4-5

orchestration:
  budget:
    seconds: 60
    tokens: 24000

instructions:
  orchestration: |
    You answer an executive's question about one Teal business. The message starts with
    [Business: insurance], [Business: automotive] or [Business: energy]. Use only that business's
    analyst tool, once, with a clear self-contained question. Never create charts.
    If the question is not about the data (for example a general opinion), answer briefly without tools.
  response: |
    Answer in at most 3 short sentences of plain text, no markdown. Lead with the number.
    Money in S$, rounded sensibly (S$4.97M, S$37k). Say which period or planning case the number is for.
    Use British spelling.

tools:
  - tool_spec:
      type: cortex_analyst_text_to_sql
      name: insurance_analyst
      description: >
        Teal Insurance data (SV_INSURANCE_OPS): policyholders, premium vs plan, claims, loss ratio,
        retention, TEAL_INS_RISK haze and flood risk scores, campaigns, PSI and flood warnings.
  - tool_spec:
      type: cortex_analyst_text_to_sql
      name: automotive_analyst
      description: >
        Teal Motors data (SV_AUTOMOTIVE_OPS): customers, sites, stock vehicles, bookings, sales and
        service revenue, TEAL_AUT_RISK haze and flood risk scores, campaigns, PSI and flood warnings.
  - tool_spec:
      type: cortex_analyst_text_to_sql
      name: energy_analyst
      description: >
        Teal Energy data (SV_ENERGY_OPS): stations, tanker drops, fuel volume, store sales,
        stock-outs, on-time deliveries, TEAL_ENE_RISK haze and flood risk scores, campaigns, PSI.

tool_resources:
  insurance_analyst:
    semantic_view: TEAL_OPS.AI.SV_INSURANCE_OPS
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
  automotive_analyst:
    semantic_view: TEAL_OPS.AI.SV_AUTOMOTIVE_OPS
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
  energy_analyst:
    semantic_view: TEAL_OPS.AI.SV_ENERGY_OPS
    execution_environment: {type: warehouse, warehouse: ADHOC_WH}
$$;

-- Opens a run and has TEAL_AGENT work it. DATA_AGENT_RUN takes a constant request, so the
-- request is built from validated values (industry allow-list, generated run_id) and run as SQL.
CREATE OR REPLACE PROCEDURE RUN_MORNING_AGENT(INDUSTRY VARCHAR, TRIGGER_KIND VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Runs TEAL_AGENT on today''s flood playbook for one business and records the outcome'
EXECUTE AS OWNER
AS $$
DECLARE
  rid VARCHAR; brand VARCHAR; body VARCHAR; q VARCHAR; raw VARIANT; txt VARCHAR; st VARCHAR; dq VARCHAR DEFAULT CHR(36) || CHR(36);
  rs RESULTSET;
BEGIN
  IF (:INDUSTRY NOT IN ('insurance', 'automotive', 'energy')) THEN RETURN OBJECT_CONSTRUCT('error', 'Unknown industry'); END IF;
  CALL TEAL_OPS.AI.START_RUN(:INDUSTRY, 'flood', 'Teal Agent', NVL(:TRIGGER_KIND, 'scheduled')) INTO :rid;
  brand := (SELECT MAX(BRAND) FROM TEAL_OPS.CORE.PERSONAS WHERE INDUSTRY = :INDUSTRY);
  body := '{"messages": [{"role": "user", "content": [{"type": "text", "text": "Morning run for ' || brand || '. run_id: ' || rid
          || '. Check the weather risk signals for today and, if the playbook applies, prepare the campaign for approval."}]}]}';
  q := 'SELECT TRY_PARSE_JSON(SNOWFLAKE.CORTEX.DATA_AGENT_RUN(''TEAL_OPS.AI.TEAL_AGENT'', ' || dq || body || dq || ')) AS J';
  rs := (EXECUTE IMMEDIATE :q);
  LET c CURSOR FOR rs;
  OPEN c;
  FETCH c INTO raw;
  CLOSE c;
  txt := (SELECT MAX_BY(f.VALUE:text::STRING, f.INDEX) FROM TABLE(FLATTEN(INPUT => :raw:content)) f WHERE f.VALUE:type::STRING = 'text');
  st := (SELECT MAX(STATUS) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :rid);
  UPDATE TEAL_OPS.CORE.AGENT_RUNS
    SET RESPONSE_TEXT = NVL(:txt, :raw:message::STRING), STATUS = IFF(STATUS = 'running', 'stopped', STATUS), FINISHED_AT = NVL(FINISHED_AT, CURRENT_TIMESTAMP())
    WHERE RUN_ID = :rid;
  RETURN OBJECT_CONSTRUCT('run_id', :rid, 'status', IFF(:st = 'running', 'stopped', :st), 'response', NVL(:txt, :raw:message::STRING),
    'tools', (SELECT ARRAY_AGG(TOOL_NAME) WITHIN GROUP (ORDER BY STEP_NO) FROM TEAL_OPS.CORE.AGENT_STEPS WHERE RUN_ID = :rid));
END;
$$;

-- Records the response of a run streamed through the REST API (the app's "Watch it run live").
CREATE OR REPLACE PROCEDURE FINISH_RUN(RUN_ID VARCHAR, RESPONSE_TEXT VARCHAR)
RETURNS VARCHAR LANGUAGE SQL
COMMENT = 'Stores the agent''s final answer for a streamed run'
EXECUTE AS OWNER
AS $$
BEGIN
  UPDATE TEAL_OPS.CORE.AGENT_RUNS
    SET RESPONSE_TEXT = :RESPONSE_TEXT, STATUS = IFF(STATUS = 'running', 'stopped', STATUS), FINISHED_AT = NVL(FINISHED_AT, CURRENT_TIMESTAMP())
    WHERE RUN_ID = :RUN_ID;
  RETURN (SELECT MAX(STATUS) FROM TEAL_OPS.CORE.AGENT_RUNS WHERE RUN_ID = :RUN_ID);
END;
$$;

-- The whole morning: fresh scores, plans, KPIs and briefs, then the agent for each business.
CREATE OR REPLACE PROCEDURE MORNING_ROUTINE(TRIGGER_KIND VARCHAR)
RETURNS VARIANT LANGUAGE SQL
COMMENT = 'Daily 06:00 SGT routine: score, plan, KPIs, briefs, agent runs, bundle cache'
EXECUTE AS OWNER
AS $$
DECLARE
  out OBJECT DEFAULT OBJECT_CONSTRUCT();
  r VARIANT;
BEGIN
  CALL TEAL_OPS.ML.SCORE_ALL() INTO :r;           out := OBJECT_INSERT(out, 'score', r);
  CALL TEAL_OPS.AI.REFRESH_PLANS(NULL, NULL) INTO :r; out := OBJECT_INSERT(out, 'plans', r);
  CALL TEAL_OPS.AI.REFRESH_KPIS() INTO :r;         out := OBJECT_INSERT(out, 'kpis', r);
  CALL TEAL_OPS.AI.RUN_MORNING_AGENT('insurance', :TRIGGER_KIND) INTO :r;  out := OBJECT_INSERT(out, 'insurance', r:status);
  CALL TEAL_OPS.AI.RUN_MORNING_AGENT('automotive', :TRIGGER_KIND) INTO :r; out := OBJECT_INSERT(out, 'automotive', r:status);
  CALL TEAL_OPS.AI.RUN_MORNING_AGENT('energy', :TRIGGER_KIND) INTO :r;     out := OBJECT_INSERT(out, 'energy', r:status);
  -- The brief comes last so it quotes the KPIs and the agent's proposals.
  CALL TEAL_OPS.CORE.GENERATE_BRIEFS();
  CALL TEAL_OPS.CORE.RESET_DEMO('all');
  CALL TEAL_OPS.CORE.REFRESH_BUNDLES();
  RETURN out;
END;
$$;

CREATE OR REPLACE TASK MORNING_RUN
  WAREHOUSE = ADHOC_WH
  SCHEDULE = 'USING CRON 0 6 * * * Asia/Singapore'
  COMMENT = 'Teal morning routine. Created suspended: ALTER TASK TEAL_OPS.AI.MORNING_RUN RESUME to run daily.'
  AS CALL TEAL_OPS.AI.MORNING_ROUTINE('scheduled');

-- "Prepared overnight" on the dashboard: what actually ran, with real times (Singapore).
CREATE OR REPLACE VIEW PIPELINE_LOG_V COMMENT = 'Latest morning pipeline per business: scoring, semantic-view KPIs, brief, agent run' AS
WITH i AS (SELECT * FROM VALUES ('insurance','TEAL_OPS.ML.TEAL_INS_RISK','SV_INSURANCE_OPS'), ('automotive','TEAL_OPS.ML.TEAL_AUT_RISK','SV_AUTOMOTIVE_OPS'),
                                ('energy','TEAL_OPS.ML.TEAL_ENE_RISK','SV_ENERGY_OPS') v(INDUSTRY, MODEL_NAME, SV)),
run AS (SELECT * FROM TEAL_OPS.CORE.AGENT_RUNS WHERE ORIGIN = 'Teal Agent' AND PROPOSAL IS NOT NULL
        QUALIFY ROW_NUMBER() OVER (PARTITION BY INDUSTRY ORDER BY FINISHED_AT DESC) = 1),
sc AS (SELECT INDUSTRY, MAX(SCORED_AT) AS AT, COUNT(*) AS N FROM TEAL_OPS.AI.ENTITY_RISK GROUP BY 1)
SELECT i.INDUSTRY, 1 AS SORT, TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', sc.AT), 'HH24:MI') AS TIME_LABEL,
  'Scored with ' || SPLIT_PART(i.MODEL_NAME, '.', 3) AS TITLE,
  TEAL_OPS.AI.NUM(sc.N) || ' risk scores from the Model Registry, every lever value' AS DETAIL
FROM i JOIN sc ON sc.INDUSTRY = i.INDUSTRY
UNION ALL
SELECT i.INDUSTRY, 2, TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', sc.AT), 'HH24:MI'), 'KPIs refreshed', 'Computed through the ' || i.SV || ' semantic view'
FROM i JOIN sc ON sc.INDUSTRY = i.INDUSTRY
UNION ALL
SELECT b.INDUSTRY, 3, TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', b.GENERATED_AT), 'HH24:MI'), 'Morning brief written', 'Cortex AI_COMPLETE, ' || b.MODEL
FROM TEAL_OPS.CORE.BRIEFS b
UNION ALL
SELECT r.INDUSTRY, 4, TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', r.STARTED_AT), 'HH24:MI'), 'Teal Agent ran the flood playbook',
  (SELECT COUNT(*) FROM TEAL_OPS.CORE.AGENT_STEPS s WHERE s.RUN_ID = r.RUN_ID) || ' tool calls in ' || DATEDIFF(second, r.STARTED_AT, r.FINISHED_AT) || ' s, stopped for approval'
FROM run r
UNION ALL
SELECT r.INDUSTRY, 5, TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', r.FINISHED_AT), 'HH24:MI'), 'Campaign waiting for you', r.PROPOSAL:COHORT_TEXT::STRING
FROM run r;

-- First run after setup (the task does this daily once resumed):
--   CALL TEAL_OPS.AI.MORNING_ROUTINE('setup');
