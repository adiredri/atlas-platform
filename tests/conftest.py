# מה הקובץ: הגדרות משותפות ל-pytest (כלי הבדיקות).
# למה הוא כאן: כל הבדיקות משתמשות באותו SparkSession, כי יצירתו איטית.

import pytest

from commissions_pipeline.utils.spark_session import get_spark


# fixture: משאב שנוצר פעם אחת לכל ריצת הבדיקות ונמסר לכל בדיקה.
@pytest.fixture(scope="session")
def spark():
    session = get_spark("pytest")
    yield session
    session.stop()
