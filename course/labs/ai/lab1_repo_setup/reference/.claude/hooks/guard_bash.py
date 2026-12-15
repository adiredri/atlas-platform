#!/usr/bin/env python3
"""PreToolUse hook for the Bash tool: block commands that must never run in this repo.

Claude Code sends the event as JSON on stdin. Exit code 2 blocks the tool call and the text
written to stderr is shown to the model as the reason. Exit code 0 means "no decision", and the
normal permission flow applies.
"""

from __future__ import annotations

import json
import re
import sys

# Each rule is (pattern, reason). The reason is what the model reads, so it says what to do instead.
RULES = [
    (
        re.compile(r"\bgit\s+push\b[^|;&]*--force\b|\bgit\s+push\b[^|;&]*\s-f\b"),
        "Force push is blocked. Push a new commit, or ask the owner to rewrite history.",
    ),
    (
        re.compile(r"\bterraform\s+(apply|destroy)\b"),
        "Terraform changes run only in CI. Open a PR with the plan instead.",
    ),
    (
        re.compile(r"\bdatabricks\s+bundle\s+(deploy|destroy)\b"),
        "Bundle deploys run only in CI after merge.",
    ),
    (
        re.compile(r"\b(curl|wget)\b[^|;&]*\|\s*(ba)?sh\b"),
        "Piping a download into a shell is blocked. Download, read, then run.",
    ),
    (
        re.compile(r"(^|[\s;&|])cat\s+[^|;&]*\.env\b"),
        "Reading .env files is blocked. Ask the owner for the variable name, not its value.",
    ),
]


def check(command: str) -> str | None:
    """Return the reason to block `command`, or None to let the normal flow decide."""
    for pattern, reason in RULES:
        if pattern.search(command):
            return reason
    return None


def main() -> int:
    try:
        event = json.load(sys.stdin)
        command = str((event.get("tool_input") or {}).get("command") or "")
    except (json.JSONDecodeError, AttributeError):
        # Fail closed: a hook that cannot read its input must not silently allow everything.
        print("Blocked: the guard hook could not read its input.", file=sys.stderr)
        return 2
    reason = check(command)
    if reason:
        print(f"Blocked: {reason}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
