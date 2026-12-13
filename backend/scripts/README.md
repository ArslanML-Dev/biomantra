# backend/scripts/

Run every script from `backend/` (for example `python scripts/train_forecast.py`).

**Data and model pipeline**, in the order they run:

| Script | What it does |
|---|---|
| `fetch_history.py` | Downloads hourly PM2.5 history into `data/air_raw.csv` |
| `fetch_weather.py` | Downloads hourly weather history into `data/weather_raw.csv` |
| `make_dataset.py` | Merges both into one complete hourly table, `data/hourly.parquet` |
| `eda.py` | EDA plots into `docs/evidence/` |
| `train_forecast.py` | Trains persistence, linear regression and LightGBM, compares them, saves `models/lgbm.txt` and `models/metrics.json` |
| `export_yolo_onnx.py` | Exports YOLOv8n to `models/yolov8n.onnx` so the server runs without PyTorch |

**Checks** you run by hand:

| Script | What it does |
|---|---|
| `check_ai.py` | Runs the YOLO check on local images and prints the decision |
| `fraud_tests.py` | Runs the manual fraud cases against a running backend and prints a table |

**Report tooling** (only for the college report in `docs/report_pack/`):

| Script | What it does |
|---|---|
| `report_figures.py` | 300 dpi black-and-white figures, and stops if the recomputed MAE doesn't match `metrics.json` |
| `dataset_summary.py` | Dataset summary from the real data files |
| `code_excerpts.py` | Copies exact source excerpts so nothing is retyped by hand |
| `finalize_report_pack.py` | Folder tree, git log and index for the pack |
