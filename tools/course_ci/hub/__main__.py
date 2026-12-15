"""python -m tools.course_ci.hub           regenerate course/hub/tables/*.yaml and the site data
python -m tools.course_ci.hub --check   fail when they are stale or a note is missing or dangling
"""

from __future__ import annotations

import argparse
import sys

from .build import REPO, HubError, attach_notes, build_model, stale, to_files, write


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true", help="write nothing; fail when out of date")
    args = ap.parse_args(argv)
    try:
        model = attach_notes(REPO, build_model(REPO))
    except HubError as e:
        print(f"hub: {e}", file=sys.stderr)
        return 1
    problems = model.pop("problems")
    for w in model.pop("warnings", []):
        print(f"hub: warning: {w}", file=sys.stderr)
    for p in problems:
        print(f"hub: {p}", file=sys.stderr)
    files = to_files(REPO, {**model, "problems": problems})
    if args.check:
        old = stale(REPO, files)
        for o in old:
            print(f"hub: out of date: {o}", file=sys.stderr)
        if old:
            print("hub: run `python -m tools.course_ci.hub` and commit the result", file=sys.stderr)
        return 1 if problems or old else 0
    if problems:
        return 1
    write(REPO, files)
    print(
        f"hub: {len([t for t in model['tables']])} tables, {len(model['jobs'])} jobs, {len(model['adrs'])} ADRs"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
