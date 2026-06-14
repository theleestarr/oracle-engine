from pydantic import BaseModel, Field
from typing import Literal, Optional
from datetime import datetime


DirectionPolicy = Literal[
    "signed",
    "higher_is_bad",
    "lower_is_bad",
    "binary",
    "stale",
]


class MetricSample(BaseModel):
    ts: datetime
    metric_id: str
    slot: int = Field(ge=0)
    value: float
    unit: Optional[str] = None
    source: str = "unknown"
    quality: float = Field(default=1.0, ge=0.0, le=1.0)


class MetricBatch(BaseModel):
    samples: list[MetricSample]


class SlotBinding(BaseModel):
    slot: int = Field(ge=0)
    angle_deg: float
    state: Literal["unused", "assigned", "reserved", "retired", "disabled"]
    metric_id: Optional[str] = None
    guid: Optional[str] = None
    label: Optional[str] = None
    unit: Optional[str] = None
    direction_policy: DirectionPolicy = "signed"
    weight: float = Field(default=1.0, ge=0.0, le=1.0)
    baseline_mode: str = "rolling"
    reference_value: Optional[float] = None
    host_id: Optional[str] = None
    sector_id: Optional[str] = None
    layer: Optional[str] = None


class RingSector(BaseModel):
    id: str
    host_id: str
    label: str
    slot_start: int
    slot_end: int
    angle_start_deg: float
    angle_end_deg: float
    enabled: bool = True
    role: str = "host"


class OraclePoint(BaseModel):
    slot: int
    angle_deg: float
    label: str
    current_force: float = Field(ge=-1.0, le=1.0)
    pressure: float = Field(ge=0.0, le=1.0)
    confidence: float = Field(ge=0.0, le=1.0)
    direction: Literal["outward", "inward", "flat"]
    value: Optional[float] = None
    unit: Optional[str] = None
    baseline: Optional[float] = None
    metric_id: Optional[str] = None
    host_id: Optional[str] = None
    host_label: Optional[str] = None
    sector_id: Optional[str] = None
    layer: Optional[str] = None


class OracleState(BaseModel):
    schema_version: int = 1
    profile: str = "web_1024"
    slot_count: int = 1024
    render_vectors: int = 4096
    sector_size: int = 170
    window: Literal["realtime", "1h", "24h", "7d", "30d"]
    headline: str
    stability: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    confidence: float = Field(ge=0.0, le=1.0)
    cycle_seconds: int = 30
    alert_threshold: float = Field(default=0.15, ge=0.0, le=1.0)
    updated_at: datetime
    sectors: list[RingSector] = Field(default_factory=list)
    points: list[OraclePoint]


HeartbeatStatus = Literal["fresh", "stale", "missing"]


class HeartbeatEntry(BaseModel):
    slot: int
    angle_deg: float
    metric_id: str
    label: str
    host_id: Optional[str] = None
    host_label: Optional[str] = None
    sector_id: Optional[str] = None
    layer: Optional[str] = None
    unit: Optional[str] = None
    monitor_type: str
    monitor_line: str
    last_ts: Optional[datetime] = None
    age_seconds: Optional[float] = None
    value: Optional[float] = None
    source: Optional[str] = None
    quality: Optional[float] = None
    confidence: float = Field(ge=0.0, le=1.0)
    status: HeartbeatStatus


class OracleHeartbeat(BaseModel):
    updated_at: datetime
    stale_after_seconds: int
    entries: list[HeartbeatEntry]
