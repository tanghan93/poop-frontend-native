import math
import os
import struct
import zlib

SIZE = 81


def clamp(v, lo=0, hi=255):
    return max(lo, min(hi, int(v)))


def mix(c1, c2, t):
    return (
        clamp(c1[0] + (c2[0] - c1[0]) * t),
        clamp(c1[1] + (c2[1] - c1[1]) * t),
        clamp(c1[2] + (c2[2] - c1[2]) * t),
        clamp(c1[3] + (c2[3] - c1[3]) * t),
    )


def blend(dst, src):
    sr, sg, sb, sa = src
    dr, dg, db, da = dst
    sa_f = sa / 255.0
    da_f = da / 255.0
    out_a = sa_f + da_f * (1 - sa_f)
    if out_a <= 0:
        return 0, 0, 0, 0
    out_r = (sr * sa_f + dr * da_f * (1 - sa_f)) / out_a
    out_g = (sg * sa_f + dg * da_f * (1 - sa_f)) / out_a
    out_b = (sb * sa_f + db * da_f * (1 - sa_f)) / out_a
    return clamp(out_r), clamp(out_g), clamp(out_b), clamp(out_a * 255)


def set_px(canvas, x, y, color):
    if 0 <= x < SIZE and 0 <= y < SIZE:
        canvas[y][x] = blend(canvas[y][x], color)


def draw_circle(canvas, cx, cy, r, color):
    x0 = max(0, int(cx - r - 1))
    x1 = min(SIZE - 1, int(cx + r + 1))
    y0 = max(0, int(cy - r - 1))
    y1 = min(SIZE - 1, int(cy + r + 1))
    rr = r * r
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            dx = x - cx
            dy = y - cy
            if dx * dx + dy * dy <= rr:
                set_px(canvas, x, y, color)


def draw_round_rect(canvas, x0, y0, x1, y1, rad, color):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            cx = x
            cy = y
            nx = 0
            ny = 0
            if cx < x0 + rad:
                nx = x0 + rad - cx
            elif cx > x1 - rad:
                nx = cx - (x1 - rad)
            if cy < y0 + rad:
                ny = y0 + rad - cy
            elif cy > y1 - rad:
                ny = cy - (y1 - rad)
            if nx * nx + ny * ny <= rad * rad:
                set_px(canvas, x, y, color)


def area(x1, y1, x2, y2, x3, y3):
    return (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2))


def draw_triangle(canvas, p1, p2, p3, color):
    x0 = max(0, min(p1[0], p2[0], p3[0]))
    x1 = min(SIZE - 1, max(p1[0], p2[0], p3[0]))
    y0 = max(0, min(p1[1], p2[1], p3[1]))
    y1 = min(SIZE - 1, max(p1[1], p2[1], p3[1]))
    a = area(*p1, *p2, *p3)
    if a == 0:
        return
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            w1 = area(x, y, *p2, *p3)
            w2 = area(*p1, x, y, *p3)
            w3 = area(*p1, *p2, x, y)
            if (w1 >= 0 and w2 >= 0 and w3 >= 0 and a > 0) or (w1 <= 0 and w2 <= 0 and w3 <= 0 and a < 0):
                set_px(canvas, x, y, color)


def make_base(active):
    if active:
        top = (255, 194, 99, 255)
        bottom = (255, 132, 44, 255)
    else:
        top = (212, 225, 246, 255)
        bottom = (149, 172, 208, 255)
    canvas = [[(0, 0, 0, 0) for _ in range(SIZE)] for _ in range(SIZE)]
    cx = SIZE // 2
    cy = SIZE // 2 + 1
    radius = SIZE // 2 - 2
    for y in range(SIZE):
        for x in range(SIZE):
            dx = x - cx
            dy = y - cy
            dist = math.sqrt(dx * dx + dy * dy)
            if dist <= radius:
                t = y / (SIZE - 1)
                base = mix(top, bottom, t)
                edge_shadow = clamp((dist / radius) * 46)
                c = (clamp(base[0] - edge_shadow), clamp(base[1] - edge_shadow), clamp(base[2] - edge_shadow), 255)
                canvas[y][x] = c
    draw_circle(canvas, cx - 12, cy - 16, 14, (255, 255, 255, 75))
    draw_circle(canvas, cx, cy + 23, 22, (0, 0, 0, 22))
    return canvas


def draw_home(canvas, active):
    fg = (255, 138, 44, 255) if active else (120, 134, 158, 255)
    fill = (255, 244, 230, 255) if active else (236, 241, 247, 255)
    draw_round_rect(canvas, 16, 18, 64, 62, 10, fg)
    draw_round_rect(canvas, 20, 27, 60, 58, 7, fill)
    draw_round_rect(canvas, 24, 14, 30, 25, 3, fg)
    draw_round_rect(canvas, 50, 14, 56, 25, 3, fg)
    draw_round_rect(canvas, 26, 33, 34, 40, 2, fg)
    draw_round_rect(canvas, 38, 33, 46, 40, 2, fg)
    draw_round_rect(canvas, 50, 33, 58, 40, 2, fg)
    draw_round_rect(canvas, 26, 45, 34, 52, 2, fg)
    draw_round_rect(canvas, 38, 45, 46, 52, 2, fg)


def draw_add(canvas, active):
    fg = (255, 255, 255, 255) if active else (247, 251, 255, 255)
    draw_round_rect(canvas, 35, 20, 45, 60, 5, fg)
    draw_round_rect(canvas, 20, 35, 60, 45, 5, fg)


def draw_profile(canvas, active):
    fg = (255, 138, 44, 255) if active else (120, 134, 158, 255)
    fill = (255, 244, 230, 255) if active else (236, 241, 247, 255)
    draw_circle(canvas, 40, 28, 12, fg)
    draw_circle(canvas, 40, 28, 8, fill)
    draw_round_rect(canvas, 18, 43, 62, 66, 11, fg)
    draw_round_rect(canvas, 22, 47, 58, 64, 8, fill)


def draw_social(canvas, active):
    fg = (255, 255, 255, 255) if active else (247, 251, 255, 255)
    draw_round_rect(canvas, 16, 23, 52, 47, 10, fg)
    draw_triangle(canvas, (30, 47), (36, 47), (28, 54), fg)
    draw_round_rect(canvas, 30, 35, 64, 59, 10, fg)
    draw_triangle(canvas, (50, 59), (56, 59), (60, 66), fg)


def encode_png(canvas):
    raw = bytearray()
    for row in canvas:
        raw.append(0)
        for r, g, b, a in row:
            raw.extend([r, g, b, a])
    compressed = zlib.compress(bytes(raw), 9)

    def chunk(tag, data):
        head = struct.pack("!I", len(data)) + tag + data
        crc = struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        return head + crc

    png = bytearray(b"\x89PNG\r\n\x1a\n")
    ihdr = struct.pack("!IIBBBBB", SIZE, SIZE, 8, 6, 0, 0, 0)
    png.extend(chunk(b"IHDR", ihdr))
    png.extend(chunk(b"IDAT", compressed))
    png.extend(chunk(b"IEND", b""))
    return bytes(png)


def make_icon(draw_fn, active, with_base=True):
    canvas = make_base(active) if with_base else [[(0, 0, 0, 0) for _ in range(SIZE)] for _ in range(SIZE)]
    draw_fn(canvas, active)
    return encode_png(canvas)


def main():
    os.makedirs("images", exist_ok=True)
    files = [
        ("home.png", draw_home, False, False),
        ("home_active.png", draw_home, True, False),
        ("add.png", draw_add, False, True),
        ("add_active.png", draw_add, True, True),
        ("social.png", draw_social, False, True),
        ("social_active.png", draw_social, True, True),
        ("profile.png", draw_profile, False, False),
        ("profile_active.png", draw_profile, True, False),
    ]
    for filename, draw_fn, active, with_base in files:
        data = make_icon(draw_fn, active, with_base)
        path = os.path.join("images", filename)
        with open(path, "wb") as f:
            f.write(data)
        print(f"Generated {filename}")


if __name__ == "__main__":
    main()
