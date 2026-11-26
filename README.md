# ankitomy

Anatomie humaine en 3D : os, muscles et tendons, recherche en français, sélection en surbrillance.
FastAPI + HTMX + Tailwind v4, selon `stack.md`. En ligne : https://ankitomy.ebgn.fr

```
uv sync
uv run dev      # http://localhost:8000
uv run check    # css + tests
```

- Modèle : [Écorché](https://github.com/Charleeh/ecorche) (BodyParts3D © DBCLS, Z-Anatomy), CC BY-SA 4.0,
  dans `app/static/anatomie/`.
- Noms français et recherche : `app/anatomie.py`. Rendu WebGL2 sans bibliothèque : `app/static/js/app.js`.

## Mise en ligne

`git push` sur `main` → tests, puis déploiement sur le VPS (`.github/workflows/deploy.yml`) :
services `ankitomy@8020` / `ankitomy@8021` derrière Caddy, `https://ankitomy.ebgn.fr`.
Secrets du dépôt : `VPS_HOST`, `VPS_SSH_KEY`. DNS : `A ankitomy → IP du VPS`.
