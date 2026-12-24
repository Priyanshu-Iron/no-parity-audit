"""HTTP boundary shared by the dashboard and its JSON endpoints."""

import asyncio
import json

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

BODY_TIMEOUT = 10
HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; "
        "connect-src 'self'; img-src 'self'; base-uri 'none'; "
        "form-action 'none'; frame-ancestors 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}


def unique_fields(pairs: list[tuple[str, object]]) -> dict[str, object]:
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise HTTPException(422, [{"loc": ["body"], "type": "json_invalid"}])
    return fields


class JsonRequest(Request):
    async def body(self) -> bytes:
        # FastAPI still enforces max_body_size on the underlying receive stream.
        try:
            async with asyncio.timeout(BODY_TIMEOUT):
                return await super().body()
        except TimeoutError:
            raise HTTPException(408, "Request body timed out") from None

    async def json(self) -> object:
        return json.loads(await self.body(), object_pairs_hook=unique_fields)


class JsonRoute(APIRoute):
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def endpoint(request: Request):
            return await handle(JsonRequest(request.scope, request.receive))

        return endpoint


class BrowserPolicy:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def respond(message: Message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.update(HEADERS)
                if scope["path"].startswith("/api/"):
                    headers["Cache-Control"] = "no-store"
            await send(message)

        if scope["method"] == "POST":
            headers = Headers(scope=scope)
            site = headers.get("sec-fetch-site")
            origins = headers.getlist("origin")
            host = headers.get("host", "")
            # Render terminates TLS upstream, so ASGI may see HTTP for HTTPS.
            allowed = {f"https://{host}", f"{scope['scheme']}://{host}"}
            valid_origin = not origins or (len(origins) == 1 and origins[0] in allowed)
            if site in {"cross-site", "same-site"} or not valid_origin:
                error = JSONResponse({"detail": "Forbidden"}, status_code=403)
                return await error(scope, receive, respond)

        await self.app(scope, receive, respond)


class DashboardAPI(FastAPI):
    def build_middleware_stack(self) -> ASGIApp:
        # Include early 413 responses generated outside user middleware.
        return BrowserPolicy(super().build_middleware_stack())
