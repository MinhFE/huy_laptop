"""Validate the M1 data package, not the application's behaviour. Stdlib only."""

import hashlib
import json
import re
from collections import Counter
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_json(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def positive_number(value):
    return type(value) in (int, float) and value > 0


def assign_field(product, dotted_path, value):
    keys = dotted_path.split(".")
    target = product
    for key in keys[:-1]:
        require(key in target, f"Unknown fixture field: {dotted_path}")
        target = target[key]
    require(keys[-1] in target, f"Unknown fixture field: {dotted_path}")
    target[keys[-1]] = value


def main():
    data = read_json("laptops.json")
    fixtures = read_json("fixtures.json")
    products = data["products"]
    require(len(products) == data["product_count"] == 30, "Expected exactly 30 products")
    require(fixtures["dataset_version"] == data["dataset_version"], "Fixture version mismatch")
    source_ids = [s["id"] for s in data["sources"]]
    require(len(source_ids) == len(set(source_ids)), "Duplicate source IDs")
    for source in data["sources"]:
        url = urlparse(source["url"])
        require(url.scheme == "https" and bool(url.netloc), "Invalid source URL")
        require(source["accessed_at"] == data["as_of"], "Unexpected access date")
    skus = [p["sku"] for p in products]
    require(len(skus) == len(set(skus)), "Duplicate SKU")
    identities = set()
    for product in products:
        sku = product["sku"]
        hardware, commercial, benchmark = (product[k] for k in ("hardware", "commercial", "benchmarks"))
        require(re.fullmatch(r"[A-Z0-9]+", sku), f"Non-ASCII SKU: {sku}")
        identity = (product["brand"], product["model"], hardware["cpu"], hardware["gpu"], hardware["ram_gb"], hardware["ssd_gb"])
        require(identity not in identities, f"Duplicate configuration: {sku}")
        identities.add(identity)
        for value in (hardware["ram_gb"], hardware["ssd_gb"], hardware["weight_kg"], commercial["price_vnd"], benchmark["cpu"]["score"], benchmark["gpu"]["score"]):
            require(positive_number(value), f"Missing or invalid numeric criterion: {sku}")
        require(type(commercial["price_vnd"]) is int, f"Price must be integer VND: {sku}")
        require(type(commercial["stock_quantity"]) is int and commercial["stock_quantity"] >= 0, f"Invalid stock: {sku}")
        require(commercial["currency"] == "VND" and commercial["origin"] == "simulated_demo", f"Missing demo label: {sku}")
        require(re.fullmatch(r"6\.[123](?:\.\d+)?", benchmark["cpu"]["version"]), f"Unsupported CPU version: {sku}")
        require(benchmark["cpu"]["metric"] == "multi_core", f"Wrong CPU metric: {sku}")
        require(benchmark["gpu"]["name"] == "3DMark Time Spy" and benchmark["gpu"]["metric"] == "graphics", f"Wrong GPU metric: {sku}")
        require(bool(benchmark["test_profile"]), f"Missing test profile: {sku}")
        for source_id in (benchmark["cpu"]["source_id"], benchmark["gpu"]["source_id"], product["provenance"]["review_source_id"], product["provenance"]["weight_source_id"]):
            require(source_id in source_ids, f"Unknown source: {sku}/{source_id}")
        require(product["quality"]["m1_data_acceptance"] == "pending", f"Unverified acceptance claim: {sku}")
        require(bool(product["quality"]["issues"]), f"Missing limitations: {sku}")
        for media in product["media"]:
            image_path = (ROOT / media["path"]).resolve()
            require(image_path.is_relative_to(ROOT.resolve()) and image_path.is_file(), f"Missing/invalid image: {sku}")
            require(image_path.stat().st_size <= 5 * 1024 * 1024, f"Image too large: {sku}")
            require(media["kind"] == "generic_placeholder", f"Unverified product photo: {sku}")
    by_sku = {p["sku"]: p for p in products}
    fixture_ids = [case["id"] for case in fixtures["cases"]]
    require(len(fixture_ids) == len(set(fixture_ids)) == 10, "Expected 10 unique fixtures")
    for case in fixtures["cases"]:
        require(case["sku"] in by_sku, "Unknown fixture SKU")
        candidate = deepcopy(by_sku[case["sku"]])
        for field, value in case["overrides"].items():
            assign_field(candidate, field, value)
        if "budget_filter_pass" in case["expected"]:
            actual = candidate["commercial"]["price_vnd"] <= case["constraints"]["budget_vnd"]
            require(actual == case["expected"]["budget_filter_pass"], f"Budget fixture mismatch: {case['id']}")
        if "q_price" in case["expected"]:
            actual = max(0, 1 - candidate["commercial"]["price_vnd"] / case["constraints"]["budget_vnd"])
            require(actual == case["expected"]["q_price"], f"Price fixture mismatch: {case['id']}")
        if "lt_pass" in case["expected"]:
            weight, boundary = candidate["hardware"]["weight_kg"], case["constraints"]["weight_kg"]
            require((weight < boundary) == case["expected"]["lt_pass"], "Strict weight fixture mismatch")
            require((weight <= boundary) == case["expected"]["lte_pass"], "Inclusive weight fixture mismatch")
        for field, value in case.get("before_confirmation_overrides", {}).items():
            assign_field(candidate, field, value)
        require(bool(case["expected"]), "Fixture has no expected behaviour")
    require(by_sku["M1L001"]["hardware"]["weight_kg"] == 1.28, "Weight-boundary fixture drifted")
    require(by_sku["M1L001"]["commercial"]["price_vnd"] == 19900000, "Checkout fixture drifted")
    coverage = {}
    for budget in (15000000, 20000000, 25000000):
        coverage[str(budget)] = [p["sku"] for p in products if p["commercial"]["price_vnd"] <= budget and p["commercial"]["stock_quantity"] > 0 and p["commercial"]["is_active"]]
    require(len(coverage["20000000"]) >= 5, "Main 20-million demo needs at least five budget candidates")
    files = ["laptops.json", "fixtures.json", "assets/laptop-placeholder.png"]
    result = {
        "dataset_version": data["dataset_version"],
        "checked_at_utc": datetime.now(timezone.utc).isoformat(),
        "status": "structural_checks_passed",
        "products": len(products), "unique_configurations": len(identities),
        "sources": len(source_ids), "fixtures": len(fixture_ids),
        "brands": dict(Counter(p["brand"] for p in products)),
        "cpu_versions": dict(Counter(p["benchmarks"]["cpu"]["version"] for p in products)),
        "budget_filter_candidates_only": coverage,
        "sha256": {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in files},
        "scope": "Local structure, references, numeric values, labels, fixture integrity and budget coverage. Source URLs syntactically checked; not re-fetched by this script.",
        "application_tests_run": False,
        "m1_data_acceptance": "pending",
        "unresolved": ["Time Spy version/build and actual render settings", "Per-product source conflicts or minimum weights", "Actual product images", "Three need-group reference parameters and ranking tests"],
    }
    (ROOT / "validation.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: result[k] for k in ("status", "products", "unique_configurations", "sources", "fixtures", "brands", "cpu_versions")}, ensure_ascii=False))
    print("Budget-only candidates:", {k: len(v) for k, v in coverage.items()})
    print("Application tests: not run. M1 data acceptance: pending.")


if __name__ == "__main__":
    main()
