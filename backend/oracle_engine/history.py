from collections import defaultdict, deque
from datetime import datetime, timedelta


WINDOWS = {
    "realtime": timedelta(minutes=5),
    "1h": timedelta(hours=1),
    "24h": timedelta(hours=24),
    "7d": timedelta(days=7),
    "30d": timedelta(days=30),
}


class HistoryStore:
    MAX_EVENTS = 100000

    def __init__(self):
        self.events: dict[int, deque[tuple[datetime, float]]] = defaultdict(
            lambda: deque(maxlen=self.MAX_EVENTS)
        )

    def add_force(self, ts: datetime, slot: int, force: float) -> None:
        if abs(force) > 0.08:
            self.events[slot].append((ts, abs(force)))

    def pressure(self, now: datetime, slot: int, window: str) -> float:
        cutoff = now - WINDOWS[window]
        values = [force for ts, force in self.events[slot] if ts >= cutoff]
        if not values:
            return 0.0

        avg = sum(values) / len(values)
        frequency = min(len(values) / 120.0, 1.0)
        return min((avg * 0.65) + (frequency * 0.35), 1.0)
