"""Offline authentication and request-budget primitives for a future adapter.

No HTTP client, environment access, production integration, or persistent data.
Only synthetic token responses should be used while permission is outstanding.
"""
from collections import deque
from threading import Lock
from time import monotonic

from kroger_contract import PRODUCT_SCOPE


class KrogerAuthError(RuntimeError):
    pass


def token_form():
    return {"grant_type": "client_credentials", "scope": PRODUCT_SCOPE}


class TokenCache:
    """Reuse a token in process memory; mint callback supplied by the caller.

    This module deliberately supplies no live transport. The callback must
    perform its own authentication securely and must not log credentials.
    """
    def __init__(self, mint, clock=monotonic):
        self._mint = mint
        self._clock = clock
        self._lock = Lock()
        self._token = None
        self._refresh_at = 0

    def get(self):
        with self._lock:
            now = self._clock()
            if self._token is not None and now < self._refresh_at:
                return self._token
            self._token = None
            self._refresh_at = 0
            try:
                response = self._mint(token_form())
            except Exception:
                raise KrogerAuthError("Token request failed.") from None
            if not isinstance(response, dict):
                raise KrogerAuthError("Invalid token response.")
            token = response.get("access_token")
            expires = response.get("expires_in")
            kind = response.get("token_type")
            if (not isinstance(token, str) or not 1 <= len(token) <= 8192
                    or any(not 33 <= ord(c) <= 126 for c in token)
                    or not isinstance(kind, str) or kind.lower() != "bearer"
                    or type(expires) is not int or not 1 <= expires <= 86400):
                raise KrogerAuthError("Invalid token response.")
            # Start expiry at request start (conservative for slow responses).
            refresh_at = now + expires - min(60, expires / 2)
            if self._clock() >= refresh_at:
                raise KrogerAuthError("Token response arrived too late.")
            self._token = token
            self._refresh_at = refresh_at
            return token

    def invalidate(self, rejected_token):
        """Clear only the rejected token; a newer token may already exist."""
        with self._lock:
            if self._token is not None and self._token == rejected_token:
                self._token = None
                self._refresh_at = 0


class RequestBudget:
    """Conservative rolling 24-hour *local* caps, not global quota enforcement.

    Count attempts before calling a transport, including failures.
    Restarting the process resets counters; do not use as the only live gate.
    """
    _MAXIMUM = {"locations": 100, "products": 300, "token": 20}
    _WINDOW = 86400

    def __init__(self, limits=None, clock=monotonic):
        limits = dict(self._MAXIMUM if limits is None else limits)
        if set(limits) != set(self._MAXIMUM) or any(
            type(n) is not int or not 1 <= n <= self._MAXIMUM[k]
            for k, n in limits.items()
        ):
            raise ValueError("Invalid conservative request limits.")
        self._limits = limits
        self._clock = clock
        self._events = {k: deque() for k in limits}
        self._lock = Lock()

    def reserve(self, endpoint):
        if not isinstance(endpoint, str) or endpoint not in self._limits:
            raise ValueError("Unknown budget category.")
        with self._lock:
            now = self._clock()
            events = self._events[endpoint]
            while events and events[0] <= now - self._WINDOW:
                events.popleft()
            if len(events) >= self._limits[endpoint]:
                return False
            events.append(now)
            return True
