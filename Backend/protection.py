# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Default-deny API boundary and resource budgets for the visitor service."""

from collections import deque
from hashlib import sha256
import os
from threading import Lock
import time

from fastapi import HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import MutableHeaders

import accounts
from catalog import DatabaseUnavailable


MAX_REQUEST = 32 * 1024
MAX_RESPONSE = 1024 * 1024
MAX_AUDIO = 3 * MAX_RESPONSE
ENTRY = {"/auth/login", "/auth/register"}
EXPENSIVE = {"/planner", "/me/planner", "/me/trips", "/assistant", "/speak"}


class Page:
    def __init__(self, response: Response, offset: int = Query(0, ge=0, le=100000),
                 limit: int = Query(50, ge=1, le=100)):
        self.response = response
        self.offset = offset
        self.limit = limit

    def select(self, rows):
        end = self.offset + self.limit
        if end < len(rows):
            self.response.headers["X-Next-Offset"] = str(end)
        return rows[self.offset:end]


class RateLimits:
    """Sliding one-minute budgets, with an atomic shared store for scaled deployments."""

    def __init__(self):
        self.windows = {}
        self.lock = Lock()
        self.sweep = 0
        self.shared = None
        url = os.getenv("UDJAT_REDIS_URL")
        if url:
            from redis import Redis
            client = Redis.from_url(url, socket_timeout=2, socket_connect_timeout=2)
            self.shared = client.register_script("""
                local t = redis.call('TIME')
                local now = tonumber(t[1]) * 1000000 + tonumber(t[2])
                redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 60000000)
                if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[1]) then return 0 end
                redis.call('ZADD', KEYS[1], now, ARGV[2])
                redis.call('EXPIRE', KEYS[1], 61)
                return 1
            """)

    def take(self, key, maximum):
        if self.shared:
            from secrets import token_hex
            return self.shared(keys=["udjat:quota:" + sha256(key.encode()).hexdigest()],
                               args=[maximum, token_hex(16)])
        with self.lock:
            now = time.monotonic()
            if now >= self.sweep:
                self.windows = {k: q for k, q in self.windows.items() if q and q[-1] > now - 60}
                self.sweep = now + 30
            if len(self.windows) >= 20000 and key not in self.windows:
                return False
            window = self.windows.setdefault(key, deque())
            while window and window[0] <= now - 60:
                window.popleft()
            if len(window) >= maximum:
                return False
            window.append(now)
            return True


class ApiProtection:
    def __init__(self, app):
        self.app = app
        self.limits = RateLimits()

    def authorize(self, request):
        path = request.scope["path"].rstrip("/") or "/"
        peer = request.client.host if request.client else "unknown"
        limited = HTTPException(429, "Please try again in a minute.", headers={"Retry-After": "60"})
        if not self.limits.take("ip:" + peer, 180):
            raise limited
        if request.method == "POST" and request.scope["path"] in ENTRY:
            if not self.limits.take("entry:" + peer, 12):
                raise limited
            return
        scheme, _, token = request.headers.get("authorization", "").partition(" ")
        if scheme.lower() != "bearer":
            raise accounts.unauthorized()
        user = accounts.lookup_session(token)
        uid = user["user_id"]
        if not self.limits.take("account:" + uid, 90):
            raise limited
        if request.method == "POST" and path in EXPENSIVE and not self.limits.take("compute:" + uid, 15):
            raise limited
        request.state.user = user

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or (scope["method"] in {"GET", "HEAD"} and
                                      (scope["path"] == "/site" or scope["path"].startswith("/site/"))):
            return await self.app(scope, receive, send)
        request = Request(scope, receive)

        async def error(status, detail, headers=None):
            response = JSONResponse({"detail": detail}, status_code=status, headers=headers)
            response.headers["Cache-Control"] = "private, no-store"
            await response(scope, receive, send)

        if scope["path"].rstrip("/") in {"/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc"}:
            return await error(404, "Not found.")
        length = request.headers.get("content-length", "0")
        if not length.isascii() or not length.isdecimal() or len(length) > 10 or int(length) > MAX_REQUEST:
            return await error(413, "Request too large.")
        try:
            await run_in_threadpool(self.authorize, request)
        except HTTPException as exc:
            return await error(exc.status_code, exc.detail, exc.headers)
        except DatabaseUnavailable:
            return await error(503, "Sign-in service unavailable.")
        except Exception:
            return await error(503, "Service unavailable.")

        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > MAX_REQUEST:
                return await error(413, "Request too large.")
            body.extend(chunk)

        delivered = False
        async def replay():
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        # Bound the uncompressed output, including responses sent in multiple chunks.
        start = None
        data = bytearray()
        cap = MAX_AUDIO if scope["path"] == "/speak" else MAX_RESPONSE
        rejected = False

        async def bounded(message):
            nonlocal start, rejected
            if rejected:
                return
            if message["type"] == "http.response.start":
                start = message
                headers = MutableHeaders(scope=start)
                headers["Cache-Control"] = "private, no-store"
                headers["X-Content-Type-Options"] = "nosniff"
                return
            chunk = message.get("body", b"")
            if len(data) + len(chunk) > cap:
                rejected = True
                return await error(413, "Response too large. Request fewer results.")
            data.extend(chunk)
            if not message.get("more_body", False):
                await send(start)
                await send({"type": "http.response.body", "body": bytes(data)})

        await self.app(scope, replay, bounded)
