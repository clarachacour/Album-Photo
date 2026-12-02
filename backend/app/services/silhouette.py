"""Silhouettes for the cover: the people of a photo cut out of it (the
IS-Net "dis general use" model, Apache 2.0, run here with onnxruntime — the
photo never leaves our server) and drawn in one colour, on nothing.

The cut-out shape (the mask) is made once per photo and kept next to it;
each colour asked for is then just painted through it.
"""
import logging
import os
import threading
from io import BytesIO
from typing import Optional

import numpy as np
from PIL import Image, ImageFilter

logger = logging.getLogger(__name__)

# Downloaded into the image at build time (see the Dockerfile).
MODEL_PATH = os.environ.get("SILHOUETTE_MODEL", "/app/isnet-general-use.onnx")
MODEL_SIZE = 1024
# Bits of the photo cut out apart from the people (a splash, a bag on the
# sand…) smaller than this share of the biggest one are left out.
MIN_PART = 0.02

_session = None
_session_lock = threading.Lock()
# One cut-out at a time per server: the model needs a few hundred MB while
# it works, on top of whatever else runs (a PDF being made…).
_run_lock = threading.Lock()


def available() -> bool:
    return os.path.isfile(MODEL_PATH)


def _get_session():
    global _session
    with _session_lock:
        if _session is None:
            import onnxruntime as ort

            opts = ort.SessionOptions()
            # Measured: the default memory pools took the run to ~1.8 GB;
            # without them it stays under 1 GB, a little slower.
            opts.enable_cpu_mem_arena = False
            opts.enable_mem_pattern = False
            opts.intra_op_num_threads = 2
            _session = ort.InferenceSession(MODEL_PATH, sess_options=opts, providers=["CPUExecutionProvider"])
        return _session


def _model_mask(img: Image.Image) -> Image.Image:
    """The model's answer: how much each pixel belongs to the subject (0–255)."""
    session = _get_session()
    small = img.convert("RGB").resize((MODEL_SIZE, MODEL_SIZE), Image.LANCZOS)
    arr = np.asarray(small, dtype=np.float32)
    arr = arr / max(float(arr.max()), 1e-6) - 0.5
    tensor = np.expand_dims(arr.transpose(2, 0, 1), 0).astype(np.float32)
    with _run_lock:
        pred = session.run(None, {session.get_inputs()[0].name: tensor})[0][:, 0, :, :]
    lo, hi = float(pred.min()), float(pred.max())
    pred = (pred - lo) / max(hi - lo, 1e-6)
    mask = Image.fromarray((np.squeeze(pred) * 255).astype("uint8"), mode="L")
    return mask.resize(img.size, Image.LANCZOS)


def clean_mask(mask: Image.Image) -> Image.Image:
    """The shape kept: firm edges, small stray bits left out, a softly
    smoothed outline (no jagged pixels in print)."""
    import cv2

    binary = (np.asarray(mask) > 127).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    if count > 1:
        areas = stats[1:, cv2.CC_STAT_AREA]
        keep = np.zeros(count, dtype=bool)
        keep[1:] = areas >= areas.max() * MIN_PART
        binary = keep[labels].astype(np.uint8)
    shape = Image.fromarray(binary * 255, mode="L")
    radius = max(1.0, max(shape.size) / 1500)
    return shape.filter(ImageFilter.GaussianBlur(radius))


def make_mask(photo_bytes: bytes) -> bytes:
    """The photo's cut-out shape, as a greyscale PNG (white = the people)."""
    from PIL import ImageOps

    with Image.open(BytesIO(photo_bytes)) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        mask = clean_mask(_model_mask(img))
    buf = BytesIO()
    mask.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def hex_color(value: str) -> Optional[str]:
    """"#RRGGBB" in lower case, or None when it isn't a colour."""
    v = (value or "").strip().lstrip("#")
    if len(v) == 3:
        v = "".join(c * 2 for c in v)
    if len(v) != 6:
        return None
    try:
        int(v, 16)
    except ValueError:
        return None
    return "#" + v.lower()


def paint(mask_png: bytes, color: str) -> tuple:
    """The silhouette in `color`, on nothing, cut to its own size:
    (PNG bytes, width, height). None when the photo had no one in it."""
    with Image.open(BytesIO(mask_png)) as mask:
        mask = mask.convert("L")
        box = mask.point(lambda v: 255 if v > 8 else 0).getbbox()
        if not box:
            return None
        mask = mask.crop(box)
        rgb = tuple(int(color[i : i + 2], 16) for i in (1, 3, 5))
        out = Image.new("RGBA", mask.size, rgb + (0,))
        out.putalpha(mask)
    buf = BytesIO()
    out.save(buf, format="PNG", optimize=True)
    return buf.getvalue(), out.width, out.height
