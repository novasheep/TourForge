# Secondary Development Guide

## Project Layout

- `backend/app/api/`: FastAPI routers (add new endpoints here and register in `main.py`).
- `backend/app/models/`: SQLAlchemy 2.0 ORM models (imported in `main.py` for automatic table creation).
- `backend/app/services/`: Business logic (workflow engine, secret config, itinerary planner, map, RAG).
- `frontend/src/pages/`: Page components split into `user/`, `merchant/`, and `admin/`.
- `frontend/src/lib/i18n.tsx`: Automatic OS/browser language detection (`en` / `zh`) and translation dictionary.

## Adding a New API Endpoint

1. Create a router in `backend/app/api/my_feature.py`.
2. Protect admin/merchant routes with `Depends(require_roles("admin"))` or `Depends(require_permissions("..."))`.
3. Register the router in `backend/app/main.py` under `settings.api_prefix`.

## Internationalization (i18n)

- Use `const { t, locale, toggleLocale } = useI18n()` in any React component.
- Add new translation keys to `MESSAGES.en` and `MESSAGES.zh` in `frontend/src/lib/i18n.tsx`.

## Verification Commands

```bash
# Frontend type-check & production build
cd frontend && npm run build

# Backend tests
cd backend && pytest
```
