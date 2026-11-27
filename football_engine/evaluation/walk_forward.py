"""Chronological walk-forward split harness to eliminate future information leakage."""

from __future__ import annotations
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Generator, List, Tuple, TypeVar

T = TypeVar("T")


@dataclass
class DatedRecord:
    timestamp: datetime
    data: any


def chronological_walk_forward_split(
    records: List[DatedRecord],
    min_train_size: int = 50,
    test_step_size: int = 20,
) -> Generator[Tuple[List[DatedRecord], List[DatedRecord]], None, None]:
    """
    Yields strictly forward expanding windows:
    (train_set, test_set) where max(timestamp in train) <= min(timestamp in test).
    Prevents temporal data leakage.
    """
    if min_train_size <= 0:
        raise ValueError(f"min_train_size must be positive, got {min_train_size}")
    if test_step_size <= 0:
        raise ValueError(f"test_step_size must be positive, got {test_step_size}")

    def _normalize_ts(dt: datetime) -> datetime:
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)

    sorted_records = sorted(records, key=lambda r: _normalize_ts(r.timestamp))
    total_len = len(sorted_records)

    if total_len < (min_train_size + test_step_size):
        return

    current_idx = min_train_size
    while current_idx < total_len:
        train_slice = sorted_records[:current_idx]
        test_end = min(current_idx + test_step_size, total_len)
        test_slice = sorted_records[current_idx:test_end]

        yield (train_slice, test_slice)
        current_idx = test_end
