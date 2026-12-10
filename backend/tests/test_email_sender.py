"""The customer sees "Everbook" as the name of the sender."""
from app.services import email


def test_the_sender_is_named_everbook(monkeypatch):
    monkeypatch.setattr(email, "SMTP_FROM", "orders@everbook-album.com")
    assert email.sender() == ("Everbook <orders@everbook-album.com>", "orders@everbook-album.com")
    # A name already written in the setting is kept.
    monkeypatch.setattr(email, "SMTP_FROM", "Everbook Album <orders@everbook-album.com>")
    assert email.sender() == ("Everbook Album <orders@everbook-album.com>", "orders@everbook-album.com")


def test_the_email_sent_carries_the_name(monkeypatch):
    sent = {}

    class FakeSMTP:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def starttls(self): pass
        def login(self, *a): pass
        def sendmail(self, frm, to, raw):
            sent.update(frm=frm, raw=raw)

    monkeypatch.setattr(email, "SMTP_FROM", "orders@everbook-album.com")
    for name, value in (("SMTP_HOST", "smtp.example.com"), ("SMTP_USER", "u"), ("SMTP_PASSWORD", "p")):
        monkeypatch.setattr(email, name, value)
    monkeypatch.setattr(email.smtplib, "SMTP", FakeSMTP)
    email.send_email("client@example.com", "Votre commande", "Bonjour")
    assert sent["frm"] == "orders@everbook-album.com"
    assert "From: Everbook <orders@everbook-album.com>" in sent["raw"]


def _fake_smtp(monkeypatch, failures, error=TimeoutError("timed out")):
    calls = {"tries": 0, "sent": 0}

    class FakeSMTP:
        def __init__(self, *a, **k):
            calls["tries"] += 1
            if calls["tries"] <= failures:
                raise error
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def starttls(self): pass
        def login(self, *a): pass
        def sendmail(self, *a): calls["sent"] += 1

    for name, value in (("SMTP_HOST", "smtp.example.com"), ("SMTP_USER", "u"), ("SMTP_PASSWORD", "p")):
        monkeypatch.setattr(email, name, value)
    monkeypatch.setattr(email.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(email.time, "sleep", lambda s: None)
    return calls


def test_an_email_service_too_slow_is_tried_again(monkeypatch):
    calls = _fake_smtp(monkeypatch, failures=2)
    email.send_email("client@example.com", "Confirmez", "Bonjour")
    assert calls == {"tries": 3, "sent": 1}


def test_it_gives_up_after_a_few_tries(monkeypatch):
    calls = _fake_smtp(monkeypatch, failures=10)
    email.send_email("client@example.com", "Confirmez", "Bonjour")
    assert calls == {"tries": email.SEND_ATTEMPTS, "sent": 0}


def test_a_refused_login_is_not_tried_again(monkeypatch):
    import smtplib

    calls = _fake_smtp(monkeypatch, failures=10, error=smtplib.SMTPAuthenticationError(535, b"bad"))
    email.send_email("client@example.com", "Confirmez", "Bonjour")
    assert calls["tries"] == 1


class _Res:
    def __init__(self, status, text=""):
        self.status_code, self.text = status, text


def _fake_brevo(monkeypatch, answers):
    import requests

    calls = []

    def post(url, json=None, headers=None, timeout=None):
        calls.append({"url": url, "json": json, "headers": headers})
        answer = answers[min(len(calls), len(answers)) - 1]
        if isinstance(answer, Exception):
            raise answer
        return _Res(answer)

    monkeypatch.setattr(email, "BREVO_API_KEY", "test-key")
    monkeypatch.setattr(email, "SMTP_FROM", "orders@everbook-album.com")
    monkeypatch.setattr(requests, "post", post)
    monkeypatch.setattr(email.time, "sleep", lambda s: None)
    return calls


def test_with_a_brevo_key_the_email_goes_through_its_api(monkeypatch):
    calls = _fake_brevo(monkeypatch, [201])
    email.send_email("client@example.com", "Votre\ncommande", "Bonjour", html_body="<p>Bonjour</p>",
                     reply_to="Rita <rita@example.com>", attachments=[("a.pdf", b"%PDF", "application/pdf")])
    (call,) = calls
    body = call["json"]
    assert call["url"] == email.BREVO_API_URL and call["headers"]["api-key"] == "test-key"
    assert body["sender"] == {"name": "Everbook", "email": "orders@everbook-album.com"}
    assert body["to"] == [{"email": "client@example.com"}] and body["subject"] == "Votre commande"
    assert body["htmlContent"] == "<p>Bonjour</p>" and body["textContent"] == "Bonjour"
    assert body["replyTo"] == {"email": "rita@example.com"}
    assert body["attachment"] == [{"name": "a.pdf", "content": "JVBERg=="}]


def test_brevo_slow_or_busy_is_tried_again_but_not_a_refusal(monkeypatch):
    import requests

    calls = _fake_brevo(monkeypatch, [requests.Timeout("timed out"), 503, 201])
    email.send_email("client@example.com", "S", "B")
    assert len(calls) == 3
    calls = _fake_brevo(monkeypatch, [401])
    email.send_email("client@example.com", "S", "B")
    assert len(calls) == 1
