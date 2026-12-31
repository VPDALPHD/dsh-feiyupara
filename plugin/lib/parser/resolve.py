"""Feiyu adapter for Zhalslar/astrbot_plugin_parser v1.6.1 (see LICENSE)."""
import asyncio
import importlib
import json
import logging
import re
import sys
from pathlib import Path

from core.config import PluginConfig
from core.data import VideoContent, ImageContent, GraphicsContent, DynamicContent
from core.download import Downloader
from core.parsers.base import BaseParser


def sheets(files):
    from PIL import Image, ImageOps
    for offset in range(0, len(files), 20):
        batch = files[offset:offset+20]
        cols = min(len(batch), 4)
        size = 512 if len(batch) > 2 else 960
        canvas = Image.new("RGB", (cols*size, ((len(batch)+cols-1)//cols)*size), "#252525")
        for i, path in enumerate(batch):
            with Image.open(path) as src:
                src.thumbnail((size-4, size-4))
                im = ImageOps.exif_transpose(src).convert("RGB")
                canvas.paste(im, ((i%cols)*size+(size-im.width)//2, (i//cols)*size+(size-im.height)//2))
        canvas.save(f"sheet{offset//20}.jpg", quality=90)


async def resolve(site, url, probe=False):
    importlib.import_module("core.parsers." + site)
    cls = next(c for c in BaseParser.get_all_subclass() if c.platform.name == site)
    root = Path.cwd()
    cfg = PluginConfig(root, site)
    downloader = Downloader(cfg)
    parser = cls(cfg, downloader)
    try:
        for key, pattern in sorted(cls._key_patterns, key=lambda x: -len(x[0])):
            if key in url and (match := re.search(pattern, url)):
                if probe:
                    return key
                result = await parser.parse(key, match)
                break
        else:
            raise ValueError("unsupported path")
        entries = result.contents or [x for g in result.send_groups for x in g.contents]
        media = []
        total = 0
        for entry in entries:
            if not isinstance(entry, (VideoContent, ImageContent, GraphicsContent, DynamicContent)):
                continue
            path = (await entry.get_path()).resolve()
            if path.parent != root or not path.is_file() or not path.stat().st_size:
                raise ValueError("invalid media")
            total += path.stat().st_size
            if total > cfg.max_size or len(media) >= 40:
                raise ValueError("media limit")
            video = isinstance(entry, VideoContent) or path.suffix.lower() in (".mp4", ".mov", ".webm")
            media.append(dict(file=path.name, type="video" if video else "image"))
        if not media:
            raise ValueError("empty media")
        return dict(media=media, title=(result.title or "")[:200], author=(result.author.name if result.author else "")[:100],
                    description=(result.text or "")[:1500], platform=cls.platform.display_name)
    finally:
        await parser.close_session()
        await downloader.close()


if __name__ == "__main__":
    logging.disable(logging.CRITICAL)
    request = json.load(sys.stdin)
    if "images" in request:
        sheets(request["images"])
    else:
        data = asyncio.run(resolve(**request))
        Path("result.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf8")

