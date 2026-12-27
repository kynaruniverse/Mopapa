from pathlib import Path
import hashlib
import json

import bagit
import rfc8785
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[1]
BAG = ROOT / "fixtures" / "portable-archive-v1" / "minimal-bag"
SCHEMAS = Path(__file__).resolve().parents[2] / "schemas" / "portable-archive-v1"

def strict_json(path):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError(f"duplicate JSON property {key!r} in {path}")
            result[key] = value
        return result
    def reject(value):
        raise ValueError(f"invalid JSON constant {value!r} in {path}")
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=pairs, parse_constant=reject)

def validate_schema(value, schema_path):
    schema = strict_json(schema_path)
    Draft202012Validator.check_schema(schema)
    errors = sorted(
        Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(value),
        key=lambda error: list(error.absolute_path)
    )
    if errors:
        raise AssertionError(
            f"{schema_path.name}: " + "; ".join(
                f"{list(e.absolute_path)}: {e.message}" for e in errors
            )
        )

def main():
    bag = bagit.Bag(str(BAG))
    bag.validate()

    descriptor = strict_json(BAG / "data/gregoir-archive.json")
    validate_schema(descriptor, SCHEMAS / "archive-descriptor.schema.json")

    expected = {
        "sources", "knowledge", "evidence", "governance",
        "system", "conversations", "messages"
    }
    if set(descriptor["collections"]) != expected:
        raise AssertionError("descriptor does not declare exactly seven domain collections")

    records_by_identity = {}
    for collection in sorted(expected):
        path = BAG / f"data/records/{collection}.json"
        value = strict_json(path)
        validate_schema(value, SCHEMAS / "collection.schema.json")
        if value["collection"] != collection:
            raise AssertionError(f"collection path/content mismatch: {collection}")
        for envelope in value["records"]:
            if envelope["datasetId"] != descriptor["dataset"]["datasetId"]:
                raise AssertionError("record dataset identity mismatch")
            if envelope["recordId"] != envelope["record"].get("id"):
                raise AssertionError("record identity mismatch")
            key = (envelope["datasetId"], collection, envelope["recordId"])
            if key in records_by_identity:
                raise AssertionError("duplicate record identity")
            records_by_identity[key] = envelope["record"]

    assets = strict_json(BAG / "data/assets/collections.json")
    validate_schema(assets, SCHEMAS / "assets.schema.json")
    for asset in assets["assets"]:
        payload = BAG / asset["path"]
        if not payload.is_file():
            raise AssertionError(f"missing asset payload: {asset['id']}")
        actual = hashlib.sha512(payload.read_bytes()).hexdigest()
        if actual != asset["sha512"]:
            raise AssertionError(f"asset SHA-512 mismatch: {asset['id']}")

    integrity = strict_json(BAG / "data/integrity/records-sha512.json")
    validate_schema(integrity, SCHEMAS / "integrity.schema.json")
    integrity_seen = set()
    for entry in integrity["records"]:
        key = (entry["datasetId"], entry["collection"], entry["recordId"])
        if key in integrity_seen or key not in records_by_identity:
            raise AssertionError("duplicate or orphan integrity entry")
        integrity_seen.add(key)
        digest_input = {
            "datasetId": entry["datasetId"],
            "collection": entry["collection"],
            "recordId": entry["recordId"],
            "record": records_by_identity[key]
        }
        actual = hashlib.sha512(rfc8785.dumps(digest_input)).hexdigest()
        if actual != entry["sha512"]:
            raise AssertionError("RFC 8785 record digest mismatch")
    if integrity_seen != set(records_by_identity):
        raise AssertionError("integrity index does not cover every domain record")

    source_fixture = ROOT / "fixtures/portable-archive-v1/chatgpt-export"
    conversations = strict_json(source_fixture / "conversations.json")
    if len(conversations) != 1:
        raise AssertionError("synthetic ChatGPT conversation fixture missing")
    mapping = conversations[0]["mapping"]
    if not any(node.get("message") is None for node in mapping.values()):
        raise AssertionError("graph-only node fixture missing")
    parts = mapping["node-user"]["message"]["content"]["parts"]
    if not any(isinstance(part, dict) for part in parts):
        raise AssertionError("multimodal part fixture missing")

    library = strict_json(source_fixture / "library_files.json")
    states = {entry["status"] for entry in library}
    if not {"ready", "created", "failed"}.issubset(states):
        raise AssertionError("library availability states fixture incomplete")

    print("BagIt validation passed.")
    print("Descriptor, seven collection, asset and integrity schemas passed.")
    print("Asset and RFC 8785 record SHA-512 digests passed.")
    print("Synthetic ChatGPT graph, multimodal and availability fixtures passed.")

if __name__ == "__main__":
    main()
