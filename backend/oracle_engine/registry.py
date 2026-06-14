import json
from pathlib import Path
from .models import RingSector, SlotBinding


class SlotRegistry:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.slot_count = 1024
        self.render_profile = "web_1024"
        self.render_vectors = 4096
        self.sector_size = 170
        self.sectors: list[RingSector] = []
        self.bindings: dict[int, SlotBinding] = {}

    def load(self) -> None:
        data = json.loads(self.path.read_text())
        self.slot_count = data["slot_count"]
        self.render_profile = data.get("render_profile", "web_1024")
        self.render_vectors = data.get("render_vectors", 4096)
        self.sector_size = data.get("sector_size", 170)
        self.sectors = [RingSector(**item) for item in data.get("sectors", [])]
        self.bindings = {
            item["slot"]: SlotBinding(**item)
            for item in data["slots"]
        }

    def get_assigned(self) -> list[SlotBinding]:
        return [
            b for b in self.bindings.values()
            if b.state == "assigned" and b.metric_id
        ]

    def get_by_metric(self, metric_id: str) -> SlotBinding | None:
        for binding in self.bindings.values():
            if binding.metric_id == metric_id:
                return binding
        return None

    def get_by_slot(self, slot: int) -> SlotBinding | None:
        return self.bindings.get(slot)
