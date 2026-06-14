import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent
DEFAULT_REGISTRY_PATH = BASE_DIR / "data" / "slot_registry_1024.json"
DEFAULT_STATE_PATH = BASE_DIR / "data" / "oracle_state.json"
DEFAULT_HUB_AGENT_CONFIG = REPO_ROOT / "agent" / "configs" / "node3.json"


def _resolve_path(raw: str) -> Path:
    path = Path(raw)
    if path.is_absolute():
        return path
    # Paths in .env are relative to repo root (WorkingDirectory for systemd).
    return (REPO_ROOT / path).resolve()


HOST = os.getenv("ORACLE_HOST", "0.0.0.0")
PORT = int(os.getenv("ORACLE_PORT", "8088"))
REGISTRY_PATH = _resolve_path(os.getenv("ORACLE_REGISTRY_PATH", str(DEFAULT_REGISTRY_PATH)))
STATE_PATH = _resolve_path(os.getenv("ORACLE_STATE_PATH", str(DEFAULT_STATE_PATH)))
BASELINE_MAX_SAMPLES = int(os.getenv("ORACLE_BASELINE_MAX_SAMPLES", "2880"))

HABMON_DASHBOARD_URL = os.getenv(
    "ORACLE_HABMON_DASHBOARD_URL",
    "http://127.0.0.1:1880/habmon/dashboard/latest",
)
HABMON_POLL_SECONDS = int(os.getenv("ORACLE_HABMON_POLL_SECONDS", "5"))
HABMON_SYNC_ENABLED = os.getenv("ORACLE_HABMON_SYNC", "true").lower() in (
    "1",
    "true",
    "yes",
)

HOST_SYNC_ENABLED = os.getenv("ORACLE_HOST_SYNC", os.getenv("ORACLE_NODE3_SYNC", "true")).lower() in (
    "1",
    "true",
    "yes",
)
HUB_AGENT_CONFIG_PATH = _resolve_path(
    os.getenv("ORACLE_HUB_AGENT_CONFIG", str(DEFAULT_HUB_AGENT_CONFIG))
)
HOST_POLL_SECONDS = int(os.getenv("ORACLE_HOST_POLL_SECONDS", "5"))

SLOT_COUNT_DEFAULT = 1024
RENDER_VECTORS_DEFAULT = 4096
CYCLE_SECONDS = 30
FLAT_THRESHOLD = 0.03
ALERT_THRESHOLD = float(os.getenv("ORACLE_ALERT_THRESHOLD", "0.15"))

LIVE_METRIC_PREFIXES = (
    "habmon.",
    "host.",
    "meta.",
)
META_SYNC_ENABLED = os.getenv("ORACLE_META_SYNC", "true").lower() in (
    "1",
    "true",
    "yes",
)
HABMON_LIVE_PREFIXES = ("habmon.",)
SAMPLE_STALE_SECONDS = 300
