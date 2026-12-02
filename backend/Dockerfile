FROM python:3.11-slim

WORKDIR /app

# Chromium goes to a shared folder (not root's home) so the unprivileged
# user below can run it.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Playwright needs its browser binary AND a set of OS-level libraries
# (fonts, graphics libs, etc.) to run headless Chromium — --with-deps
# installs both in one step, matching whatever's actually needed for the
# installed Playwright version.
RUN playwright install --with-deps chromium

# Face detection model (YuNet, ~230KB) — used to keep the AI layout from
# cropping people's heads/faces out of a photo, by centering the crop on
# detected faces instead of the raw photo center. Runs entirely locally in
# this container (no photo ever leaves the server for this) — see
# compute_face_focal_point() in app/services/curation.py. Sourced from KDE's digiKam
# mirror rather than the upstream opencv_zoo repo directly, since that
# repo's own Git LFS bandwidth is currently exhausted; sha256sum below
# pins it to the exact same file (verified against the official release).
# Uses Python's own urllib (already present in this base image) instead of
# curl, which python:3.11-slim doesn't include.
RUN python3 -c "\
import urllib.request, hashlib; \
data = urllib.request.urlopen('https://files.kde.org/digikam/facesengine/yunet/face_detection_yunet_2023mar.onnx').read(); \
h = hashlib.sha256(data).hexdigest(); \
assert h == '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4', f'checksum mismatch: {h}'; \
open('/app/face_detection_yunet.onnx', 'wb').write(data)"

# Silhouette model (IS-Net "dis general use", ~170MB, Apache 2.0): cuts the
# people out of a cover photo for the "Silhouette" button — run here, the
# photo never leaves the server (see app/services/silhouette.py). From the
# rembg project's release; sha256sum below pins the exact file.
RUN python3 -c "\
import urllib.request, hashlib; \
data = urllib.request.urlopen('https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx').read(); \
h = hashlib.sha256(data).hexdigest(); \
assert h == '60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a', f'checksum mismatch: {h}'; \
open('/app/isnet-general-use.onnx', 'wb').write(data)"

COPY . .

# Run as an unprivileged user, not root: if the app were ever compromised,
# the attacker couldn't change the container's system files. The code is
# read-only for it; it only writes to /tmp (PDF fonts, Chromium).
RUN useradd --create-home --uid 10001 app
USER app

EXPOSE 8000
# Shell form (not exec-array form) is required here so $PORT actually gets
# substituted — Cloud Run injects PORT=8080 and expects the container to
# listen on it; platforms that don't set it (e.g. Render) fall back to 8000.
CMD uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
