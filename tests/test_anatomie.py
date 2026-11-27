from app import anatomie


def test_page(client):
    r = client.get("/")
    assert r.status_code == 200
    assert 'id="ana-canvas"' in r.text and 'hx-get="/recherche"' in r.text
    assert "/static/anatomie/ecorche.glb?v=" in r.text and "/static/vendor/htmx.min.js?v=" in r.text
    assert "CC BY-SA 4.0" in r.text
    for marker in ('data-layer="os"', 'data-layer="muscle"', 'popovertarget="ana-menu"', 'id="ana-settings"', 'id="ana-about"',
                   'data-mode="learn"', 'data-mode="free"', 'id="ana-card"', 'id="ana-reveal"', 'data-grade="2"'):
        assert marker in r.text


def test_toutes_les_structures_ont_un_nom_francais():
    s = anatomie.structures()
    assert len(s) == 634 and len({x["key"] for x in s}) == 634
    kinds = {x["kind"] for x in s}
    assert {"os", "muscle", "tendon", "cartilage", "dent"} <= kinds


def test_recherche_sans_accents_et_cote():
    hits = anatomie.search("vertebre l5")
    assert [h["fr"] for h in hits] == ["Vertèbre L5"]
    hits = anatomie.search("grand fessier")
    assert [h["side"] for h in hits] == ["gauche", "droite"]
    assert hits[0]["key"] == "Left gluteus maximus"
    assert anatomie.search("ACHILLE")[0]["kind"] == "tendon"
    assert [h["fr"] for h in anatomie.search("cote")][:4] == ["1re côte", "1re côte", "2e côte", "2e côte"]


def test_route_recherche(client):
    r = client.get("/recherche", params={"q": "biceps brachial"})
    assert r.status_code == 200 and r.text.count('class="ana-hit') == 4
    assert 'data-key="Left long head of biceps brachii"' in r.text or "biceps brachii" in r.text


def test_route_recherche_vide_et_sans_resultat(client):
    assert "ana-hit" not in client.get("/recherche", params={"q": "  "}).text
    r = client.get("/recherche", params={"q": "zzzz"})
    assert r.status_code == 200 and "Aucun résultat" in r.text


def test_fiches_et_classement():
    s = anatomie.structures()
    fiches = anatomie.fiches()
    assert {x["base"] for x in s} <= set(fiches)
    assert all(f["L"] and f["M"] and f["P"] for f in fiches.values())
    femur = next(x for x in s if x["key"] == "Left femur")
    phalange = next(x for x in s if x["key"] == "Distal phalanx of left little toe")
    assert femur["rank"] < 10 < 300 < phalange["rank"] and femur["volume"] > 100 > phalange["volume"]
    gauche, droite = (next(x for x in s if x["key"] == k) for k in ("Left soleus", "Right soleus"))
    assert gauche["rank"] == droite["rank"]


def test_route_fiche(client):
    r = client.get("/fiche", params={"key": "Left soleus"})
    assert r.status_code == 200 and "Position" in r.text and "Myologie" in r.text and "Pathologies fréquentes" in r.text
    assert "https://fr.wikipedia.org/wiki/" in r.text
    assert "Rôle" in client.get("/fiche", params={"key": "Left femur"}).text
    assert client.get("/fiche", params={"key": "nope"}).status_code == 404


def test_cartes_du_plus_gros_au_plus_petit(client):
    cards = anatomie.cards()
    assert len(cards) == len({s["base"] for s in anatomie.structures()})
    assert cards[0]["keys"] == ["Left external oblique", "Right external oblique"]
    assert cards[-1]["q"] == "Quel est cet os ?" and all(c["name"] and c["keys"] for c in cards)
    html = client.get("/").text
    assert 'id="ana-cards" type="application/json"' in html and "Oblique externe" in html
