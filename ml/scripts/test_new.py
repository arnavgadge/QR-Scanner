"""Reads the unlabelled photos in local/client-data/dataset-1 and dataset-2 with one checkpoint.

  .venv/Scripts/python.exe scripts/test_new.py --ckpt checkpoints/run2/epochs/epoch_09.pdparams --run checkpoints/run2

There are no answers for these photos, so nothing here is an accuracy. It prints what the model reads
and whether each reading fits the serial shape (13 characters DD LLL DDDDD L DD, second line 2 letters
+ 8 digits). Crops go to out/new24/, readings to local/client-data/predictions-new.csv, and an empty
answers file (labels-new-template.csv) is written for the operator to fill in.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from pathlib import Path

import cv2

ML = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ML))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from crop_lines import DET_LIMIT, crop_photo  # noqa: E402
from stage4_crop import load  # noqa: E402
from stage4_eval import correct_line2, correct_serial, normalise  # noqa: E402
from train.finetuned import FineTuned  # noqa: E402

CLIENT = ML.parent / "local" / "client-data"
OUT = ML / "out" / "new24"
SERIAL = re.compile(r"^\d{2}[A-Z]{3}\d{5}[A-Z]\d{2}$")
LINE2 = re.compile(r"^[A-Z]{2}\d{8}$")


def photos():
    out = []
    for d in ("dataset-1", "dataset-2"):
        for f in sorted((CLIENT / d).glob("*.jpeg")):
            out.append((f"{d}/{f.name}", f))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", required=True)
    ap.add_argument("--run", required=True)
    args = ap.parse_args()
    ck = Path(args.ckpt) if Path(args.ckpt).is_absolute() else ML / args.ckpt
    run = Path(args.run) if Path(args.run).is_absolute() else ML / args.run

    OUT.mkdir(parents=True, exist_ok=True)
    dets = ori = None
    rows = []
    for n, (name, path) in enumerate(photos(), 1):
        if not (OUT / f"{n:02d}_line1.png").exists():
            if dets is None:
                from paddleocr import TextDetection, TextLineOrientationClassification

                dets = (
                    TextDetection(model_name="PP-OCRv5_server_det", enable_mkldnn=False),
                    TextDetection(model_name="PP-OCRv5_server_det", limit_side_len=DET_LIMIT, limit_type="max", enable_mkldnn=False),
                )
                ori = TextLineOrientationClassification(model_name="PP-LCNet_x1_0_textline_ori", enable_mkldnn=False)
            try:
                crops, info = crop_photo(dets, ori, load(path))
            except Exception as e:  # an unreadable file (e.g. the black photo) must not stop the run
                print(n, name, "CROP FAILED", e, flush=True)
                crops, info = [], {"error": str(e)}
            print(n, name, json.dumps(info), flush=True)
            for k, c in enumerate(crops, 1):
                cv2.imwrite(str(OUT / f"{n:02d}_line{k}.png"), c)
        rows.append((n, name))

    model = FineTuned(ML / "third_party" / "PaddleOCR", ck, ML / "data" / "synth" / "dict.txt", run / "config_used.yml")
    report = [["photo", "file", "line", "raw", "pattern_fixed", "raw_fits_shape", "fixed_fits_shape"]]
    for n, name in rows:
        for k in (1, 2):
            p = OUT / f"{n:02d}_line{k}.png"
            if not p.exists():
                report.append([n, name, k, "", "", "no-crop", "no-crop"])
                continue
            raw = normalise(model.predict_bytes([p.read_bytes()])[0][0])
            fixed = (correct_serial if k == 1 else correct_line2)(raw)
            rx = SERIAL if k == 1 else LINE2
            report.append([n, name, k, raw, fixed, bool(rx.match(raw)), bool(rx.match(fixed))])
    with open(CLIENT / "predictions-new.csv", "w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows(report)
    with open(CLIENT / "labels-new-template.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["n", "file", "serial", "second_line"])
        for n, name in rows:
            w.writerow([n, name, "", ""])
    for r in report:
        print(*r, sep=" | ")


if __name__ == "__main__":
    main()
