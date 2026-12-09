"""Photos chosen one by one in the editor are laid out on new pages in the
order chosen."""
import asyncio
import uuid

from tests.test_api import _signup


def _album_with_photos(client, db, headers, shapes):
    from app.core.auth import decode_token

    album_id = client.post("/api/albums", json={"title": "Trip"}, headers=headers).json()["id"]
    user_id = decode_token(headers["Authorization"].split()[1])
    ids = [str(uuid.uuid4()) for _ in shapes]
    asyncio.run(db.photos.insert_many([
        {"id": i, "album_id": album_id, "user_id": user_id, "is_deleted": False, "width": w, "height": h}
        for i, (w, h) in zip(ids, shapes)
    ]))
    return album_id, ids


def _order(pages):
    return [it["photo_id"] for pg in pages for it in pg["items"]]


def test_the_pages_keep_the_order_chosen(client, db):
    _, headers = _signup(client, db=db)
    # Mixed shapes: the automatic layout would pick further photos to match frames.
    shapes = [(4000, 3000), (3000, 4000), (4000, 3000), (3000, 4000), (3000, 4000), (4000, 3000), (4000, 3000)]
    album_id, ids = _album_with_photos(client, db, headers, shapes)
    chosen = [ids[6], ids[0], ids[3], ids[1], ids[5], ids[2], ids[4]]
    res = client.post(f"/api/albums/{album_id}/pages-from-photos", json={"photo_ids": chosen}, headers=headers)
    assert res.status_code == 200
    pages = res.json()["pages"]
    placed = _order(pages)
    assert sorted(placed) == sorted(chosen)
    # Page after page, the photos come in the order chosen.
    flat = [pid for pg in pages for pid in sorted((it["photo_id"] for it in pg["items"]), key=chosen.index)]
    assert flat == chosen


def test_unknown_or_repeated_photos_are_left_out(client, db):
    _, headers = _signup(client, db=db)
    album_id, ids = _album_with_photos(client, db, headers, [(4000, 3000), (4000, 3000)])
    res = client.post(f"/api/albums/{album_id}/pages-from-photos", json={"photo_ids": [ids[1], "nope", ids[1], ids[0]]}, headers=headers)
    assert sorted(_order(res.json()["pages"])) == sorted(ids)
    assert client.post(f"/api/albums/{album_id}/pages-from-photos", json={"photo_ids": ["nope"]}, headers=headers).status_code == 400


def test_someone_else_s_album_is_refused(client, db):
    _, headers = _signup(client, db=db)
    album_id, ids = _album_with_photos(client, db, headers, [(4000, 3000)])
    _, other = _signup(client, db=db)
    assert client.post(f"/api/albums/{album_id}/pages-from-photos", json={"photo_ids": ids}, headers=other).status_code == 404
