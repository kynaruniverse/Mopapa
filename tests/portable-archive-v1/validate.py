from pathlib import Path, PurePosixPath
import hashlib
import json

import bagit
import rfc8785
from jsonschema import Draft202012Validator, FormatChecker


TESTS_ROOT = Path(__file__).resolve().parents[1]
REPOSITORY_ROOT = Path(__file__).resolve().parents[2]

BAG = TESTS_ROOT / "fixtures" / "portable-archive-v1" / "minimal-bag"
SOURCE_FIXTURE = (
    TESTS_ROOT / "fixtures" / "portable-archive-v1" / "chatgpt-export"
)
SCHEMAS = REPOSITORY_ROOT / "schemas" / "portable-archive-v1"

EXPECTED_COLLECTIONS = {
    "sources",
    "knowledge",
    "evidence",
    "governance",
    "system",
    "conversations",
    "messages",
}


def fail(message):
    raise AssertionError(message)


def strict_json(path):
    if not path.is_file():
        fail(f"Required JSON file is missing: {path}")

    def pairs(items):
        result = {}

        for key, value in items:
            if key in result:
                fail(f"Duplicate JSON property {key!r} in {path}")

            result[key] = value

        return result

    def reject(value):
        fail(f"Invalid JSON constant {value!r} in {path}")

    try:
        return json.loads(
            path.read_text(encoding="utf-8"),
            object_pairs_hook=pairs,
            parse_constant=reject,
        )
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        fail(f"Invalid JSON in {path}: {error}")


def validate_schema(value, schema_name):
    schema_path = SCHEMAS / schema_name
    schema = strict_json(schema_path)

    Draft202012Validator.check_schema(schema)

    validator = Draft202012Validator(
        schema,
        format_checker=FormatChecker(),
    )

    errors = sorted(
        validator.iter_errors(value),
        key=lambda error: (
            tuple(str(part) for part in error.absolute_path),
            error.message,
        ),
    )

    if errors:
        details = "; ".join(
            f"{list(error.absolute_path)}: {error.message}"
            for error in errors
        )
        fail(f"{schema_name}: {details}")


def safe_payload_path(relative_path, required_prefix):
    if not isinstance(relative_path, str) or not relative_path:
        fail("Payload path must be a non-empty string")

    if "\\" in relative_path:
        fail(f"Backslash is not permitted in payload path: {relative_path}")

    parsed = PurePosixPath(relative_path)

    if parsed.is_absolute():
        fail(f"Absolute payload path rejected: {relative_path}")

    if any(part in ("", ".", "..") for part in parsed.parts):
        fail(f"Unsafe payload path rejected: {relative_path}")

    if not relative_path.startswith(required_prefix):
        fail(f"Payload path is outside its required directory: {relative_path}")

    candidate = BAG.joinpath(*parsed.parts)

    if candidate.is_symlink():
        fail(f"Symlink payload rejected: {relative_path}")

    try:
        resolved = candidate.resolve(strict=True)
        resolved.relative_to(BAG.resolve())
    except (OSError, ValueError):
        fail(f"Payload path is missing or escapes the archive: {relative_path}")

    if not resolved.is_file():
        fail(f"Payload is not a regular file: {relative_path}")

    return resolved


def verify_binary_payload(entry, label, required_prefix, used_paths):
    availability = entry["availability"]
    relative_path = entry["path"]
    expected_digest = entry["sha512"]

    if availability in ("metadata-only", "failed"):
        if relative_path is not None:
            fail(
                f"{label} marked {availability} must not declare "
                "a payload path"
            )

        return False

    if availability not in ("present", "unsupported"):
        fail(f"Unknown payload availability state for {label}: {availability}")

    if relative_path is None or expected_digest is None:
        fail(f"{label} requires a payload path and SHA-512 digest")

    if relative_path in used_paths:
        fail(f"Duplicate binary payload path: {relative_path}")

    used_paths.add(relative_path)

    payload = safe_payload_path(relative_path, required_prefix)
    actual_size = payload.stat().st_size

    if actual_size != entry["size"]:
        fail(
            f"Payload size mismatch for {label}: "
            f"expected {entry['size']}, got {actual_size}"
        )

    digest = hashlib.sha512()

    with payload.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)

    actual_digest = digest.hexdigest()

    if actual_digest != expected_digest:
        fail(f"SHA-512 payload mismatch for {label}")

    return True


def validate_descriptor():
    descriptor = strict_json(BAG / "data/gregoir-archive.json")

    validate_schema(
        descriptor,
        "archive-descriptor.schema.json",
    )

    collections = descriptor["collections"]

    if set(collections) != EXPECTED_COLLECTIONS:
        fail("Descriptor does not declare exactly seven domain collections")

    if len(collections) != len(EXPECTED_COLLECTIONS):
        fail("Descriptor contains duplicate collection declarations")

    return descriptor


def validate_domain_records(descriptor):
    dataset_id = descriptor["dataset"]["datasetId"]
    records_by_identity = {}

    for collection in sorted(EXPECTED_COLLECTIONS):
        path = BAG / "data" / "records" / f"{collection}.json"
        value = strict_json(path)

        validate_schema(value, "collection.schema.json")

        if value["collection"] != collection:
            fail(f"Collection path/content mismatch: {collection}")

        for envelope in value["records"]:
            if envelope["datasetId"] != dataset_id:
                fail(f"Record dataset identity mismatch: {collection}")

            record = envelope["record"]
            record_id = envelope["recordId"]

            if record_id != record.get("id"):
                fail(f"Record identity mismatch: {collection}/{record_id}")

            key = (dataset_id, collection, record_id)

            if key in records_by_identity:
                fail(f"Duplicate record identity: {key}")

            records_by_identity[key] = record

    manifests = [
        record
        for (record_dataset, collection, _), record
        in records_by_identity.items()
        if collection == "system"
        and record.get("kind") == "dataset-manifest"
    ]

    if len(manifests) != 1:
        fail("Archive must contain exactly one system dataset-manifest record")

    if manifests[0].get("datasetId") != dataset_id:
        fail("Dataset manifest identity does not match archive descriptor")

    return records_by_identity


def validate_assets():
    assets = strict_json(BAG / "data/assets/collections.json")

    validate_schema(assets, "assets.schema.json")

    asset_by_id = {}

    for asset in assets["assets"]:
        asset_id = asset["id"]

        if asset_id in asset_by_id:
            fail(f"Duplicate asset identity: {asset_id}")

        asset_by_id[asset_id] = asset

    collection_by_id = {}

    for collection in assets["collections"]:
        collection_id = collection["id"]

        if collection_id in collection_by_id:
            fail(f"Duplicate asset collection identity: {collection_id}")

        collection_by_id[collection_id] = collection

    memberships = {}

    for collection in assets["collections"]:
        for asset_id in collection["assetIds"]:
            if asset_id not in asset_by_id:
                fail(f"Asset collection references missing asset: {asset_id}")

            if asset_id in memberships:
                fail(f"Asset belongs to multiple collections: {asset_id}")

            if asset_by_id[asset_id]["collectionId"] != collection["id"]:
                fail(f"Asset collection identity mismatch: {asset_id}")

            memberships[asset_id] = collection["id"]

    if set(memberships) != set(asset_by_id):
        fail("Asset collection membership does not cover every asset")

    used_paths = set()
    verified_assets = 0

    for asset in assets["assets"]:
        if asset["collectionId"] not in collection_by_id:
            fail(f"Asset references missing collection: {asset['id']}")

        if verify_binary_payload(
            asset,
            f"asset {asset['id']}",
            "data/assets/objects/",
            used_paths,
        ):
            verified_assets += 1

    verified_sources = 0

    for source in assets["sourceObjects"]:
        if verify_binary_payload(
            source,
            f"source object {source['id']}",
            "data/original/",
            used_paths,
        ):
            verified_sources += 1

    return verified_assets, verified_sources


def validate_record_integrity(descriptor, records_by_identity):
    integrity_path = BAG / "data/integrity/records-sha512.json"
    integrity = strict_json(integrity_path)

    validate_schema(integrity, "integrity.schema.json")

    seen = set()

    for entry in integrity["records"]:
        key = (
            entry["datasetId"],
            entry["collection"],
            entry["recordId"],
        )

        if key in seen:
            fail(f"Duplicate record integrity entry: {key}")

        if key not in records_by_identity:
            fail(f"Orphan record integrity entry: {key}")

        if entry["datasetId"] != descriptor["dataset"]["datasetId"]:
            fail(f"Integrity dataset identity mismatch: {key}")

        seen.add(key)

        digest_input = {
            "datasetId": entry["datasetId"],
            "collection": entry["collection"],
            "recordId": entry["recordId"],
            "record": records_by_identity[key],
        }

        actual = hashlib.sha512(
            rfc8785.dumps(digest_input)
        ).hexdigest()

        if actual != entry["sha512"]:
            fail(f"RFC 8785 record SHA-512 mismatch: {key}")

    expected = set(records_by_identity)

    if seen != expected:
        missing = expected - seen
        fail(f"Record integrity index is incomplete: {sorted(missing)}")


def validate_chatgpt_fixtures():
    conversations = strict_json(
        SOURCE_FIXTURE / "conversations.json"
    )

    if not isinstance(conversations, list) or len(conversations) != 1:
        fail("Synthetic ChatGPT conversation fixture is missing")

    mapping = conversations[0].get("mapping")

    if not isinstance(mapping, dict):
        fail("Synthetic conversation mapping is missing")

    if not any(
        isinstance(node, dict) and node.get("message") is None
        for node in mapping.values()
    ):
        fail("Graph-only conversation node fixture is missing")

    multimodal_parts = []

    for node in mapping.values():
        message = node.get("message") if isinstance(node, dict) else None

        if not isinstance(message, dict):
            continue

        content = message.get("content")

        if not isinstance(content, dict):
            continue

        parts = content.get("parts", [])

        if isinstance(parts, list):
            multimodal_parts.extend(
                part for part in parts if isinstance(part, dict)
            )

    if not any(
        part.get("content_type") == "image_asset_pointer"
        for part in multimodal_parts
    ):
        fail("Multimodal image asset pointer fixture is missing")

    library = strict_json(
        SOURCE_FIXTURE / "library_files.json"
    )

    if not isinstance(library, list):
        fail("Synthetic library metadata fixture is invalid")

    states = {
        entry.get("status")
        for entry in library
        if isinstance(entry, dict)
    }

    required_states = {"ready", "created", "failed"}

    if not required_states.issubset(states):
        fail(
            "Synthetic library availability states are incomplete: "
            f"{sorted(required_states - states)}"
        )


def main():
    if not BAG.is_dir():
        fail(f"Bag directory is missing: {BAG}")

    bag = bagit.Bag(str(BAG))
    bag.validate()

    descriptor = validate_descriptor()
    records = validate_domain_records(descriptor)

    verified_assets, verified_sources = validate_assets()

    validate_record_integrity(descriptor, records)
    validate_chatgpt_fixtures()

    print("BagIt payload and tag manifests passed.")
    print("Archive descriptor and all seven collection schemas passed.")
    print("Single-dataset identity and dataset-manifest checks passed.")
    print(
        f"Binary SHA-512 checks passed: "
        f"{verified_assets} assets, {verified_sources} source objects."
    )
    print(
        f"RFC 8785 record SHA-512 checks passed: "
        f"{len(records)} domain records."
    )
    print(
        "Synthetic ChatGPT graph-only, multimodal and "
        "library-availability fixtures passed."
    )
    print("GREGOIR portable archive v1 validation PASSED.")


if __name__ == "__main__":
    main()