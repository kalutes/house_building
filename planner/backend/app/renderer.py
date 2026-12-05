"""Headless Chromium (Playwright + SwiftShader WebGL) renderer for MCP visual feedback."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlencode


class HeadlessRenderer:
    def __init__(self, base_url: str = "http://127.0.0.1:8420"):
        self.base_url = base_url.rstrip("/")
        self._pw: Optional[Any] = None
        self._browser: Optional[Any] = None
        self._lock = asyncio.Lock()

    async def _ensure_browser(self) -> Any:
        if self._browser is not None and self._browser.is_connected():
            return self._browser
        try:
            from playwright.async_api import async_playwright
        except ImportError as exc:
            raise RuntimeError(
                "Playwright is not installed in this container. Rebuild with INSTALL_PLAYWRIGHT=true or run locally for headless render_view."
            ) from exc
        self._pw = await async_playwright().start()
        self._browser = await self._pw.chromium.launch(
            headless=True,
            args=[
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-webgl",
                "--ignore-gpu-blocklist",
                "--no-sandbox",
            ],
        )
        return self._browser

    async def close(self) -> None:
        async with self._lock:
            if self._browser is not None:
                await self._browser.close()
                self._browser = None
            if self._pw is not None:
                await self._pw.stop()
                self._pw = None

    async def render_view(
        self,
        layout_id: str,
        mode: str = "3d",
        level: str = "1F",
        cutaway: str = "full",
        camera: Optional[str] = None,
        pos: Optional[list[float]] = None,
        target: Optional[list[float]] = None,
        fov: Optional[float] = None,
        width: int = 1200,
        height: int = 800,
        save_path: Optional[str] = None,
    ) -> bytes:
        params: dict[str, str] = {
            "render": "1",
            "layout": layout_id,
            "mode": mode,
            "level": level,
            "cutaway": cutaway,
        }
        if camera:
            params["camera"] = camera
        if pos and len(pos) == 3:
            params["pos"] = ",".join(str(v) for v in pos)
        if target and len(target) == 3:
            params["target"] = ",".join(str(v) for v in target)
        if fov is not None:
            params["fov"] = str(fov)

        url = f"{self.base_url}/?{urlencode(params)}"

        async with self._lock:
            browser = await self._ensure_browser()
            page = await browser.new_page(viewport={"width": width, "height": height})
            try:
                await page.goto(url, wait_until="domcontentloaded", timeout=20000)
                await page.wait_for_function("() => window.__RENDER_READY__ === true", timeout=25000)
                await page.wait_for_timeout(120)
                png_bytes = await page.screenshot(type="png")
            finally:
                await page.close()

        if save_path:
            out = Path(save_path)
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(png_bytes)

        return png_bytes
