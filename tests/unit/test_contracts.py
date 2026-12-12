"""Data contracts are code: they must parse, and the generator (our stand-in for the
source systems) must honour them, otherwise CI fails before bad data ships."""

import pytest

from commissions_pipeline.contracts.contract import _parse, all_contracts, load_contract
from commissions_pipeline.ingestion.bronze_ingest import INCREMENTAL_TABLES, REFERENCE_TABLES
from commissions_pipeline.ingestion.generate_synthetic_data import GeneratorConfig, generate


def test_every_source_table_has_a_contract():
    names = {c.name for c in all_contracts()}
    assert names == set(REFERENCE_TABLES) | set(INCREMENTAL_TABLES)


def test_contract_load_types_match_ingestion_pattern():
    for name in REFERENCE_TABLES:
        assert load_contract(name).load_type == "full_snapshot"
    for name in INCREMENTAL_TABLES:
        assert load_contract(name).load_type == "incremental"


def test_generator_output_honours_every_contract():
    tables = generate(GeneratorConfig(num_agents=10, num_policies=50, seed=1))
    for contract in all_contracts():
        sent = set(tables[contract.name].columns) - {"_landed_month"}
        assert sent == set(contract.column_names), contract.name


def test_pii_is_declared_where_expected():
    assert load_contract("agents").pii_columns == {
        "first_name": "name",
        "last_name": "name",
        "email": "email",
        "license_number": "government_id",
    }


def test_invalid_contract_is_rejected():
    with pytest.raises(ValueError, match="primary key"):
        _parse(
            {
                "name": "x",
                "owner": "o",
                "primary_key": ["nope"],
                "load_type": "incremental",
                "freshness_sla_hours": 1,
                "columns": [{"name": "id", "type": "string"}],
            }
        )
