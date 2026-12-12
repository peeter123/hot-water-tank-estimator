"""Draw the integration's brand icon with the Python standard library only.

Usage: python scripts/brand.py [output-folder]

Writes icon.png (256 px) and icon@2x.png (512 px) into the integration's brand/ folder, or into the folder given as
the first argument. The icon is a white hot water tank on a deep orange tile. The tank has an outline, a white cold
lower part, a white drop in its upper part and two pipes leaving its bottom.

The geometry below, in a 256 by 256 grid of design units (y down), is the source of the icon; the PNG files are
generated from it. Shapes are rasterised with signed distance functions and one pixel of anti-aliasing.
"""

import math
from pathlib import Path
import struct
import sys
import zlib

DESIGN = 256.0
TILE_COLOUR = (0xD8, 0x43, 0x15)
LINE_WIDTH = 12.0

Point = tuple[float, float]
Segment = tuple[Point, Point]
Box = tuple[float, float, float, float, float]

TILE: Box = (
    128.0,
    128.0,
    128.0,
    128.0,
    56.0,
)  # centre x, centre y, half width, half height, radius
TANK: Box = (128.0, 119.0, 58.0, 72.0, 40.0)  # x 70..186, y 47..191 on its centre line
SPLIT_Y = 131.0  # below this line the inside of the tank is the white cold part
DROP_CENTRE: Point = (128.0, 101.0)
DROP_RADIUS = 19.0
DROP_APEX: Point = (128.0, 63.0)
PIPES: tuple[Segment, ...] = (
    ((106.0, 195.0), (106.0, 209.0)),
    ((106.0, 209.0), (86.0, 209.0)),
    ((150.0, 195.0), (150.0, 209.0)),
    ((150.0, 209.0), (170.0, 209.0)),
)

# The half angle at the apex has the sine radius over apex distance. Measured from the upward vertical at the
# centre, the tangent points lie at 90 degrees minus that angle on either side, so with y pointing down they are
# centre + radius * (+-cos(half angle), -sin(half angle)).
_HALF_ANGLE = math.asin(DROP_RADIUS / (DROP_CENTRE[1] - DROP_APEX[1]))
_TANGENT_DX = DROP_RADIUS * math.sin(math.pi / 2 - _HALF_ANGLE)
_TANGENT_DY = DROP_RADIUS * math.cos(math.pi / 2 - _HALF_ANGLE)
DROP_KITE: tuple[Point, ...] = (
    DROP_APEX,
    (DROP_CENTRE[0] + _TANGENT_DX, DROP_CENTRE[1] - _TANGENT_DY),
    DROP_CENTRE,
    (DROP_CENTRE[0] - _TANGENT_DX, DROP_CENTRE[1] - _TANGENT_DY),
)

SIGNATURE = b"\x89PNG\r\n\x1a\n"


def box_distance(px: float, py: float, box: Box) -> float:
    """Signed distance from a point to a filled rounded box."""
    cx, cy, hw, hh, r = box
    qx = abs(px - cx) - (hw - r)
    qy = abs(py - cy) - (hh - r)
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r


def outline_distance(px: float, py: float, box: Box, width: float) -> float:
    """Signed distance to the outline of a rounded box, stroked on its edge."""
    return abs(box_distance(px, py, box)) - width / 2


def cold_distance(px: float, py: float) -> float:
    """Signed distance to the part of the tank box below the split."""
    return max(box_distance(px, py, TANK), SPLIT_Y - py)


def capsule_distance(px: float, py: float, segment: Segment, width: float) -> float:
    """Signed distance to a line segment with round caps."""
    (ax, ay), (bx, by) = segment
    dx, dy = bx - ax, by - ay
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = min(max(t, 0.0), 1.0)
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy)) - width / 2


def polygon_distance(px: float, py: float, polygon: tuple[Point, ...]) -> float:
    """Exact signed distance to a simple polygon: edge distances, with the sign from a crossing count."""
    best = math.inf
    inside = False
    for (ax, ay), (bx, by) in zip(polygon, polygon[1:] + polygon[:1], strict=True):
        dx, dy = bx - ax, by - ay
        t = min(max(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0.0), 1.0)
        best = min(best, math.hypot(px - (ax + t * dx), py - (ay + t * dy)))
        if (ay > py) != (by > py) and px < ax + (py - ay) * dx / dy:
            inside = not inside
    return -best if inside else best


def drop_distance(px: float, py: float) -> float:
    """Signed distance to the drop: a circle joined to the tangent triangle from its apex.

    The kite (apex, tangent point, centre, tangent point) joined with the circle covers the same shape as the
    triangle (apex and the two tangent points) joined with the circle. The distance is exact outside the shape and
    only a bound inside it, which is all the one-pixel anti-aliasing needs.
    """
    cx, cy = DROP_CENTRE
    return min(
        math.hypot(px - cx, py - cy) - DROP_RADIUS, polygon_distance(px, py, DROP_KITE)
    )


def coverage(distance: float, size: int) -> float:
    """Pixel coverage from a signed distance in design units."""
    return min(max(0.5 - distance * size / DESIGN, 0.0), 1.0)


def pixel_colour(
    tile: float,
    outline: float,
    cold: float,
    drop: float,
    pipes: float,
    tile_colour: tuple[int, int, int] = TILE_COLOUR,
) -> tuple[int, int, int, int]:
    """Composite the shape coverages into one non-premultiplied RGBA pixel."""
    white = max(outline, cold, drop, pipes)
    r, g, b = (round(c + (255 - c) * white) for c in tile_colour)
    return (r, g, b, round(255 * tile))


def pixel(i: int, j: int, size: int) -> tuple[int, int, int, int]:
    """The RGBA pixel in column i, row j of a size by size icon."""
    px = (i + 0.5) * DESIGN / size
    py = (j + 0.5) * DESIGN / size
    return pixel_colour(
        tile=coverage(box_distance(px, py, TILE), size),
        outline=coverage(outline_distance(px, py, TANK, LINE_WIDTH), size),
        cold=coverage(cold_distance(px, py), size),
        drop=coverage(drop_distance(px, py), size),
        pipes=coverage(
            min(capsule_distance(px, py, s, LINE_WIDTH) for s in PIPES), size
        ),
    )


def draw(size: int) -> list[bytes]:
    """Draw the icon at size by size pixels; one bytes row of RGBA per scanline."""
    return [
        bytes(v for i in range(size) for v in pixel(i, j, size)) for j in range(size)
    ]


def _chunk(kind: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + kind
        + data
        + struct.pack(">I", zlib.crc32(kind + data))
    )


def png_bytes(width: int, height: int, rows: list[bytes]) -> bytes:
    """Encode 8-bit RGBA rows as a PNG file."""
    raw = b"".join(b"\x00" + row for row in rows)
    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        SIGNATURE
        + _chunk(b"IHDR", header)
        + _chunk(b"IDAT", zlib.compress(raw, 9))
        + _chunk(b"IEND", b"")
    )


def main() -> None:
    """Write icon.png and icon@2x.png."""
    root = Path(__file__).resolve().parents[1]
    folder = (
        Path(sys.argv[1])
        if len(sys.argv) > 1
        else root / "custom_components" / "hot_water_tank_estimator" / "brand"
    )
    folder.mkdir(parents=True, exist_ok=True)
    for name, size in (("icon.png", 256), ("icon@2x.png", 512)):
        data = png_bytes(size, size, draw(size))
        (folder / name).write_bytes(data)
        print(f"wrote {folder / name} ({size} x {size}, {len(data)} bytes)")


if __name__ == "__main__":
    main()
