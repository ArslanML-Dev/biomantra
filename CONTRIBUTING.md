# Contributing

## Set up

The commands for the backend, website and Android app are in [Run it locally](docs/DETAILS.md#run-it-locally). No keys are needed: weather comes from Open-Meteo, and the Gemini features fall back to fixed text.

## Before you open a pull request

```bash
cd backend && pytest -q
cd ../frontend && npm run build
```

[CI](.github/workflows/ci.yml) runs both. It runs the tests twice, on SQLite and on Postgres with Redis, because laptops use the first and the live server the second.

## Where code goes

- **Backend:** one file per subject in `backend/app/`, such as `forecast.py` or `verify.py`. The [code map](docs/DETAILS.md#where-to-find-things) lists them.
- **Screens:** `frontend/src/pages/`, one file each. Every sentence goes in `frontend/src/i18n.ts`, in English and Hindi.
- **Model work:** `backend/scripts/`. Save plots and numbers in `docs/evidence/`.
- **Tests:** `backend/tests/test_<subject>.py`.

## Rules worth knowing

- Short functions, each with a one-line docstring.
- Numbers in the app and the docs come from a real run. If a model changes, train and test it again before changing them.
- Health text is awareness, never medical advice.
- Pin versions, and ask before adding a library.
- Never commit `.env` files or keys.

Commits start with `feat:`, `fix:`, `test:` or `docs:`. Add a line to the [changelog](CHANGELOG.md) when people using the app would notice the change.
