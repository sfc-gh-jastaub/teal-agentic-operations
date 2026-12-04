-- Teal Agentic Operations: train and register one XGBoost weather-risk model per business.
--   TEAL_OPS.ML.TEAL_INS_RISK  P(admission | haze) and P(motor claim | flash flood), per policyholder
--   TEAL_OPS.ML.TEAL_AUT_RISK  P(filter/aircon job | haze) per customer and P(flood damage) per stock vehicle
--   TEAL_OPS.ML.TEAL_ENE_RISK  P(mask stock-out | haze) per station and P(failed drop | flood) per tanker drop
-- Scenario (IS_FLOOD) and the lever (haze days / rain hours) are features, so one model answers
-- "what if the haze lasts 14 days?" by re-scoring. Training runs inside Snowflake (no local Python).

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
USE SCHEMA TEAL_OPS.ML;

CREATE TABLE IF NOT EXISTS MODEL_CARDS (
  MODEL_NAME STRING, MODEL_VERSION STRING, BUSINESS STRING, DESCRIPTION STRING,
  HOLDOUT_AUC DOUBLE, AUC_HAZE DOUBLE, AUC_FLOOD DOUBLE, TRAIN_ROWS NUMBER, HOLDOUT_ROWS NUMBER,
  TOP_FEATURES VARIANT, TRAINED_AT TIMESTAMP_LTZ)
  COMMENT = 'One row per registered weather-risk model: holdout quality and main drivers';

CREATE OR REPLACE PROCEDURE TRAIN_RISK_MODEL(BUSINESS VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python', 'snowflake-ml-python==2.10.0', 'xgboost', 'scikit-learn', 'pandas')
HANDLER = 'main'
COMMENT = 'Trains the weather-risk XGBoost model for one business (INS, AUT, ENE) and logs it to the Model Registry as V1.'
EXECUTE AS CALLER
AS
$$
import xgboost as xgb
from sklearn.metrics import roc_auc_score
from snowflake.ml.model import task
from snowflake.ml.registry import Registry
from snowflake.snowpark.functions import col

FEATURES = {
    "INS": ["IS_FLOOD", "LEVER", "AGE", "ASTHMA", "COPD", "OTHER_CHRONIC", "PRIOR_HAZE_ADMISSION", "REFILL_DUE_SOON",
            "REGION_PSI", "CAR_AGE", "DRIVES_PEAK", "HOME_FLOOD_SEV", "COMMUTE_FLOOD_SEV"],
    "AUT": ["IS_FLOOD", "LEVER", "MONTHS_SINCE_FILTER", "CAR_AGE", "AIRCON_COMPLAINT", "REGION_PSI", "SITE_FLOOD_SEV", "DECK_RANK"],
    "ENE": ["IS_FLOOD", "LEVER", "MASK_STOCK_DAYS", "DAILY_FOOTFALL", "NEAR_ESTATE", "REGION_PSI", "STATION_FLOOD_SEV",
            "LOW_LYING", "TANK_PCT", "DROP_OFFSET_H"],
}
PARAMS = {
    "INS": dict(n_estimators=400, max_depth=5, learning_rate=0.06, min_child_weight=10),
    "AUT": dict(n_estimators=350, max_depth=5, learning_rate=0.06, min_child_weight=10),
    "ENE": dict(n_estimators=250, max_depth=4, learning_rate=0.06, min_child_weight=3),
}
COMMENTS = {
    "INS": "Teal Insurance weather risk: haze respiratory admission and flash-flood motor claim probability per policyholder.",
    "AUT": "Teal Automotive weather risk: haze service-job probability per customer and flood-damage probability per stock vehicle.",
    "ENE": "Teal Energy weather risk: haze mask stock-out probability per station and flood failed-drop probability per tanker drop.",
}


def main(session, business):
    b = business.upper()
    feats = FEATURES[b]
    name = f"TEAL_{b}_RISK"
    src = session.table(f"TEAL_OPS.DATA.TRAIN_{b}")
    train_df = src.filter(~col("HOLDOUT"))
    train = train_df.select(feats + ["EVENT"]).to_pandas()
    test = src.filter(col("HOLDOUT")).select(feats + ["EVENT", "P_TRUE"]).to_pandas()

    model = xgb.XGBClassifier(subsample=0.85, colsample_bytree=0.9, reg_lambda=2.0, tree_method="hist",
                              eval_metric="logloss", random_state=11, **PARAMS[b])
    model.fit(train[feats], train["EVENT"])
    p = model.predict_proba(test[feats])[:, 1]
    metrics = {
        "holdout_auc": round(float(roc_auc_score(test["EVENT"], p)), 4),
        "holdout_rows": int(len(test)), "train_rows": int(len(train)),
        "holdout_event_rate": round(float(test["EVENT"].mean()), 5),
        "holdout_mean_score": round(float(p.mean()), 5),
        "corr_with_simulator": round(float(test["P_TRUE"].corr(__import__("pandas").Series(p, index=test.index))), 4),
    }
    for scen in (0, 1):
        m = test["IS_FLOOD"] == scen
        if m.sum() and test.loc[m, "EVENT"].nunique() == 2:
            metrics[f"auc_{'flood' if scen else 'haze'}"] = round(float(roc_auc_score(test.loc[m, "EVENT"], p[m.values])), 4)

    reg = Registry(session=session, database_name="TEAL_OPS", schema_name="ML")
    if name in [m.name for m in reg.models()]:
        reg.delete_model(name)
    sample = train_df.sort(col("ENTITY_ID"), col("EPISODE_ID")).select(feats).limit(500)
    mv = reg.log_model(
        model, model_name=name, version_name="V1", sample_input_data=sample,
        target_platforms=["WAREHOUSE"], task=task.Task.TABULAR_BINARY_CLASSIFICATION,
        options={"enable_explainability": True}, metrics=metrics, comment=COMMENTS[b],
    )
    imp = sorted(zip(feats, [float(x) for x in model.feature_importances_]), key=lambda t: -t[1])
    top = [{"feature": f, "importance": round(v, 3)} for f, v in imp[:6]]
    session.sql("DELETE FROM TEAL_OPS.ML.MODEL_CARDS WHERE MODEL_NAME = ?", params=[f"TEAL_OPS.ML.{name}"]).collect()
    session.sql(
        "INSERT INTO TEAL_OPS.ML.MODEL_CARDS SELECT ?, 'V1', ?, ?, ?, ?, ?, ?, ?, PARSE_JSON(?), CURRENT_TIMESTAMP()",
        params=[f"TEAL_OPS.ML.{name}", b, COMMENTS[b], metrics["holdout_auc"], metrics.get("auc_haze"),
                metrics.get("auc_flood"), metrics["train_rows"], metrics["holdout_rows"], __import__("json").dumps(top)],
    ).collect()
    return {"model": f"TEAL_OPS.ML.{name}", "version": mv.version_name, "metrics": metrics, "top_features": top}
$$;

CALL TRAIN_RISK_MODEL('ENE');
CALL TRAIN_RISK_MODEL('AUT');
CALL TRAIN_RISK_MODEL('INS');

SHOW MODELS IN SCHEMA TEAL_OPS.ML;
