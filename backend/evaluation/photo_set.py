"""Build the photo test set: 200 real photos, picked by a fixed random seed BEFORE the model sees any of them.

  * Waste, bins, look-alikes and ordinary scenes come from Open Images (its test and validation parts), where people
    have confirmed or rejected each label. All are CC BY 2.0.
  * Saplings come from Wikimedia Commons categories, because Open Images has almost none.

Those are other people's labels for the photo ("source_label"). The label that counts is given by a person who looks
at each photo with our question in mind; see photo_eval.py.

Usage (from backend/):  python -m evaluation.photo_set
Writes evaluation/photo_set.csv (kept in git, with author and licence) and data/photos/set/*.jpg (not in git).
"""
import csv
import html
import io
import random
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
import requests
from PIL import Image

HERE = Path(__file__).resolve().parent
LIST = HERE / "photo_set.csv"
CACHE = HERE.parent / "data" / "photos"
IMAGES = CACHE / "set"
API = "https://commons.wikimedia.org/w/api.php"
OPEN_IMAGES = "https://storage.googleapis.com/openimages/"
SEED = 2026
SAPLINGS = {"Saplings": 28, "Tree planting in India": 22}
FILES = {"test": ("v7/oidv7-test-annotations-human-imagelabels.csv", "2018_04/test/test-images-with-rotation.csv"),
         "validation": ("v7/oidv7-val-annotations-human-imagelabels.csv",
                        "2018_04/validation/validation-images-with-rotation.csv")}
LITTER, WASTE, BIN, CONTAINMENT = "/m/03ns2k", "/m/01fnck", "/m/0bjyj5", "/m/0h8n8sw"
HOUSEPLANT, TABLEWARE = "/m/03fp41", "/m/04brg2"
session = requests.Session()
session.headers["User-Agent"] = "PhotoEvalScript/1.0 (student research; python-requests)"


def get(url: str, **params) -> requests.Response:
    """GET; when a server says "too many requests", wait as long as it asks and try again."""
    for _ in range(12):
        r = session.get(url, params=params, timeout=60)
        if r.status_code != 429:
            break
        time.sleep(int(r.headers.get("Retry-After", 10)) + 2)
    r.raise_for_status()
    return r


def table(name: str) -> pd.DataFrame:
    """One Open Images table, downloaded once."""
    path = CACHE / Path(name).name
    if not path.exists():
        path.write_bytes(get(OPEN_IMAGES + name).content)
    return pd.read_csv(path)


def open_images(rng: random.Random) -> list[dict]:
    """150 photos whose labels people have checked."""
    labels = pd.concat(table(part[0]) for part in FILES.values())
    info = pd.concat(table(part[1]) for part in FILES.values()).set_index("ImageID")
    yes = labels[labels["Confidence"] == 1].groupby("LabelName")["ImageID"].apply(set)
    no = labels[labels["Confidence"] == 0].groupby("LabelName")["ImageID"].apply(set)
    rubbish = yes[LITTER] | yes[WASTE]
    any_bin = yes[BIN] | yes[CONTAINMENT]
    groups = [("waste", "waste", rubbish - any_bin, 50), ("bin", "bin", yes[BIN], 35),
              ("lookalike", "none", yes[HOUSEPLANT] - rubbish - any_bin, 15),
              ("lookalike", "none", yes[TABLEWARE] - rubbish - any_bin - yes[HOUSEPLANT], 15),
              ("ordinary", "none", (no[LITTER] | no[WASTE]) - rubbish - any_bin - yes[HOUSEPLANT], 35)]
    rows, used = [], set()
    for group, label, ids, count in groups:
        for image in rng.sample(sorted((ids & set(info.index)) - used), count):
            used.add(image)
            meta = info.loc[image]
            rows.append({"group": group, "source_label": label, "source": "Open Images",
                         "image": f"https://open-images-dataset.s3.amazonaws.com/{meta['Subset']}/{image}.jpg",
                         "page": meta["OriginalLandingURL"], "author": meta["Author"], "licence": "CC BY 2.0"})
    return rows


def plain(text: str) -> str:
    """Text of a small piece of HTML."""
    return " ".join(html.unescape(re.sub("<[^>]*>", " ", text)).split())[:80]


def small_copy(info: dict) -> str:
    """Address of a resized copy. Commons limits downloads of originals hard, so small originals get a 500 px copy."""
    address = (info.get("thumburl") or info["url"]).split("?")[0]
    if "/thumb/" not in address:
        address = address.replace("/commons/", "/commons/thumb/") + "/500px-" + address.rsplit("/", 1)[1]
    return address


def commons(rng: random.Random) -> list[dict]:
    """50 sapling photos from Wikimedia Commons."""
    titles: list[str] = []
    for category, count in SAPLINGS.items():
        found = get(API, action="query", format="json", list="categorymembers", cmtitle=f"Category:{category}",
                    cmlimit=500, cmtype="file").json()["query"]["categorymembers"]
        names = sorted({r["title"] for r in found if re.search(r"\.jpe?g$", r["title"], re.I)} - set(titles))
        titles += rng.sample(names, count)
    pages = get(API, action="query", format="json", titles="|".join(titles), prop="imageinfo",
                iiprop="url|extmetadata", iiurlwidth=960).json()["query"]["pages"].values()
    rows = []
    for page in sorted(pages, key=lambda p: titles.index(p["title"])):
        info = page["imageinfo"][0]
        meta = info["extmetadata"]
        rows.append({"group": "sapling", "source_label": "sapling", "source": "Wikimedia Commons",
                     "image": small_copy(info), "page": info["descriptionurl"],
                     "author": plain(meta.get("Artist", {}).get("value", "")),
                     "licence": meta.get("LicenseShortName", {}).get("value", "")})
    return rows


def download(row: dict) -> None:
    """Save one photo, at most 1,024 pixels wide or high."""
    path = IMAGES / f"{row['id']}.jpg"
    if not path.exists():
        image = Image.open(io.BytesIO(get(row["image"]).content)).convert("RGB")
        image.thumbnail((1024, 1024))
        image.save(path, quality=90)


def main() -> None:
    """Pick the photos, save the list, then download them."""
    CACHE.mkdir(parents=True, exist_ok=True)
    if not LIST.exists():
        rows = open_images(random.Random(SEED)) + commons(random.Random(SEED))
        random.Random(SEED).shuffle(rows)  # so that the order says nothing about the answer
        with LIST.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, ["id", *rows[0]])
            writer.writeheader()
            writer.writerows({"id": f"p{i:03d}", **row} for i, row in enumerate(rows, 1))
    IMAGES.mkdir(exist_ok=True)
    rows = list(csv.DictReader(LIST.open(encoding="utf-8")))
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(download, [r for r in rows if r["source"] == "Open Images"]))
    for row in rows:  # Commons asks for one download at a time
        download(row)
    print(len(list(IMAGES.glob("*.jpg"))), "photos on disk")


if __name__ == "__main__":
    main()
