import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent
DEFAULT_REGISTRY_PATH = REPO_ROOT / "data" / "slot_registry.json"
DEFAULT_STATE_PATH = REPO_ROOT / "data" / "oracle_state.json"


def _resolve_path(raw: str) -> Path:
    path = Path(raw)
    if path.is_absolute():
        return path
    return (REPO_ROOT / path).resolve()


HOST = os.getenv("ORACLE_HOST", "0.0.0.0")
PORT = int(os.getenv("ORACLE_PORT", "8088"))
REGISTRY_PATH = _resolve_path(os.getenv("ORACLE_REGISTRY_PATH", str(DEFAULT_REGISTRY_PATH)))
STATE_PATH = _resolve_path(os.getenv("ORACLE_STATE_PATH", str(DEFAULT_STATE_PATH)))
BASELINE_MAX_SAMPLES = int(os.getenv("ORACLE_BASELINE_MAX_SAMPLES", "2880"))

SLOT_COUNT_DEFAULT = 1024
RENDER_VECTORS_DEFAULT = 4096
CYCLE_SECONDS = 30
FLAT_THRESHOLD = 0.03
ALERT_THRESHOLD = float(os.getenv("ORACLE_ALERT_THRESHOLD", "0.15"))
SAMPLE_STALE_SECONDS = 300
