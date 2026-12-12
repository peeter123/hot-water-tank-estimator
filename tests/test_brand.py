"""Tests of the brand images and of the script that draws them."""

import ast
import importlib.util
from pathlib import Path
import struct
import sys
from types import ModuleType
import zlib

import pytest

ROOT = Path(__file__).parent.parent
BRAND = ROOT / "custom_components" / "hot_water_tank_estimator" / "brand"
TILE_RGBA = (0xD8, 0x43, 0x15, 255)
WHITE_RGBA = (255, 255, 255, 255)


def load_script() -> ModuleType:
    """Import `scripts/brand.py` by path (`scripts/` is not a package)."""
    spec = importlib.util.spec_from_file_location(
        "hwte_brand_script", ROOT / "scripts" / "brand.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


brand = load_script()


def test_script_imports_only_the_standard_library() -> None:
    """The script draws with the standard library alone."""
    tree = ast.parse((ROOT / "scripts" / "brand.py").read_text(encoding="utf-8"))
    names = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            names.add(node.module.split(".")[0])
    assert names
    assert names <= set(sys.stdlib_module_names)


def read_png(data: bytes) -> tuple[int, int, int, list[bytes]]:
    """Decode a PNG as the writer produces it: width, height, colour type and the RGBA rows."""
    if data[:8] != brand.SIGNATURE:
        raise ValueError("bad signature")
    pos = 8
    header = None
    idat = b""
    ended = False
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos : pos + 4])
        kind = data[pos + 4 : pos + 8]
        body = data[pos + 8 : pos + 8 + length]
        (crc,) = struct.unpack(">I", data[pos + 8 + length : pos + 12 + length])
        if crc != zlib.crc32(kind + body):
            raise ValueError(f"bad CRC in {kind!r}")
        pos += 12 + length
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat += body
        elif kind == b"IEND":
            ended = True
    if header is None or not ended:
        raise ValueError("missing IHDR or IEND")
    width, height, depth, colour, _compression, _filter, interlace = header
    if depth != 8 or colour != 6 or interlace != 0:
        raise ValueError("unsupported image format")
    raw = zlib.decompress(idat)
    stride = width * 4 + 1
    if len(raw) != stride * height:
        raise ValueError("bad data length")
    rows = []
    for j in range(height):
        line = raw[j * stride : (j + 1) * stride]
        if line[0] != 0:
            raise ValueError("unsupported filter type")
        rows.append(line[1:])
    return width, height, colour, rows


def pixel_at(rows: list[bytes], x: int, y: int) -> tuple[int, ...]:
    """Return the RGBA tuple of the pixel at x, y."""
    return tuple(rows[y][x * 4 : x * 4 + 4])


def probe(rows: list[bytes], size: int, x: float, y: float) -> tuple[int, ...]:
    """Return the pixel at a point given in design units."""
    return pixel_at(rows, int(x * size / 256), int(y * size / 256))


class TestBrandFiles:
    """The icon files of the brand folder."""

    def test_only_the_two_icons(self):
        """The folder holds the icon and its 2x variant and nothing else."""
        assert sorted(p.name for p in BRAND.iterdir()) == ["icon.png", "icon@2x.png"]

    @pytest.mark.parametrize(
        ("name", "size"), [("icon.png", 256), ("icon@2x.png", 512)]
    )
    def test_pixels(self, name: str, size: int):
        """Each icon is a valid RGBA image with the expected pixels."""
        width, height, colour, rows = read_png((BRAND / name).read_bytes())
        assert (width, height, colour) == (size, size, 6)
        assert probe(rows, size, 0, 0)[3] == 0
        assert probe(rows, size, 128, 20) == TILE_RGBA
        assert probe(rows, size, 90, 100) == TILE_RGBA
        assert probe(rows, size, 128, 101) == WHITE_RGBA
        assert probe(rows, size, 128, 160) == WHITE_RGBA
        assert probe(rows, size, 128, 205) == TILE_RGBA

    def test_committed_icon_matches_the_script(self):
        """The committed icon equals the script drawing, within one level."""
        _w, _h, _c, committed = read_png((BRAND / "icon.png").read_bytes())
        drawn = brand.draw(256)
        for j, (a, b) in enumerate(zip(committed, drawn, strict=True)):
            worst = max(abs(x - y) for x, y in zip(a, b, strict=True))
            assert worst <= 1, f"row {j} differs by {worst}"


class TestCoverage:
    """The anti-aliasing coverage of a pixel from its distance to an edge."""

    def test_half_at_the_edge(self):
        """A pixel centred on the edge is half covered."""
        assert brand.coverage(0.0, 256) == 0.5

    def test_clamps(self):
        """Coverage is clamped between 0 and 1 far outside and far inside the shape."""
        assert brand.coverage(100.0, 256) == 0.0
        assert brand.coverage(-100.0, 256) == 1.0

    def test_distance_scales_with_size(self):
        """The same distance covers less of a pixel in a larger image."""
        assert brand.coverage(0.25, 256) == 0.25
        assert brand.coverage(0.25, 512) == 0.0


class TestPixelColour:
    """The colour of a pixel from the coverage of each shape."""

    def colour(self, **kwargs: float) -> tuple[int, int, int, int]:
        """Return the pixel colour with every shape uncovered except those given."""
        shapes = {"tile": 0.0, "outline": 0.0, "cold": 0.0, "drop": 0.0, "pipes": 0.0}
        shapes.update(kwargs)
        return brand.pixel_colour(**shapes)

    def test_white_over_the_tile(self):
        """A fully covered shape is white on the opaque tile."""
        assert self.colour(tile=1.0, drop=1.0) == WHITE_RGBA
        assert self.colour(tile=1.0) == TILE_RGBA

    def test_alpha_comes_from_the_tile_alone(self):
        """Only the tile coverage sets the alpha channel."""
        assert self.colour(tile=0.0, outline=1.0, pipes=1.0)[3] == 0
        assert self.colour(tile=0.5)[3] == 128


class TestDrop:
    """The distance to the drop shape."""

    def test_inside_at_the_centre(self):
        """The distance is negative at the centre of the drop."""
        assert brand.drop_distance(*brand.DROP_CENTRE) < 0

    def test_outside_above_the_apex(self):
        """The distance is positive just above the apex, which the shape reaches exactly."""
        apex_x, apex_y = brand.DROP_APEX
        assert brand.drop_distance(apex_x, apex_y - 1.0) == pytest.approx(1.0)
        assert brand.drop_distance(apex_x, apex_y + 1.0) < 0


class TestPngRoundTrip:
    """Writing and reading back a PNG."""

    def test_round_trip(self):
        """A PNG written by the script decodes to the same size and rows."""
        rows = [bytes(range(12)), bytes(range(100, 112))]
        data = brand.png_bytes(3, 2, rows)
        assert read_png(data) == (3, 2, 6, rows)

    def test_corrupt_crc_is_rejected(self):
        """A PNG with a corrupt chunk checksum is rejected."""
        data = bytearray(brand.png_bytes(1, 1, [bytes(4)]))
        data[-1] ^= 0xFF
        with pytest.raises(ValueError, match="bad CRC"):
            read_png(bytes(data))
