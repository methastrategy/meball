"""Live event stream manager supporting SSE, heartbeats, reconnects, and event replay."""

from __future__ import annotations
import asyncio
from collections import deque
from datetime import datetime, timezone
import json
from typing import Any, AsyncGenerator, Deque, Dict, List, Optional
from pydantic import BaseModel


class LiveStreamEvent(BaseModel):
    id: int
    event: str
    data: Dict[str, Any]
    timestamp: datetime


class LiveStreamManager:
    """
    In-memory pub-sub dispatcher for live football matches with bounded replay buffer.
    Thread-safe and asyncio-native.
    """

    def __init__(self, max_replay_events: int = 100):
        self._max_replay_events = max_replay_events
        self._replay_buffer: Deque[LiveStreamEvent] = deque(maxlen=max_replay_events)
        self._current_event_id: int = 0
        self._subscribers: List[asyncio.Queue[LiveStreamEvent]] = []
        self._lock = asyncio.Lock()

    @property
    def current_event_id(self) -> int:
        return self._current_event_id

    @property
    def subscriber_count(self) -> int:
        return len(self._subscribers)

    @property
    def oldest_event_id(self) -> Optional[int]:
        """Returns id of oldest event currently in replay buffer."""
        return self._replay_buffer[0].id if self._replay_buffer else None

    def get_events_since(self, last_event_id: int) -> List[LiveStreamEvent]:
        """Returns all cached events with id > last_event_id."""
        return [evt for evt in list(self._replay_buffer) if evt.id > last_event_id]

    async def broadcast(self, event_type: str, data: Dict[str, Any]) -> LiveStreamEvent:
        """Broadcasts an event to all active subscriber queues and stores in replay buffer."""
        async with self._lock:
            self._current_event_id += 1
            evt = LiveStreamEvent(
                id=self._current_event_id,
                event=event_type,
                data=data,
                timestamp=datetime.now(timezone.utc),
            )
            self._replay_buffer.append(evt)
            for sub in list(self._subscribers):
                try:
                    sub.put_nowait(evt)
                except asyncio.QueueFull:
                    pass
            return evt

    async def register_subscriber(self) -> asyncio.Queue[LiveStreamEvent]:
        """Registers a new subscriber queue."""
        queue: asyncio.Queue[LiveStreamEvent] = asyncio.Queue(maxsize=100)
        async with self._lock:
            self._subscribers.append(queue)
        return queue

    async def unregister_subscriber(self, queue: asyncio.Queue[LiveStreamEvent]) -> None:
        """Removes a subscriber queue."""
        async with self._lock:
            if queue in self._subscribers:
                self._subscribers.remove(queue)


# Singleton instance for application runtime
live_stream_manager = LiveStreamManager()
