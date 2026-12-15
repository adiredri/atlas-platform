"""Lab 15 check: an Event Hubs stage in Terraform and the ADR that justifies it.

    python -m pytest course/labs/azure/lab15_event_hubs_stage/test_lab15.py -q

Point ATLAS_LAB15_DIR at the folder that holds your own event_hubs.tf and adr.md. The checks read the text
of the files: they prove the structure and the least-privilege choices, not that `terraform apply` works.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
TARGET = Path(os.environ.get("ATLAS_LAB15_DIR") or HERE / "reference").resolve()
TF = (TARGET / "event_hubs.tf").read_text(encoding="utf8")
ADR = (TARGET / "adr.md").read_text(encoding="utf8")


def blocks(text: str) -> dict[tuple[str, str], str]:
    """(resource type, name) -> body, found by matching braces."""
    out = {}
    for m in re.finditer(r'resource\s+"([\w]+)"\s+"([\w]+)"\s*\{', text):
        depth, i = 1, m.end()
        while depth and i < len(text):
            depth += {"{": 1, "}": -1}.get(text[i], 0)
            i += 1
        out[(m.group(1), m.group(2))] = text[m.end() : i - 1]
    return out


RES = blocks(TF)


def of_type(t: str) -> list[str]:
    return [body for (rt, _), body in RES.items() if rt == t]


def test_the_four_resources_are_declared():
    for t in (
        "azurerm_eventhub_namespace",
        "azurerm_eventhub",
        "azurerm_eventhub_consumer_group",
        "azurerm_role_assignment",
    ):
        assert of_type(t), f"missing resource {t}"


def test_the_namespace_supports_kafka_and_forces_tls():
    ns = of_type("azurerm_eventhub_namespace")[0]
    assert re.search(r'sku\s*=\s*"(Standard|Premium)"', ns), (
        "the Kafka endpoint needs Standard or higher"
    )
    assert re.search(r'minimum_tls_version\s*=\s*"1\.2"', ns)
    assert "local.tags" in ns and "local.name_prefix" in ns, (
        "names and tags come from the shared locals"
    )


def test_partitions_and_retention_are_chosen_on_purpose():
    eh = of_type("azurerm_eventhub")[0]
    assert int(re.search(r"partition_count\s*=\s*(\d+)", eh).group(1)) >= 2
    assert int(re.search(r"message_retention\s*=\s*(\d+)", eh).group(1)) >= 1
    assert "partition_count" in eh and "#" in eh, "say why in a comment"


def test_there_is_no_secret_in_the_file():
    assert not re.search(
        r"(connection_string|primary_key|secondary_key|password|sas)\s*=\s*\"", TF, re.IGNORECASE
    )
    assert not re.search(r"\bAKIA|\bSharedAccessKey=", TF)


def test_the_role_is_the_narrowest_one_at_the_narrowest_scope():
    ra = of_type("azurerm_role_assignment")[0]
    assert "Azure Event Hubs Data Receiver" in ra
    assert not re.search(r'"(Owner|Contributor)"', ra)
    scope = re.search(r"scope\s*=\s*([\w\.\[\]]+)", ra).group(1)
    assert scope.startswith("azurerm_eventhub.") and ".id" in scope, (
        "scope the role to the event hub, not the group"
    )


def test_the_adr_has_the_template_sections_and_real_alternatives():
    for h in ("Status", "Date", "Context", "Options considered", "Decision", "Consequences"):
        assert re.search(rf"(\*\*{h}:\*\*|##\s+{h})", ADR), f"missing {h}"
    options = re.findall(r"^\s*\d+\.\s+\*\*", ADR, re.MULTILINE)
    assert len(options) >= 2, "an ADR with one option is an announcement"
    assert re.search(r"[Rr]evisit", ADR), "say when the decision should be reconsidered"


def test_the_adr_sizes_the_problem_before_choosing_a_tool():
    assert re.search(r"\d[\d,\.]*\s*(events|messages)", ADR), "put a number on the volume"
