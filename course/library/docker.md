## מה זה

Docker אורז אפליקציה עם התלויות שלה לתמונה (image), שמופעלת כקונטיינר מבודד. אותה תמונה רצה אותו דבר בכל מחשב או שרת.

## מתי משתמשים

לפיתוח וסביבות הרצה עקביות, לבדיקות עם Spark מקומי, ולפריסת שירותים. פלטפורמות מנוהלות כמו Databricks serverless מסתירות את זה.

## דוגמה

```dockerfile
# docker/Dockerfile (shortened)
FROM python:3.11-slim-bookworm
# OpenJDK 17 is required by PySpark
RUN apt-get update && \
    apt-get install -y --no-install-recommends openjdk-17-jre-headless procps
ENV JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
```

## חלופות

Podman, venv מקומי, devcontainers

## עלות ומורכבות

קל לשימוש. מורכבות: גודל תמונות, אבטחה (לא להריץ כ-root, לסרוק תלויות) ורישיון Docker Desktop בארגונים גדולים.

## איפה זה בפרויקט

docker/Dockerfile ו-docker/docker-compose.yml: סביבת Spark ו-Java מקומית לבדיקות. תיקון Java שנמצא דרך הקונטיינר הוא PR 2.
