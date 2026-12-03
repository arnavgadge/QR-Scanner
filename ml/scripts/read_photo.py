"""Reads one photo (or every photo in a folder) with the trained model and prints both lines.

  .venv/Scripts/python.exe scripts/read_photo.py "path/to/photo.jpeg"
  .venv/Scripts/python.exe scripts/read_photo.py "path/to/folder"

Uses the same cropping and checkpoint (run2, epoch 09) as the scoring scripts. Cropping is slow
(about a minute per photo on this PC). Nothing is written except the crops in out/read_photo/.
"""
from __future__ import annotations

import argparse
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

RUN = ML / "checkpoints" / "run2"
CKPT = RUN / "epochs" / "epoch_09.pdparams"
OUT = ML / "out" / "read_photo"
EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("path")
    args = ap.parse_args()
    target = Path(args.path)
    photos = sorted(p for p in target.iterdir() if p.suffix.lower() in EXTENSIONS) if target.is_dir() else [target]
    if not photos:
        sys.exit("no photos found")

    from paddleocr import TextDetection, TextLineOrientationClassification

    dets = (
        TextDetection(model_name="PP-OCRv5_server_det", enable_mkldnn=False),
        TextDetection(model_name="PP-OCRv5_server_det", limit_side_len=DET_LIMIT, limit_type="max", enable_mkldnn=False),
    )
    ori = TextLineOrientationClassification(model_name="PP-LCNet_x1_0_textline_ori", enable_mkldnn=False)
    model = FineTuned(ML / "third_party" / "PaddleOCR", CKPT, ML / "data" / "synth" / "dict.txt", RUN / "config_used.yml")

    OUT.mkdir(parents=True, exist_ok=True)
    print()
    for photo in photos:
        try:
            crops, _ = crop_photo(dets, ori, load(photo))
        except Exception as e:
            print(f"{photo.name}: could not be read ({e})")
            continue
        if not crops:
            print(f"{photo.name}: no text found")
            continue
        reads = []
        for k, crop in enumerate(crops[:2], 1):
            cv2.imwrite(str(OUT / f"{photo.stem}_line{k}.png"), crop)
            ok, png = cv2.imencode(".png", crop)
            raw = normalise(model.predict_bytes([png.tobytes()])[0][0])
            reads.append((raw, (correct_serial if k == 1 else correct_line2)(raw)))
        print(f"{photo.name}")
        for k, (raw, fixed) in enumerate(reads, 1):
            note = "" if raw == fixed else f"   (raw: {raw})"
            print(f"   line {k}: {fixed}{note}")
        print(flush=True)


if __name__ == "__main__":
    main()
