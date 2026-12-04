"""Photos cut short on the way: not stored at upload; those stored before
still show (the part that arrived) instead of failing at each view."""
from io import BytesIO

from PIL import Image


def _jpeg():
    img = Image.new("RGB", (1600, 1200), (90, 140, 190))
    for x in range(0, 1600, 40):
        for y in range(0, 1200, 40):
            img.putpixel((x, y), (255, 255, 255))
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def test_a_photo_cut_short_is_not_complete():
    from app.services import photos

    data = _jpeg()
    assert photos.image_is_complete(data)
    assert not photos.image_is_complete(data[: len(data) // 2])
    assert not photos.image_is_complete(b"not a picture")


def test_a_damaged_stored_photo_still_gets_its_screen_copy(monkeypatch):
    from app.services import photos

    cut = _jpeg()[:20000]
    stored = {}
    monkeypatch.setattr(photos, "get_object", lambda path: (cut, "image/jpeg"))
    monkeypatch.setattr(photos, "put_object", lambda path, data, ct=None: stored.setdefault(path, data))
    path, data = photos.generate_medium_variant({"id": "p1", "storage_path": "x/p1.jpg"})
    assert path == "x/p1_medium.jpg" and path in stored
    with Image.open(BytesIO(data)) as img:
        assert max(img.size) == 1200
