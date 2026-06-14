from collections import defaultdict, deque
from statistics import mean, pstdev


class BaselineStore:
    def __init__(self, max_samples: int = 2880):
        self.max_samples = max_samples
        # 2880 samples = 24h at 30s intervals
        self.samples: dict[str, deque[float]] = defaultdict(
            lambda: deque(maxlen=max_samples)
        )

    def add(self, metric_id: str, value: float) -> None:
        self.samples[metric_id].append(float(value))

    def get(
        self,
        metric_id: str,
        reference_value: float | None = None,
    ) -> tuple[float, float]:
        values = list(self.samples.get(metric_id, []))
        if not values:
            if reference_value is not None:
                return reference_value, max(abs(reference_value) * 0.15, 1.0)
            return 0.0, 1.0

        if len(values) < 5:
            baseline = (
                reference_value if reference_value is not None else values[-1]
            )
            return baseline, max(abs(baseline) * 0.1, 1.0)

        baseline = mean(values)
        sigma = pstdev(values)
        return baseline, max(sigma, max(abs(baseline) * 0.05, 0.1))
