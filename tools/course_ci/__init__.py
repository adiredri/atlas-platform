"""Data Atlas content pipeline: validators and the content build.

Content lives as Markdown/YAML under course/. This package validates it like a data pipeline
(schemas = contracts, validators = tests) and compiles it to chunked JSON for the site.

    python -m tools.course_ci validate            # all checks on course/
    python -m tools.course_ci validate --root course/examples
    python -m tools.course_ci build --out site/public/content
"""
