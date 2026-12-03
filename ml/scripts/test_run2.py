"""Scores every epoch of checkpoints/run2 on the 18 USB/phone test photos in local/client-data
(test-img-1, test-img-2) against local/client-data/labels-test.csv.

  .venv/Scripts/python.exe scripts/test_run2.py --run checkpoints/run2

Crops each photo into its two lines with crop_lines.crop_photo (unchanged), reads every line with
every epoch, and prints per-epoch exact match and character error rate (CER), with and without
pattern correction. Crops and a per-line report go to out/test18/.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

import cv2
import numpy as np

ML = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ML))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from crop_lines import DET_LIMIT, crop_photo  # noqa: E402
from stage4_crop import load  # noqa: E402
from stage4_eval import correct_line2, correct_serial, levenshtein, normalise  # noqa: E402
from train.finetuned import FineTuned  # noqa: E402

CLIENT = ML.parent / "local" / "client-data"
OUT = ML / "out" / "test18"


def crop_all():
    from paddleocr import TextDetection, TextLineOrientationClassification

    rows = list(csv.DictReader(open(CLIENT / "labels-test.csv", newline="")))
    OUT.mkdir(parents=True, exist_ok=True)
    dets = ori = None
    items = []
    for n, r in enumerate(rows, 1):
        truths = (r["serial"], r["second_line"])
        if (OUT / f"{n:02d}_line1.png").exists():  # crops from an earlier run are reused (cropping is slow)
            have = [k for k in (1, 2) if (OUT / f"{n:02d}_line{k}.png").exists()]
        else:
            if dets is None:
                dets = (
                    TextDetection(model_name="PP-OCRv5_server_det", enable_mkldnn=False),
                    TextDetection(model_name="PP-OCRv5_server_det", limit_side_len=DET_LIMIT, limit_type="max", enable_mkldnn=False),
                )
                ori = TextLineOrientationClassification(model_name="PP-LCNet_x1_0_textline_ori", enable_mkldnn=False)
            crops, info = crop_photo(dets, ori, load(CLIENT / r["file"]))
            print(n, json.dumps(info), flush=True)
            for k, c in enumerate(crops, 1):
                cv2.imwrite(str(OUT / f"{n:02d}_line{k}.png"), c)
            have = list(range(1, len(crops) + 1))
        for k in (1, 2):
            items.append({"name": f"{n:02d}_line{k}.png" if k in have else None, "photo": n, "line": k, "truth": normalise(truths[k - 1])})
    return items


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True)
    args = ap.parse_args()
    run = Path(args.run) if Path(args.run).is_absolute() else ML / args.run

    items = crop_all()
    found = [i for i in items if i["name"]]
    print(f"\n{len(found)}/{len(items)} lines cropped")
    images = [(OUT / i["name"]).read_bytes() for i in found]
    fixes = [correct_serial if i["line"] == 1 else correct_line2 for i in found]

    ckpts = sorted((run / "epochs").glob("epoch_*.pdparams"))
    model = FineTuned(ML / "third_party" / "PaddleOCR", ckpts[0], ML / "data" / "synth" / "dict.txt", run / "config_used.yml")
    total_chars = sum(len(i["truth"]) for i in items)
    missed_chars = sum(len(i["truth"]) for i in items if not i["name"])
    results = {}
    print("\nepoch | exact (raw) | CER (raw) | exact (+pattern) | CER (+pattern)   [all 36 lines; uncropped lines count as wrong]")
    for ck in ckpts:
        model.load(ck)
        preds = [normalise(t) for t, _ in model.predict_bytes(images)]
        fixed = [f(p) for f, p in zip(fixes, preds)]
        row = []
        for ps in (preds, fixed):
            exact = sum(p == i["truth"] for p, i in zip(ps, found))
            errs = sum(levenshtein(p, i["truth"]) for p, i in zip(ps, found)) + missed_chars
            row += [exact, errs / total_chars]
        results[ck.stem] = {"preds": preds, "fixed": fixed, "row": row}
        print(f"{ck.stem[6:]:>5} | {row[0]:>2}/{len(items)} | {row[1]:.3f} | {row[2]:>2}/{len(items)} | {row[3]:.3f}", flush=True)

    best = min(results, key=lambda k: results[k]["row"][1])
    print(f"\nlowest raw CER: {best}")
    lines = [["photo", "line", "truth", "pred_" + best, "ok"]]
    for i, p in zip(found, results[best]["preds"]):
        lines.append([i["photo"], i["line"], i["truth"], p, p == i["truth"]])
    with open(OUT / f"report_{best}.csv", "w", newline="") as f:
        csv.writer(f).writerows(lines)
    (OUT / "all_epochs.json").write_text(json.dumps({"items": items, "results": results}, indent=1))


if __name__ == "__main__":
    main()
