import time
from typing import Any


class TTLCache:
    _max_entries = 1000

    def __init__(self, ttl_seconds: int) -> None:
        self._ttl_seconds = ttl_seconds
        self._values: dict[str, tuple[float, Any]] = {}

    def get(self, key: str) -> Any | None:
        entry = self._values.get(key)
        if entry is None:
            return None
        expires_at, value = entry
        if expires_at <= time.monotonic():
            del self._values[key]
            return None
        return value

    def set(self, key: str, value: Any) -> None:
        now = time.monotonic()
        if len(self._values) >= self._max_entries:
            self._values = {
                cached_key: entry
                for cached_key, entry in self._values.items()
                if entry[0] > now
            }
        if key not in self._values and len(self._values) >= self._max_entries:
            oldest_key = min(self._values, key=lambda cached_key: self._values[cached_key][0])
            del self._values[oldest_key]
        self._values[key] = (now + self._ttl_seconds, value)
