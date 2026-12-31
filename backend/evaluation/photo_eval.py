"""How good is the photo check? Precision and recall of YOLOv8n and our rules on 200 real photos.

Every photo is judged as if someone had sent it for each of the three claims the AI may decide alone: a planted
sapling, a waste bin, dumped waste. The clean-up claim needs a before and an after photo, so it is not tested here.

True labels, best first:
  1. evaluation/photo_labels.csv (id,label), written by a person who looked at every photo with our question in mind
  2. the source label in photo_set.csv, which other people gave the photo for another purpose
Labels are: sapling, waste, bin, none, unsure. "unsure" photos are left out.

Usage (from backend/), after photo_set.py:  python -m evaluation.photo_eval
Writes models/photo_evaluation.json
"""
import csv
import json
import math
from collections import Counter
from pathlib import Path

from PIL import Image

from app.verify import MODEL_VERSION, ai_check, decide, detect

HERE = Path(__file__).resolve().parent
IMAGES = HERE.parent / "data" / "photos" / "set"
SCORES = HERE / "photo_scores.csv"
OUT = HERE.parent / "models" / "photo_evaluation.json"
CLAIMS = {"sapling": "sapling", "segregated_bin": "bin", "dumping_report": "waste"}  # claim -> label that makes it true
AUTO_APPROVE, REVIEW_FLOOR = 0.60, 0.30  # the live settings


def read(path: Path) -> list[dict]:
    """Rows of a CSV file."""
    with path.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def score_photos() -> list[dict]:
    """The AI confidence of every photo for every claim, and what it saw. Saved, so anyone can check the sums."""
    rows = []
    for photo in read(HERE / "photo_set.csv"):
        seen = detect(Image.open(IMAGES / f"{photo['id']}.jpg").convert("RGB"))
        rows.append({"id": photo["id"], **{claim: round(ai_check(claim, seen), 3) for claim in CLAIMS},
                     "objects": "; ".join(f"{d['name']} {d['conf']:.2f}" for d in seen[:8])})
    with SCORES.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    return rows


def interval(hits: int, total: int) -> list[float] | None:
    """95% Wilson interval of a share, because the groups are small."""
    if not total:
        return None
    z, p = 1.96, hits / total
    mid, half = p + z * z / (2 * total), z * math.sqrt(p * (1 - p) / total + z * z / (4 * total * total))
    return [round((mid - half) / (1 + z * z / total), 2), round((mid + half) / (1 + z * z / total), 2)]


def rates(true: list[bool], said: list[bool]) -> dict:
    """Confusion counts with precision and recall."""
    tp = sum(t and s for t, s in zip(true, said))
    fp, fn = sum(said) - tp, sum(true) - tp
    return {"tp": tp, "fp": fp, "fn": fn, "tn": len(true) - tp - fp - fn,
            "precision": round(tp / (tp + fp), 2) if tp + fp else None, "precision_95": interval(tp, tp + fp),
            "recall": round(tp / (tp + fn), 2) if tp + fn else None, "recall_95": interval(tp, tp + fn)}


def evaluate(scores: list[dict], labels: dict[str, str]) -> dict:
    """For each claim: what is approved alone, what at least reaches a person, and what fools it."""
    rows = [r for r in scores if labels.get(r["id"], "unsure") != "unsure"]
    out = {}
    for claim, label in CLAIMS.items():
        true = [labels[r["id"]] == label for r in rows]
        status = [decide(float(r[claim]), AUTO_APPROVE, REVIEW_FLOOR)[0] for r in rows]
        out[claim] = {"photos": len(rows), "true": sum(true),
                      "approved_alone": rates(true, [s == "approved" for s in status]),
                      "approved_or_sent_to_a_person": rates(true, [s != "rejected" for s in status]),
                      "status_of_true": dict(Counter(s for s, t in zip(status, true) if t)),
                      "status_of_false": dict(Counter(s for s, t in zip(status, true) if not t))}
    return out


def main() -> None:
    """Score the photos once, then compare with the best labels there are."""
    scores = read(SCORES) if SCORES.exists() else score_photos()
    photos = read(HERE / "photo_set.csv")
    source = {p["id"]: p["source_label"] for p in photos}
    result = {"model": MODEL_VERSION, "thresholds": {"approve": AUTO_APPROVE, "review": REVIEW_FLOOR},
              "photos": len(photos), "source_labels": evaluate(scores, source), "person_labels": None}
    by_hand = HERE / "photo_labels.csv"
    if by_hand.exists():
        person = {r["id"]: r["label"] for r in read(by_hand)}
        result["person_labels"] = evaluate(scores, person)
        same = sum(person[i] == source[i] for i in person)
        result["person_agrees_with_source"] = round(same / len(person), 2)
    OUT.write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")
    for name in ("source_labels", "person_labels"):
        for claim, r in (result[name] or {}).items():
            print(name, claim, f"true {r['true']} of {r['photos']}")
            for level in ("approved_alone", "approved_or_sent_to_a_person"):
                print("   ", level, {k: v for k, v in r[level].items()})


if __name__ == "__main__":
    main()
