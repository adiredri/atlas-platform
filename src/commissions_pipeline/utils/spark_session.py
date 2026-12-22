# מה הקובץ: מפעל אחד (factory) ליצירת SparkSession, נקודת הכניסה לכל עבודה ב-Spark.
# למה הוא כאן: ההבדלים בין מחשב מקומי, Docker ו-Databricks מרוכזים כאן ולא בכל משימה.
# מה נכנס: שם האפליקציה.
# מה יוצא: SparkSession מוכן לעבודה עם Delta.

"""Spark session factory.

One function builds the SparkSession everywhere — local pytest runs, the
Docker container, and Databricks jobs — so environment differences live here
instead of being duplicated across every job entrypoint. On Databricks, the
cluster already provides a SparkSession with Delta configured, so
`get_spark()` simply returns the active session there.
"""

from __future__ import annotations

from pyspark.sql import SparkSession


# המשתנה הזה קיים רק בתוך Databricks.
def _running_on_databricks() -> bool:
    import os

    return "DATABRICKS_RUNTIME_VERSION" in os.environ


# ב-Databricks כבר יש session. במקום אחר משתמשים בקיים, ואם אין, בונים אחד מקומי.
def get_spark(app_name: str = "commissions-pipeline") -> SparkSession:
    # On Databricks (classic or serverless) a session already exists; never build one there.
    if _running_on_databricks():
        return SparkSession.builder.getOrCreate()
    active = SparkSession.getActiveSession()
    if active is not None:
        return active

    # הייבוא נמצא בתוך הפונקציה, כי ב-Databricks אין צורך בחבילה הזאת.
    from delta import configure_spark_with_delta_pip

    # הגדרות מקומיות: כל הליבות של המחשב, 8 מחיצות ב-shuffle (ערבוב נתונים בין מחשבים)
    # כי הנתונים קטנים, ואזור זמן UTC כדי שתאריכים לא יזוזו.
    builder = (
        SparkSession.builder.appName(app_name)
        .master("local[*]")
        .config("spark.sql.extensions", "io.delta.sql.DeltaSparkSessionExtension")
        .config("spark.sql.catalog.spark_catalog", "org.apache.spark.sql.delta.catalog.DeltaCatalog")
        .config("spark.sql.shuffle.partitions", "8")
        .config("spark.driver.memory", "2g")
        .config("spark.sql.session.timeZone", "UTC")
    )
    return configure_spark_with_delta_pip(builder).getOrCreate()
