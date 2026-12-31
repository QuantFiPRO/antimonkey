"""Extract the antimony subset of EGDI's published MIN4EU GeoPackage.

Usage: python scripts/research/atlas/extract-atlas-min4eu.py input.gpkg output.json
Only the Python standard library is needed. The snapshot remains archival;
zero-valued placeholders and grades without units are not mineral figures.
"""
import json
import sqlite3
import struct
import sys


def point(blob):
    if not blob or blob[:2] != b"GP":
        return None
    envelope = (blob[3] >> 1) & 7
    offset = 8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[envelope]
    order = "<" if blob[offset] == 1 else ">"
    kind = struct.unpack_from(order + "I", blob, offset + 1)[0]
    if kind not in (1, 1001, 2001, 3001):
        # Some providers supply an occurrence polygon. Its bounding-box centre
        # is only a locality estimate; retain that qualification downstream.
        if envelope:
            header_order = "<" if blob[3] & 1 else ">"
            west, east, south, north = struct.unpack_from(header_order + "dddd", blob, 8)
            return [(west + east) / 2, (south + north) / 2]
        return None
    return list(struct.unpack_from(order + "dd", blob, offset + 5))


def extract(input_path):
    db = sqlite3.connect(input_path)
    db.row_factory = sqlite3.Row
    rows = db.execute("""SELECT DISTINCT m.*, c.importance FROM mineraloccurrence m
        JOIN commodity c USING(mineraloccurrencedbk) WHERE c.commodity='antimony'
        ORDER BY m.mineraloccurrencedbk""").fetchall()
    result = []
    for row in rows:
        key = row["mineraloccurrencedbk"]
        aliases = [r[0] for r in db.execute("SELECT name FROM occurrencename WHERE mineraloccurrencedbk=? ORDER BY occurrencenamedbk", (key,))]
        measures = [dict(r) for r in db.execute("""SELECT om.calculationdate, om.classificationmethodused,
            om.minquantity, om.maxquantity, om.uomquantity, cm.minamount, cm.maxamount,
            cm.uomamount, cm.grade, cm.uomgrade, r.category, r.includesreserves
            FROM commoditymeasure cm JOIN commodity c USING(commoditydbk)
            JOIN oremeasure om USING(oremeasuredbk)
            JOIN resource r USING(oremeasuredbk)
            WHERE c.commodity='antimony' AND c.mineraloccurrencedbk=?""", (key,))]
        result.append(dict(id=str(key), name=row["name"], aliases=aliases,
            at=point(row["geometry"]), country=row["country"],
            inspireId=row["inspireid"], namespace=row["inspirens"],
            importance=row["importance"], occurrenceType=row["occurrencetype"],
            depositType=row["deposittype"], resources=measures))
    db.close()
    return result


if __name__ == "__main__":
    records = extract(sys.argv[1])
    with open(sys.argv[2], "w", encoding="utf-8") as stream:
        json.dump(records, stream, ensure_ascii=False)
    print(f"Extracted {len(records)} antimony records")
