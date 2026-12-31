"""Build the offline atlas snapshot and a disposition for every source record.

Usage: python scripts/research/atlas/build-atlas-inventory.py CACHE_DIRECTORY
Inputs are the public MRDS antimony layer, joined MRDS CSV, individual MRDS
JSON records, EGDI CRM GeoJSON and the MIN4EU subset. See the research audit.
No record-quality letter is an assay. No migrated MRDS ore tonnage is promoted
to contained metal without independent verification.
"""
import collections
import hashlib
import json
import math
import pathlib
import re
import sys
import unicodedata

ROOT = pathlib.Path(__file__).resolve().parents[3]

from atlas_inventory_sources import (
    read,
    sequence,
    norm,
    distance,
    region,
    grade_from_mrds,
    MRDS,
    EGDI,
    GSEU,
    BRGM_SEMNON,
    COUNTRIES,
    ISO3,
    EU_REMAINING,
)

def main(cache):
    layer = read(cache, "mrds-antimony-all.json")
    joined = {r["dep_id"]: r for r in read(cache, "mrds-all-joined.json")}
    crm = read(cache, "egdi-antimony.json")
    min4eu = read(cache, "min4eu-antimony.json")
    curated = read(cache, "curated-sites.json")
    sites, audit, curated_records = [], [], collections.defaultdict(list)
    coordinate_corrections = []
    by_name, by_egdi = collections.defaultdict(list), {}
    curated_names = collections.defaultdict(list)
    for site in curated:
        if site["kind"] not in ("mine", "project") or "Sb" not in site["commodities"]:
            continue
        for name in (site["name"], site.get("short")):
            if norm(name):
                curated_names[(site["country"], norm(name))].append(site)

    def add(record, aliases=(), direct=None, match_radius=1, prefer_new=False):
        rid = record["inventory"]["recordIds"][0]
        at = record["at"]
        if not at or not all(math.isfinite(n) for n in at) or abs(at[0]) > 180 or abs(at[1]) > 90 or at == [0, 0]:
            audit.append(dict(record=rid, disposition="unlocated", reason="Source has no valid locality coordinates"))
            return None
        names = [record["name"], *aliases]
        for name in names:
            for candidate in curated_names.get((record["country"], norm(name)), []):
                if distance(at, candidate["at"]) <= 5:
                    curated_records[candidate["id"]].append(rid)
                    audit.append(dict(record=rid, disposition="curated", site=candidate["id"]))
                    return None
        existing = direct
        if existing is None:
            for name in names:
                if re.search(r"unnamed|unknown|no name", name, re.I):
                    continue
                for candidate in by_name.get((record["country"], norm(name)), []):
                    if distance(at, candidate["at"]) <= match_radius:
                        existing = candidate
                        break
                if existing is not None:
                    break
        if existing is not None:
            existing["inventory"]["recordIds"].append(rid)
            if prefer_new:
                # GSEU's named-deposit review identifies these old/new locality
                # records as one deposit; prefer the newer CRM position.
                existing["at"] = record["at"]
                existing["name"] = record["name"]
                existing["detail"] = "Named deposit reconciled across MIN4EU and the newer EGDI/GSEU inventory. Older source locality coordinates can differ; the newer CRM position is shown approximately."
            if record.get("antimony") and not existing.get("antimony"):
                existing["antimony"] = record["antimony"]
            elif record.get("antimony") and existing.get("antimony"):
                old, new = existing["antimony"], record["antimony"]
                if old["grade"]["basis"] == "not-reported":
                    old["grade"] = new["grade"]
                if old["amount"]["basis"] == "not-reported" or prefer_new:
                    old["amount"] = new["amount"]
                if old["grade"]["basis"] != "not-reported" and new["grade"]["basis"] != "not-reported" and old["grade"]["text"] != new["grade"]["text"]:
                    old["grade"] = dict(text="Conflicting historic grades", basis="not-reported", source=old["grade"]["source"])
                if old["amount"].get("containedTonnes") and new["amount"].get("containedTonnes") and old["amount"]["containedTonnes"] != new["amount"]["containedTonnes"]:
                    old["amount"] = dict(text="Historic estimates differ", basis="not-reported", source=old["amount"]["source"])
            audit.append(dict(record=rid, disposition="merged", site=existing["id"]))
            return existing
        sites.append(record)
        for name in names:
            by_name[(record["country"], norm(name))].append(record)
        audit.append(dict(record=rid, disposition="mapped", site=record["id"]))
        return record

    resource_records = []
    for feature in layer:
        attributes = feature["attributes"]
        key = str(attributes["dep_id"])
        row = joined[key]
        cc = COUNTRIES[row["country"]]
        # A substring search also finds ASB (asbestos). Exact commodity tokens
        # are mandatory; rejected candidates remain visible in the audit.
        if "SB" not in attributes["code_list"].split():
            audit.append(dict(record="mrds:" + key, disposition="not-antimony", reason="No exact SB commodity code; substring false positive"))
            continue
        if cc in ("RU", "CN"):
            audit.append(dict(record="mrds:" + key, disposition="excluded", country=cc))
            continue
        full = read(cache / "mrds-records", key + ".json")["properties"]
        source = MRDS + key
        state = row["dev_stat"]
        grade = grade_from_mrds(full, source)
        estimates = [r for r in sequence(full.get("resource")) if any(d.get("code") == "SB" for d in sequence(r.get("resource_detail")))]
        if estimates:
            resource_records.append(dict(record="mrds:" + key, source=source, raw=estimates, disposition="Ore tonnage not converted; independent unit/depletion verification required"))
        record = dict(id="mrds-" + key, name=row["site_name"], operator="archival-inventory", kind="mine" if state in ("Producer", "Past Producer") else "occurrence" if state == "Occurrence" else "project",
            commodities=list(dict.fromkeys(code.title() for code in attributes["code_list"].split())),
            country=cc, at=[round(feature["geometry"]["x"], 6), round(feature["geometry"]["y"], 6)],
            locationPrecision="approximate", status=state + " · historic record; current status unverified",
            operatorLabel="Historic / unverified operator", sources=["usgs-mrds"],
            note="USGS archival mineral record. Antimony may be a primary commodity, byproduct or trace occurrence; this pin does not imply an economic antimony deposit or a current producing mine.",
            inventory=dict(recordIds=["mrds:" + key], source=source, importance=" / ".join(c.get("import", "Unspecified") for c in sequence(full.get("commodity")) if c.get("code") == "SB") or "Unspecified"))
        if row.get("state"):
            record["admin"] = row["state"]
        frame = region(cc, record["at"])
        if frame:
            record["region"] = frame
        if state == "Past Producer":
            record.update(activity="dormant", historic=True)
        if grade:
            record["antimony"] = dict(grade=grade, amount=dict(text="Historic tonnage needs verification" if estimates else "Resource not reported", basis="not-reported", source=source,
                note="No verified remaining contained-antimony resource. Historical production, migrated ore units and selected assays do not establish remaining metal."))
        names = [n.get("name", "") for n in sequence(full.get("name"))]
        add(record, names)

    def european(key, name, aliases, cc, at, significance, importance, resources=()):
        facts = None
        # Parenthesized locality/workings names are explicit source aliases of
        # these named GSEU deposits, not additional contained metal.
        named = next((label for label, (country, _) in EU_REMAINING.items() if country == cc and norm(label) in [norm(n.split("(")[0]) for n in [name, *aliases]]), None)
        if named:
            name = named
        verified = next((amount for label, (country, amount) in EU_REMAINING.items() if country == cc and norm(label) in [norm(n) for n in [name, *aliases]]), None)
        if verified:
            category = "resource" if norm(name) == norm("Rockliden") else "historic-resource"
            facts = dict(grade=dict(text="Grade not reported", basis="not-reported", source=GSEU),
                amount=dict(text=f"{verified:,} t Sb · " + ("reported resource" if category == "resource" else "historic / non-compliant"), basis=category, containedTonnes=verified,
                    source=GSEU, asOf="2024", note="GSEU Table 5 remaining resources, cross-checked against Table 6 classification. Excludes previously extracted metal; not total endowment."))
        else:
            # Use only explicitly documented contained-metal units and resource
            # rows. Missing grade units and dummy zeros stay unavailable.
            amounts = sorted(set(r["maxamount"] for r in resources if r.get("uomamount") == "t" and isinstance(r.get("maxamount"), (float, int)) and r["maxamount"] > 0))
            if len(amounts) == 1:
                facts = dict(grade=dict(text="Grade unit not reported", basis="not-reported", source=EGDI),
                    amount=dict(text=f"{amounts[0]:,.0f} t Sb · historic inventory", basis="historic-resource", source=EGDI, containedTonnes=amounts[0],
                        note="MIN4EU resource commodity-measure with explicit tonnes of antimony; archival/non-compliant and not independently re-estimated. Not ore tonnes, reserves or extracted production."))
        record = dict(id=key, name=name, operator="archival-inventory", operatorLabel="Historic / unverified operator",
            kind="occurrence" if significance == "occurrence" else "project", commodities=["Sb"], country=cc, at=at,
            status="Geological inventory · current activity unverified", locationPrecision="approximate", sources=["egdi-antimony"],
            note="European Geological Data Infrastructure antimony occurrence. Inventory membership and deposit-size classes do not establish mine status, a compliant mineral resource or economic viability.",
            inventory=dict(recordIds=[key.replace("min4eu-", "min4eu:").replace("egdi-", "egdi:")], source=EGDI, importance=importance or "Unspecified"))
        if facts:
            record["antimony"] = facts
        return record

    for row in min4eu:
        aliases = row["aliases"]
        name = aliases[0] if re.match(r"^[A-Z]{3}-\d+$", row["name"] or "") and aliases else row["name"] or row["inspireId"]
        record = european("min4eu-" + row["id"], name, aliases, ISO3[row["country"]], row["at"], row["occurrenceType"], row["importance"], row["resources"])
        by_egdi[row["id"]] = add(record, aliases)
    for feature in crm:
        row = feature["properties"]
        key = row["id_hidden"]
        record = european("egdi-" + key, row["name"], (), COUNTRIES[row["country"]], feature["geometry"]["coordinates"], row["significance"], row["importance"])
        direct = by_egdi.get(key)
        if key == "990001794":
            # This CRM row places La Coefferie in southern France. BRGM's
            # independent Semnon district report locates it in Ille-et-Vilaine,
            # agreeing with MIN4EU, not that newer point. Do not invent a second
            # 14,355-tonne deposit from the misplaced duplicate.
            if record["country"] != "FR" or norm(record["name"]) != norm("La Coëfferie"):
                raise ValueError("La Coefferie correction no longer matches the source identity")
            direct = by_egdi["334201"]
            coordinate_corrections.append(dict(record="egdi:" + key, original=record["at"], accepted=direct["at"], basis=BRGM_SEMNON))
            record["at"] = direct["at"]
        if direct is not None and direct["country"] != record["country"]:
            raise ValueError("EGDI/MIN4EU identity country mismatch")
        if direct is not None and distance(direct["at"], record["at"]) > 1:
            direct = None
        reviewed = bool(record.get("antimony", {}).get("amount", {}).get("source") == GSEU)
        merged = add(record, direct=direct, match_radius=10 if reviewed else 1, prefer_new=reviewed)
        if key == "990001794" and merged is not None:
            merged["sources"].append("brgm-semnon")
            merged["detail"] = "La Coëfferie's Brittany locality is confirmed by BRGM/RP-66200-FR, agreeing with MIN4EU. The newer CRM row incorrectly places the same named resource in southern France; that position is rejected and the source identities are retained."

    snapshot = dict(captured="2026-10-05", sites=sites, curatedRecords=dict(curated_records))
    (ROOT / "src/shared/data/atlas/inventory/atlasInventorySnapshot.json").write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    report = dict(captured="2026-10-05", sourceCounts=dict(mrds=len(layer), min4eu=len(min4eu), egdi=len(crm)),
        sourceHashes={name: hashlib.sha256((cache / name).read_bytes()).hexdigest() for name in ["mrds-antimony-all.json", "mrds-all-joined.json", "egdi-antimony.json", "min4eu-antimony.json"]},
        mappedNodes=len(sites), countries=dict(sorted(collections.Counter(s["country"] for s in sites).items())),
        dispositions=dict(collections.Counter(r["disposition"] for r in audit)), records=audit,
        unverifiedMrdsResourceRecords=resource_records, coordinateCorrections=coordinate_corrections)
    (ROOT / "docs/research/atlas-inventory-audit-2026-10-05.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k not in ("records", "unverifiedMrdsResourceRecords", "sourceHashes")}, indent=2))


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))
