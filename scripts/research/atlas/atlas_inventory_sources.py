import collections
import hashlib
import json
import math
import pathlib
import re
import sys
import unicodedata

MRDS = "https://mrdata.usgs.gov/mrds/show-mrds.php?dep_id="
EGDI = "https://maps.europe-geology.eu/?mapname=egdi_geoera_frame"
GSEU = "https://www.geologicalservice.eu/upload/content/2023/gseu_d2-5_european-onshore-crm-resource-evaluation-v1.pdf"
BRGM_SEMNON = "https://infoterre.brgm.fr/rapports/RP-66200-FR.pdf"
COUNTRIES = dict(zip(
    ["United States", "Canada", "Mexico", "Australia", "Bolivia", "Slovakia", "Oman", "Turkey", "Tajikistan", "South Africa", "Belgium", "Kyrgyzstan", "France", "Peru", "Argentina", "Somalia", "Malaysia", "Guatemala", "Laos", "New Zealand", "Italy", "Afghanistan", "Brazil", "Denmark", "Japan", "Thailand", "Honduras", "Chile", "St. Lucia", "Venezuela", "Colombia", "Ecuador", "Jamaica", "Taiwan", "Vietnam", "Burma", "Namibia", "Swaziland", "Zimbabwe", "Greece", "Kazakhstan", "Armenia", "Nicaragua", "Cambodia", "Mozambique", "Cyprus", "Iran", "Algeria", "Czech Republic", "Morocco", "Bosnia and Herzegovina", "Iraq", "United Kingdom", "India", "Indonesia", "Sudan", "Egypt", "Botswana", "Spain", "Portugal", "Austria", "Sweden", "Finland", "Switzerland", "Norway", "Slovenia", "Serbia", "North Macedonia", "Ireland", "Luxembourg", "Greenland", "Georgia", "China", "Russia"],
    "US CA MX AU BO SK OM TR TJ ZA BE KG FR PE AR SO MY GT LA NZ IT AF BR DK JP TH HN CL LC VE CO EC JM TW VN MM NA SZ ZW GR KZ AM NI KH MZ CY IR DZ CZ MA BA IQ GB IN ID SD EG BW ES PT AT SE FI CH NO SI RS MK IE LU GL GE CN RU".split()))
COUNTRIES.update({"Czechia": "CZ", "Bosnia & Herzegovina": "BA", "Saint Lucia": "LC"})
ISO3 = dict(zip("FRA ESP AUT PRT SWE GRC ITA CZE CHE NOR SVK SVN FIN BEL SRB BIH IRL LUX".split(), "FR ES AT PT SE GR IT CZ CH NO SK SI FI BE RS BA IE LU".split()))

# Table 5 resource column, reconciled to Table 6's category 4 (historical /
# non-compliant), except Rockliden category 2. Extracted metal is NEVER used.
EU_REMAINING = {
    "San Antonio": ("ES", 70000), "Ribeiro da Serra, Lugar da Fontinha e Tapada": ("PT", 14400),
    "Ingurtosu": ("IT", 320), "District de Brioude-Massiac": ("FR", 500),
    "Le Semnon": ("FR", 19500), "Tafone": ("IT", 17500), "Rochetréjoux": ("FR", 100),
    "La Coëfferie": ("FR", 14355), "Les Touches": ("FR", 11494), "Rakkejaur": ("SE", 10200),
    "Rockliden": ("SE", 6700), "Méria": ("FR", 400), "Luri": ("FR", 2000),
    "Les Brouzils": ("FR", 9250), "Valcros": ("FR", 4300), "Ty Gardien": ("FR", 2785),
    "Su Suergiu": ("IT", 216), "Cortes Pereiras": ("PT", 2450), "Kalliosalo": ("FI", 2550),
}


def read(cache, filename):
    return json.loads((cache / filename).read_text(encoding="utf-8"))


def sequence(value):
    return value if isinstance(value, list) else [value] if isinstance(value, dict) else []


def norm(name):
    text = "".join(c for c in unicodedata.normalize("NFKD", name or "") if not unicodedata.combining(c))
    text = re.sub(r"\b(mine|mines|prospect|project|deposit|antimony|gold)\b", "", text, flags=re.I)
    return re.sub(r"[^a-z0-9]", "", text.lower())


def distance(a, b):
    lat = math.radians((a[1] + b[1]) / 2)
    return 111.32 * math.hypot(a[1] - b[1], (a[0] - b[0]) * math.cos(lat))


def region(country, at):
    for key, cc, box in [("alaska", "US", (-180, 51, -130, 72)), ("western-us", "US", (-125, 33, -102, 51)), ("canada", "CA", (-140, 42, -50, 62)), ("australia", "AU", (110, -45, 155, -10))]:
        if country == cc and box[0] <= at[0] <= box[2] and box[1] <= at[1] <= box[3]:
            return key
    return None


def grade_from_mrds(properties, source):
    resource_grades = []
    for resource in sequence(properties.get("resource")):
        for detail in sequence(resource.get("resource_detail")):
            if detail.get("code") != "SB" or detail.get("grd_units") != "wt-pct":
                continue
            try:
                value = float(detail["grd"])
            except (ValueError, KeyError, TypeError):
                continue
            if 0 < value <= 100:
                resource_grades.append((value, resource.get("yr")))
    unique = sorted(set(value for value, _ in resource_grades))
    if len(unique) == 1:
        return dict(text=f"{unique[0]:g}% Sb · historic estimate", basis="historic-resource", source=source,
            note="Grade transcribed from the archive's antimony resource-detail field with explicit wt-pct units. Historical/non-compliant; migrated ore tonnage requires independent verification and is not converted to contained metal.")
    if len(unique) > 1:
        return dict(text="Conflicting historic grades", basis="not-reported", source=source,
            note="The record contains different historical antimony estimates. No grade was selected or averaged.")
    for analytical in sequence(properties.get("analytical_data")):
        text = analytical.get("anl_data", "")
        if re.search(r"concentrat|recover|oxide|sb2s3|pure metal", text, re.I):
            continue
        found = re.findall(r"(?<![\d.])([0-9]+(?:\.[0-9]+)?)\s*(?:-|TO)\s*([0-9]+(?:\.[0-9]+)?)\s*(?:%|PERCENT)\s*(?:SB\b|ANTIMONY\b)|(?<![\d.])([0-9]+(?:\.[0-9]+)?)\s*(?:%|PERCENT)\s*(?:SB\b|ANTIMONY\b)", text, re.I)
        if not found:
            continue
        values = [float(n) for match in found for n in match if n]
        if not all(0 < value <= 100 for value in values):
            continue
        return dict(text=f"{min(values):g}" + (f"–{max(values):g}" if min(values) != max(values) else "") + "% Sb · historic assay",
            basis="historic-grade", source=source, note=text + " Historical analytical results; not a representative deposit grade or a current resource estimate.")
    return None
