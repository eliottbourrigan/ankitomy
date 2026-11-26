def test_health(client, tmp_path):
    assert client.get("/healthz").json() == {"ok": True}
    assert client.get("/healthz/lb").status_code == 200
    from app import config
    (tmp_path / f"drain-{config.PORT}").touch()
    assert client.get("/healthz/lb").status_code == 503


def test_404_et_robots(client):
    r = client.get("/nope")
    assert r.status_code == 404 and "Rien ici" in r.text
    assert "Allow: /" in client.get("/robots.txt").text


def test_static_immutable(client):
    html = client.get("/").text
    assert "/static/css/app.css?v=" in html and "default-src 'self'" in client.get("/").headers["content-security-policy"]
    assert "immutable" in client.get("/static/favicon.svg?v=x").headers["cache-control"]
