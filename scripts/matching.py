"""Conservative, item-scoped evidence matching. Never change a source record."""

import re
from collections import defaultdict
from datetime import date
from urllib.parse import urlsplit

from PIL import Image, ImageChops, ImageStat


def review_day(raw):
    # Do not guess a year, timezone, or the meaning of relative dates.
    m = re.fullmatch(r"(?:(\d{4})(?:年|[-/.]))?(\d{1,2})(?:月|[-/.])(\d{1,2})日?", raw)
    if not m:
        return None
    y, mo, d = m.groups()
    try:
        parsed = date(int(y or 2000), int(mo), int(d))
    except ValueError:
        return None
    return y, parsed.month, parsed.day


def review_token(key):
    pid, kind, sku, dt, body, more = key
    day = review_day(dt)
    if day and sku and len(re.sub(r"[\W_]", "", body)) >= 12:
        return (pid, kind, sku, day[1:], body, more), day[0]
    return None, None


class Reviews:
    """Index all files first. A partial date cannot bridge two distinct years."""

    def __init__(self):
        self.years = defaultdict(set)
        self.counts = defaultdict(int)
        self.ambiguous = set()

    def add(self, key, source):
        token, year = review_token(key)
        if not token:
            return
        if year:
            self.years[token].add(year)
        self.counts[source, token] += 1
        if self.counts[source, token] > 1 or len(self.years[token]) > 1:
            self.ambiguous.add(token)

    def group(self, key):
        token, year = review_token(key)
        if token and not year and token in self.ambiguous:
            return key, "月日存在多个候选，保留待核"
        if token and token not in self.ambiguous and len(self.years[token]) == 1:
            return token + (next(iter(self.years[token])),), (
                "同规格、正文和追评，月日唯一对应，原文缺年"
                if not year
                else "同规格、完整日期、正文和追评"
            )
        if key[2] and key[3]:
            return key, "规格、原日期与评价文本一致"
        return key, "原字段相同，信息不全需复核"


def image_key(url):
    """Keep object name, case and directory. No broad query or suffix stripping."""
    if not url:
        return ""
    u = urlsplit(url)
    if u.scheme != "https" or u.netloc != "img.alicdn.com" or u.query or u.fragment:
        return ""
    if not re.fullmatch(r"/[a-zA-Z0-9/_!.@=-]{1,480}", u.path) or ".." in u.path:
        return ""
    path = re.sub(
        r"(?i)(\.(?:jpg|jpeg|png|webp))(?:_q\d{1,3}\.jpg)?_\.webp$", r"\1", u.path
    )
    return path if re.search(r"(?i)\.(jpg|jpeg|png|webp|avif|gif)$", path) else ""


def fingerprint(im):
    if getattr(im, "is_animated", False):
        return None
    size = im.size
    small = im.convert("RGBA").resize((128, 128), Image.Resampling.LANCZOS)
    rgb = Image.alpha_composite(Image.new("RGBA", small.size, "white"), small).convert(
        "RGB"
    )
    return size, rgb


def similar(left, right):
    if not left or not right:
        return False
    (w, h), a = left
    (x, y), b = right
    if min(w, h, x, y) < 32 or abs((w * y) / (h * x) - 1) > 0.009:
        return False
    delta = ImageChops.difference(a, b)
    return (
        max(ImageStat.Stat(delta).mean) <= 3.0
        and max(
            high
            for low, high in delta.resize((16, 16), Image.Resampling.BOX).getextrema()
        )
        <= 12
    )


class Pictures:
    def __init__(self):
        self.by_url = defaultdict(list)
        self.by_position = defaultdict(list)
        self.canonical = {}
        self.size = 0

    def register(self, key, url, position, fp):
        if key not in self.canonical:
            self.size += 1
            if self.size > 2000:
                raise ValueError("Split large image sets into smaller batches")
            self.canonical[key] = key
            if url:
                self.by_url[key[:2] + (url,)].append((key, fp))
            if position:
                self.by_position[key[:2] + (position,)].append((key, fp))

    def group(self, key, url, position, fp):
        if key in self.canonical:
            group = self.canonical[key]
            return (
                group,
                "文件 SHA256 相同" if key == group else "已核对转码图的 SHA256 相同",
            )
        candidates = self.by_url.get(key[:2] + (url,), []) if url else []
        matched = [k for k, other in candidates if similar(fp, other)]
        if len(matched) == 1:
            self.canonical[key] = matched[0]
            return matched[0], "同一原图路径、宽高比与像素复核通过"
        nearby = self.by_position.get(key[:2] + (position,), []) if position else []
        if candidates:
            why = "原图路径相同，像素有差异或候选不唯一，待核"
        elif any(similar(fp, other) for _, other in nearby):
            why = "同位图像近似，缺少一致来源，待核"
        else:
            why = "无相同文件或已核同源图"
        self.register(key, url, position, fp)
        return key, why
