from fastapi import APIRouter, HTTPException, Request

from app import anatomie
from app.web import render

router = APIRouter()


@router.get("/")
def page(request: Request):
    return render(request, "index.html", cards=anatomie.cards())


@router.get("/recherche")
def recherche(request: Request, q: str = ""):
    return render(request, "partials/_anatomie_resultats.html", q=q.strip(), hits=anatomie.search(q))


@router.get("/fiche")
def fiche(request: Request, key: str = ""):
    s = anatomie.by_key(key)
    if not s:
        raise HTTPException(404)
    return render(request, "partials/_fiche.html", s=s, f=anatomie.fiches().get(s["base"]))
