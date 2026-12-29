#!/usr/bin/env python3
"""Baut data/produkte.txt: die meistgescannten Produkte aus Deutschland von Open Food Facts (ODbL).

Aufruf: python3 tools/produkte.py
Lädt den ausführlichen Export (rund 14 GB, er hat die deutschen Namen) und braucht gzip und grep. Dauert etwa eine halbe Stunde.
Danach LIST in sw.js hochzählen, sonst behalten die Handys die alte Liste.

Zeilenformat, mit Tab getrennt:
  Strichcode, Name, Marke, ml oder leer, kcal, Protein, Kohlenhydrate, Fett, Ballaststoffe, Zucker, gesättigt, Salz, Portion, Packung, Läden
"""
import datetime, json, pathlib, re, subprocess, sys, threading, time, unicodedata, urllib.request

SOURCE = "https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/openfoodfacts-products.jsonl.gz"
COUNT = 80_000
OUT = pathlib.Path(__file__).resolve().parent.parent / "data/produkte.txt"
# Läden und ihre Eigenmarken, damit „Lidl“ oder „Rewe“ in der Suche etwas findet
SHOPS = {
    "lidl": ["milbona", "pilos", "freeway", "combino", "sondey", "fin carré", "italiamo", "snack day", "crownfield", "chef select", "vemondo", "baresa",
             "bellarom", "solevita", "kania", "nixe", "dulano", "pikok", "vitafit", "j.d. gross", "mister choc", "alpenfest", "metzgerfrisch", "harvest basket"],
    "rewe": ["ja!", "rewe"],
    "hit": [],
    "aldi": ["milsani", "moser roth", "gut bio", "cucina nobile", "river", "choceur", "gartenkrone", "goldähren", "westcliff"],
    "edeka": ["gut&günstig", "gut & günstig", "edeka"],
    "kaufland": ["k-classic", "kaufland", "k-bio", "k-take it veggie"],
    "penny": ["penny"],
    "netto": [],
}


def number(value, top):
    try:
        x = float(value)
    except (TypeError, ValueError):
        return ""
    if not 0 <= x <= top:
        return ""
    return f"{x:.2f}".rstrip("0").rstrip(".") if x < 10 else f"{x:.1f}".rstrip("0").rstrip(".")


def clean(text, limit):
    return re.sub(r"\s+", " ", str(text or "")).strip()[:limit].strip()


def latin(text):
    return all(unicodedata.name(c, "").startswith("LATIN") for c in text if c.isalpha())


def nutrients(p):
    """Werte je 100 g oder 100 ml, im neuen oder im alten Format des Exports."""
    new = (p.get("nutrition") or {}).get("aggregated_set") or {}
    if new.get("per") in ("100g", "100ml"):
        return {k: v.get("value") for k, v in (new.get("nutrients") or {}).items() if isinstance(v, dict)}
    return {k[:-5]: v for k, v in (p.get("nutriments") or {}).items() if k.endswith("_100g")}


def shops(stores, brand):
    stores, brand = stores.lower(), brand.lower()
    return " ".join(shop for shop, own in SHOPS.items()
                    if re.search(rf"\b{shop}\b", stores) or any(brand == b or brand.startswith(b + " ") for b in own))


def row(p):
    if "en:germany" not in (p.get("countries_tags") or []):
        return None
    code = str(p.get("code") or "")
    name = next((n for k in ("product_name_de", "product_name", "product_name_en") if (n := clean(p.get(k), 60)) and latin(n)), "")
    n = nutrients(p)
    kj = number(n.get("energy-kj", n.get("energy")), 3800)
    kcal = number(n.get("energy-kcal"), 900) or (number(float(kj) / 4.184, 900) if kj else "")
    macros = [number(n.get(k), 100) for k in ("proteins", "carbohydrates", "fat")]
    if not (name and kcal and all(macros) and re.fullmatch(r"\d{8,14}", code)):
        return None
    brands = p.get("brands") or ""
    brand = clean((brands if isinstance(brands, list) else brands.split(","))[0] if brands else "", 30).removeprefix("xx:")
    unit = "ml" if re.search(r"\d\s*(ml|cl|l)\b", str(p.get("quantity") or "").lower()) else ""
    stores = p.get("stores") or ""
    shop = shops(",".join(stores) if isinstance(stores, list) else stores, brand)
    # Die Scans zählen weltweit. Damit französische Produkte die deutschen nicht verdrängen, zählen
    # hiesige dreifach: nur für Deutschland gemeldet, deutscher Strichcode, kurze Eigenmarken-Nummer oder Laden bekannt.
    local = p["countries_tags"] == ["en:germany"] or bool(shop) or bool(re.fullmatch(r"4[0-4]\d{11}|[24]\d{7}", code))
    rank = max(1, int(p.get("unique_scans_n") or 0)) * (3 if local else 1)
    return rank, code, [
        code, name, brand, unit, str(round(float(kcal))), *macros,
        *[number(n.get(k), 100) for k in ("fiber", "sugars", "saturated-fat", "salt")],
        number(p.get("serving_quantity"), 1000), number(p.get("product_quantity"), 2000), shop,
    ]


def download(out, state):
    """Schreibt den Export nach out. Bricht die Verbindung ab, geht es an derselben Stelle weiter."""
    done, total, tag, failures = 0, None, None, 0
    try:
        while total is None or done < total:
            headers = {"Range": f"bytes={done}-", **({"If-Match": tag} if tag else {})}
            try:
                with urllib.request.urlopen(urllib.request.Request(SOURCE, headers=headers), timeout=60) as r:
                    if total is None:
                        total, tag = int(r.headers["Content-Range"].split("/")[1]), r.headers["ETag"]
                    while chunk := r.read(1 << 20):
                        out.write(chunk)
                        done += len(chunk)
                        failures = 0
            except (OSError, ValueError) as e:
                failures += 1
                if failures > 20:
                    raise
                print(f"Unterbrochen bei {done} Bytes ({e}), weiter …", file=sys.stderr)
                time.sleep(5)
        state["complete"] = True
    finally:
        out.close()


def main():
    unzip = subprocess.Popen(["gzip", "-dc"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    # Vorsortieren mit grep, das ist um ein Vielfaches schneller als jede Zeile als JSON zu lesen
    grep = subprocess.Popen(["grep", "-F", '"en:germany"'], stdin=unzip.stdout, stdout=subprocess.PIPE, env={"LC_ALL": "C", "PATH": "/usr/bin:/bin"})
    unzip.stdout.close()
    state = {}
    loader = threading.Thread(target=download, args=(unzip.stdin, state), daemon=True)
    loader.start()
    rows = []
    for line in grep.stdout:
        try:
            r = row(json.loads(line))
        except (ValueError, TypeError, AttributeError):
            continue
        if r:
            rows.append(r)
    loader.join()
    if not state.get("complete") or unzip.wait() != 0 or len(rows) < COUNT:
        raise SystemExit(f"Nur {len(rows)} Produkte gefunden, die Datei ist wohl unvollständig. Nichts geschrieben.")
    rows.sort(key=lambda r: (-r[0], r[1]))
    stamp = datetime.date.today().isoformat()
    OUT.write_text(f"#{stamp}\n" + "".join("\t".join(r[2]) + "\n" for r in rows[:COUNT]), "utf-8")
    print(f"{len(rows)} passende Produkte, {COUNT} nach {OUT} geschrieben, letzter mit Rang {rows[COUNT - 1][0]}")


main()
