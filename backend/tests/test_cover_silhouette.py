"""A cover photo made into a silhouette: the people cut out (by the model,
replaced here by a stand-in) and painted in one colour, on nothing."""
from io import BytesIO

import pytest
from PIL import Image, ImageDraw

from tests.test_api import _signup


@pytest.fixture()
def store(monkeypatch):
    from app.routers import covers
    from app.services import photos

    files = {}

    def get_object(path):
        if path not in files:
            raise FileNotFoundError(path)
        return files[path]

    def put_object(path, data, content_type=None):
        files[path] = (data, content_type)
        return {"path": path, "size": len(data)}

    monkeypatch.setattr(covers, "get_object", get_object)
    monkeypatch.setattr(covers, "put_object", put_object)
    monkeypatch.setattr(photos, "put_object", put_object)
    return files


@pytest.fixture()
def model(monkeypatch):
    """Stand-in for the model: "a person" is the dark rectangle of the photo,
    plus a tiny dark speck the clean-up must leave out."""
    from app.services import silhouette

    calls = []

    def fake(img):
        calls.append(img.size)
        gray = img.convert("L")
        return gray.point(lambda v: 255 if v < 60 else 0)

    monkeypatch.setattr(silhouette, "_model_mask", fake)
    monkeypatch.setattr(silhouette, "available", lambda: True)
    return calls


def _photo():
    img = Image.new("RGB", (800, 600), (200, 220, 240))
    d = ImageDraw.Draw(img)
    d.rectangle([300, 100, 459, 549], fill=(20, 20, 20))  # the person: 160 × 450
    d.rectangle([50, 50, 52, 52], fill=(20, 20, 20))  # a speck
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=95)
    return buf.getvalue()


def _cover_photo(client, db):
    _, headers = _signup(client, db=db)
    album_id = client.post("/api/albums", json={"title": "Us"}, headers=headers).json()["id"]
    asset = client.post(f"/api/albums/{album_id}/cover-assets", files={"file": ("us.jpg", _photo(), "image/jpeg")}, headers=headers).json()
    return album_id, headers, asset["storage_path"]


def test_a_photo_becomes_a_silhouette_in_the_colour_asked(client, db, store, model):
    album_id, headers, path = _cover_photo(client, db)
    res = client.post(f"/api/albums/{album_id}/cover-silhouette", json={"storage_path": path, "color": "#D47A60"}, headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["color"] == "#d47a60"
    assert body["storage_path"].endswith("_sil_d47a60.png") and body["storage_path"] in store
    # Cut to the person (the speck left out), give or take the smoothed edge.
    assert 155 <= body["photo_width"] <= 170 and 445 <= body["photo_height"] <= 460
    with Image.open(BytesIO(store[body["storage_path"]][0])) as sil:
        assert sil.mode == "RGBA"
        assert sil.getpixel((sil.width // 2, sil.height // 2)) == (212, 122, 96, 255)
        assert sil.getpixel((0, 0))[3] < 128  # a corner: softened edge or nothing

    # Another colour: painted through the same cut-out, the model isn't run again.
    res = client.post(f"/api/albums/{album_id}/cover-silhouette", json={"storage_path": path, "color": "#264653"}, headers=headers)
    assert res.status_code == 200 and res.json()["storage_path"].endswith("_sil_264653.png")
    assert len(model) == 1


def test_only_this_cover_s_photos_and_real_colours(client, db, store, model):
    album_id, headers, path = _cover_photo(client, db)
    url = f"/api/albums/{album_id}/cover-silhouette"
    assert client.post(url, json={"storage_path": "albumai/users/x/albums/y/cover-assets/z.jpg", "color": "#000000"}, headers=headers).status_code == 400
    assert client.post(url, json={"storage_path": path.replace("cover-assets/", "cover-assets/../"), "color": "#000000"}, headers=headers).status_code == 400
    assert client.post(url, json={"storage_path": path, "color": "red; x"}, headers=headers).status_code == 400
    _, other = _signup(client, db=db)
    assert client.post(url, json={"storage_path": path, "color": "#000000"}, headers=other).status_code == 404


def test_a_photo_with_no_one_in_it(client, db, store, monkeypatch):
    from app.services import silhouette

    monkeypatch.setattr(silhouette, "_model_mask", lambda img: Image.new("L", img.size, 0))
    monkeypatch.setattr(silhouette, "available", lambda: True)
    album_id, headers, path = _cover_photo(client, db)
    res = client.post(f"/api/albums/{album_id}/cover-silhouette", json={"storage_path": path, "color": "#000000"}, headers=headers)
    assert res.status_code == 422


def test_without_the_model_it_says_so(client, db, store, monkeypatch):
    from app.services import silhouette

    monkeypatch.setattr(silhouette, "available", lambda: False)
    album_id, headers, path = _cover_photo(client, db)
    res = client.post(f"/api/albums/{album_id}/cover-silhouette", json={"storage_path": path, "color": "#000000"}, headers=headers)
    assert res.status_code == 503


def test_colours():
    from app.services.silhouette import hex_color

    assert hex_color("#ABC") == "#aabbcc"
    assert hex_color("D47A60") == "#d47a60"
    assert hex_color("#12345") is None and hex_color("#zzzzzz") is None
