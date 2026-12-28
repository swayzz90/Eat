#!/usr/bin/env python3
"""Baut data/bls.json aus der offiziellen Excel-Datei des Bundeslebensmittelschlüssels.

Quelle: Max Rubner-Institut (2025), BLS 4.0, CC BY 4.0, https://blsdb.de/download
Aufruf: python3 tools/bls.py BLS_4_0_Daten_2025_DE.xlsx   (braucht: pip install openpyxl)
"""
import json
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
# Feld in der App, Kürzel im BLS, Teiler auf die Einheit der App, Nachkommastellen
FIELDS = [
    ("kcal", "ENERCC", 1, 0), ("p", "PROT625", 1, 1), ("c", "CHO", 1, 1), ("f", "FAT", 1, 1),
    ("fib", "FIBT", 1, 1), ("sug", "SUGAR", 1, 1), ("sat", "FASAT", 1, 1), ("salt", "NACL", 1, 2),
    ("alc", "ALC", 1, 1),
    ("A", "VITA", 1, 0), ("D", "VITD", 1, 1), ("E", "VITE", 1, 1), ("Kv", "VITK", 1, 0),
    ("B1", "THIA", 1, 2), ("B2", "RIBF", 1, 2), ("B3", "NIAEQ", 1, 1), ("B6", "VITB6", 1000, 2),
    ("Fol", "FOL", 1, 0), ("B12", "VITB12", 1, 1), ("C", "VITC", 1, 1),
    ("Kal", "K", 1, 0), ("Ca", "CA", 1, 0), ("Mg", "MG", 1, 0), ("Ph", "P", 1, 0),
    ("Fe", "FE", 1, 1), ("Zn", "ZN", 1, 1), ("Jod", "ID", 1, 0),
]
TRACE = {"<LOD", "<LOQ", "<LOD or <LOQ", "TR", "Spuren"}  # nachgewiesen klein: zählt als 0

# Offensichtliche Ausreißer in der Quelle, in der App "keine Angabe".
# Magermilch: 415 µg Vitamin A, H-Magermilch dagegen 7 µg und Vollmilch 25 µg.
WRONG = {("M111100", "A")}


def number(value, divisor, digits, where):
    if value is None or value == "-":
        return None
    if value in TRACE:
        return 0
    if not isinstance(value, (int, float)):
        raise SystemExit(f"Unerwarteter Wert {value!r} bei {where}")
    out = round(value / divisor, digits)
    return int(out) if out == int(out) else out


def main(path):
    sheet = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    rows = sheet.iter_rows(values_only=True)
    header = [str(h or "") for h in next(rows)]
    columns = []
    for key, code, divisor, digits in FIELDS:
        hits = [i for i, h in enumerate(header) if h.startswith(code + " ") and "/100g]" in h]
        if len(hits) != 1:
            raise SystemExit(f"Spalte {code} nicht eindeutig: {hits}")
        columns.append((hits[0], divisor, digits, key))

    everyday = {}
    for line in (ROOT / "tools/alltag.txt").read_text("utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        code, name, portions, words, group = line.split("|")
        parts = [p.rsplit("=", 1) for p in portions.split(";") if p]
        if code in everyday:
            raise SystemExit(f"Code doppelt in alltag.txt: {code}")
        everyday[code] = [name, [[n, float(g) if "." in g else int(g)] for n, g in parts], words, group]

    foods, order = [], {code: i for i, code in enumerate(everyday)}
    seen = set()
    for row in rows:
        if not row[0]:
            continue
        code = row[0]
        seen.add(code)
        values = [None if (code, k) in WRONG else number(row[i], d, n, f"{code} {k}") for i, d, n, k in columns]
        food = [code, row[1].strip(), values]
        if code in everyday:
            name, portions, words, group = everyday[code]
            food.append([order[code], name, portions, words, group])
        foods.append(food)
    missing = set(everyday) - seen
    if missing:
        raise SystemExit(f"Codes nicht im BLS: {sorted(missing)}")

    out = {"quelle": "Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0, CC BY 4.0. "
                     "Auswahl der Nährstoffe, gerundet, Alltagsnamen und Portionen ergänzt.",
           "felder": [f[0] for f in FIELDS], "foods": foods}
    target = ROOT / "data/bls.json"
    target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(len(foods), "Lebensmittel,", len(everyday), "Alltagsnamen,", target.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main(sys.argv[1])
