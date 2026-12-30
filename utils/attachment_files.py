"""Works out what an uploaded file really is, from its contents and not just its name."""

import io
import zipfile
from pathlib import PurePosixPath
from typing import Optional

from PIL import Image, ImageOps

MAX_BYTES = 20 * 1024 * 1024
THUMBNAIL_PIXELS = 320

_PHOTOS = {"JPEG": ("image/jpeg", ".jpg"), "PNG": ("image/png", ".png"), "WEBP": ("image/webp", ".webp")}
_OOXML = {
    ".docx": ("word/", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ".xlsx": ("xl/", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
}
_OLD_OFFICE = {".doc": "application/msword", ".xls": "application/vnd.ms-excel"}


class FileRefused(Exception):
    """The file can't be kept; the message says why."""


def _is_ooxml(data: bytes, folder: str) -> bool:
    try:
        names = zipfile.ZipFile(io.BytesIO(data)).namelist()
    except (zipfile.BadZipFile, ValueError, OSError):
        return False
    return "[Content_Types].xml" in names and any(n.startswith(folder) for n in names)


def _thumbnail(image: Image.Image) -> bytes:
    image.draft("RGB", (THUMBNAIL_PIXELS * 2, THUMBNAIL_PIXELS * 2))  # quick, low-memory read of a big JPEG
    image = ImageOps.exif_transpose(image)
    image.thumbnail((THUMBNAIL_PIXELS, THUMBNAIL_PIXELS))
    if image.mode != "RGB":
        rgba = image.convert("RGBA")
        image = Image.new("RGB", rgba.size, "white")
        image.paste(rgba, mask=rgba.getchannel("A"))
    out = io.BytesIO()
    image.save(out, "JPEG", quality=75)
    return out.getvalue()


def clean_name(name: Optional[str]) -> str:
    base = PurePosixPath((name or "").replace("\\", "/")).name
    base = "".join(c for c in base if c.isprintable()).strip()
    if len(base) > 120:
        suffix = PurePosixPath(base).suffix[:10]
        base = base[: 120 - len(suffix)] + suffix
    return base or "file"


def inspect_file(name: Optional[str], data: bytes) -> tuple[str, str, Optional[bytes]]:
    """The file's name, type and thumbnail (photos only). Raises FileRefused if it can't be kept."""
    name = clean_name(name)
    if not data:
        raise FileRefused(f"{name} is empty.")
    if len(data) > MAX_BYTES:
        raise FileRefused(f"{name} is bigger than {MAX_BYTES // (1024 * 1024)} MB.")
    suffix = PurePosixPath(name).suffix.lower()
    if data.startswith(b"%PDF-"):
        return name if suffix == ".pdf" else f"{name}.pdf", "application/pdf", None
    if suffix in _OOXML and _is_ooxml(data, _OOXML[suffix][0]):
        return name, _OOXML[suffix][1], None
    if suffix in _OLD_OFFICE and data.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return name, _OLD_OFFICE[suffix], None
    try:
        image = Image.open(io.BytesIO(data), formats=list(_PHOTOS))
        content_type, extension = _PHOTOS[image.format or ""]
        thumbnail = _thumbnail(image)
    except Exception as e:  # Pillow raises many kinds of error for a damaged or oversized picture
        raise FileRefused(f"{name} can't be added. Use a photo (JPEG or PNG), PDF, Word or Excel file.") from e
    if suffix not in (".jpg", ".jpeg", ".png", ".webp"):
        name += extension
    return name, content_type, thumbnail
