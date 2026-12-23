"""Draws the weather, bedtime and click animations of Clawd that MyClawd doesn't have, following its make-your-own guide
(https://github.com/CodeChrisB/MyClawd/blob/main/clawd.md): 6 px blocks, 100 ms a frame, a see-through background, and scenes
that begin and end alike so they can follow each other.

    pip install pillow
    python scripts/draw-clawd.py            writes public/clawd/my-*/
    python scripts/draw-clawd.py sheets/    also writes a sheet of still frames for each, to check them by eye

The canvas is 32 px taller than MyClawd's, which leaves room above Clawd for an umbrella or a kite.
"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

W, H, G = 192, 96, 6
OX, OY = 16, 40            # the top left of the head
FLOOR = OY + 8 * G         # where the feet stand
OUT = Path(__file__).resolve().parent.parent / 'public' / 'clawd'

CORAL, SHADE, BLACK, WHITE = (212, 132, 90), (176, 100, 66), (0, 0, 0), (255, 255, 255)
RED, RED_D, BLUE, BLUE_D = (222, 62, 68), (166, 34, 46), (74, 128, 214), (48, 88, 160)
YELLOW, PINK, GREEN, DROP = (248, 206, 84), (244, 150, 178), (92, 186, 108), (150, 196, 244)
SNOW, SNOW_D, INK, WOOD, WOOD_D = (244, 248, 255), (190, 206, 232), (34, 32, 44), (150, 100, 62), (108, 68, 42)
CARROT, STEEL = (244, 140, 48), (176, 184, 200)


# Tools

def frame():
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def box(d, x, y, w, h, color):
    x, y, w, h = round(x), round(y), round(w), round(h)
    if w > 0 and h > 0:
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=color)


def disc(d, cx, cy, r, color):
    for y in range(-r, r + 1):
        w = round(math.sqrt(r * r + .5 - y * y)) if abs(y) <= r else 0
        box(d, round(cx) - w, round(cy) + y, 2 * w + 1, 1, color)


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def hop(t, n, height):
    """Height above the ground, t frames into a jump of n frames."""
    return round(4 * height * (t / n) * (1 - t / n)) if 0 <= t <= n else 0


# Clawd and what he wears

def clawd(d, dx=0, bob=0, look=(0, 0), eyes='open', mouth=None, right='rest', left='rest', walk=None, squash=0):
    """bob is up when negative. An arm rests, or goes up. squash presses the head down by some pixels."""
    x, y = OX + dx, OY + bob
    box(d, x, y + squash, 8 * G, 6 * G - squash, CORAL)
    for side, how in ((x - 2 * G, left), (x + 8 * G, right)):
        outer = side if side < x else side + G
        if how == 'up':
            box(d, side, y + 2 * G, 2 * G, G, CORAL)
            box(d, outer, y - 2, G, 2 * G + 2, CORAL)
        else:
            box(d, side, y + 2 * G + squash, 2 * G, 2 * G, CORAL)
    for col in (0, 2, 5, 7):
        lifted = walk is not None and (col in (0, 5)) == (walk % 2 == 0)
        box(d, x + col * G, y + 6 * G, G, G if lifted else 2 * G, CORAL)
    for ex in (x + G, x + 6 * G):
        ey = y + G + squash
        if eyes == 'shut':
            box(d, ex, ey + 3, G, 2, BLACK)
        elif eyes == 'happy':
            box(d, ex, ey + 2, 2, 2, BLACK), box(d, ex + 2, ey, 2, 2, BLACK), box(d, ex + 4, ey + 2, 2, 2, BLACK)
        elif eyes == 'dizzy':
            for a, b in ((0, 0), (4, 0), (2, 2), (0, 4), (4, 4)):
                box(d, ex + a, ey + b, 2, 2, BLACK)
        elif eyes != 'none':
            cover = 3 if eyes == 'half' else 0
            box(d, ex + look[0], ey + look[1] + cover, G, G - cover, BLACK)
    mx, my = x + 4 * G, y + 2 * G + 1 + squash
    if mouth == 'smile':
        box(d, mx - 5, my, 2, 2, BLACK), box(d, mx - 3, my + 2, 6, 2, BLACK), box(d, mx + 3, my, 2, 2, BLACK)
    elif mouth == 'open':
        box(d, mx - 3, my, 6, 6, BLACK), box(d, mx - 1, my + 4, 2, 2, RED)
    elif mouth == 'brr':
        for i in range(5):
            box(d, mx - 5 + i * 2, my + 1 + i % 2, 2, 2, BLACK)


def bobble_hat(d, dx=0, bob=0):
    x, y = OX + dx, OY + bob
    disc(d, x + 24, y - 14, 4, WHITE)
    box(d, x + 10, y - 11, 28, 4, BLUE), box(d, x + 5, y - 8, 38, 5, BLUE)
    for i in range(6):
        box(d, x + 8 + i * 6, y - 7, 3, 3, WHITE)
    box(d, x - 1, y - 3, 50, 6, BLUE_D)
    for i in range(12):
        box(d, x + 1 + i * 4, y - 3, 2, 6, BLUE)


def scarf(d, dx=0, bob=0, flap=0):
    x, y = OX + dx, OY + bob + 4 * G - 2
    box(d, x - 1, y, 50, 6, RED), box(d, x - 1, y + 4, 50, 2, RED_D)
    box(d, x + 34 + flap, y + 5, 7, 13, RED), box(d, x + 34 + flap, y + 9, 7, 2, WHITE), box(d, x + 34 + flap, y + 16, 7, 2, RED_D)


def umbrella(d, bob=0, open_=1.0, sway=0):
    """Held in the right hand, so the pole starts there."""
    hx, hand = OX + 9 * G + 2, OY + bob + 2
    top = hand - 34
    box(d, hx + 1, top - 3, 2, hand - top + 9, STEEL)
    box(d, hx - 3, hand + 5, 5, 2, WOOD_D), box(d, hx - 3, hand + 3, 2, 2, WOOD_D)
    half, tall = round(50 * open_), round(22 + (1 - open_) * 8)
    cx = hx + 2 - round(8 * open_) + sway
    for row in range(tall):
        w = round(half * math.sqrt(1 - ((tall - row - .5) / tall) ** 2)) if half > 6 else 4
        for x in range(-w, w):
            part = int((x / max(1, w) + 1) * 3)
            d.point((cx + x, top + row), RED if part % 2 else (238, 92, 92))
        box(d, cx - w, top + row, 1, 1, RED_D), box(d, cx + w - 1, top + row, 1, 1, RED_D)
    if open_ > .8:                     # the edge hangs in scallops between the ribs
        for i in range(6):
            sx = cx - half + round(i * half / 3)
            box(d, sx + 3, top + tall, round(half / 3) - 5, 2, RED if i % 2 else (238, 92, 92))
    return cx, top, half


def bounce(d, t, n, cx, top, half):
    """Drops that burst on the umbrella."""
    for i in range(7):
        age = (t * 2 + i * 5) % 8
        x = cx - half + 10 + (i * 37 + (t * 2 + i * 5) // 8 * 23 % (n * 2)) % (2 * half - 20)
        y = top + round(22 * (1 - math.sqrt(max(0, 1 - ((x - cx) / half) ** 2))))
        if age < 3:
            box(d, x - 1 - age, y - 2 - age, 2, 1, DROP), box(d, x + 1 + age, y - 2 - age, 2, 1, DROP)


def puddle(d, cx, w, age=None):
    box(d, cx - w // 2, FLOOR, w, 3, (92, 134, 190)), box(d, cx - w // 2 + 4, FLOOR, w // 2, 1, DROP)
    if age is not None and 0 <= age < 7:
        for i in range(-4, 5):
            if i:
                box(d, cx + i * (4 + age * 2), FLOOR - 3 - hop(age, 7, 16 - abs(i) * 2), 3, 3, DROP)


# Rain

def rain(t, n, bob=0, look=(1, -1), eyes='open', mouth=None, open_=1.0, splash=None, sway=0):
    img, d = frame()
    puddle(d, 42, 62, splash)
    clawd(d, bob=bob, look=look, eyes=eyes, mouth=mouth, right='up')
    shape = umbrella(d, max(bob, -5), open_, sway)        # any higher and it would leave the canvas
    if open_ == 1:
        bounce(d, t, n, *shape)
    return img


def rain_open():
    return [rain(i, 32, look=(1, -2), open_=(0.08, .08, .2, .5, .85, 1)[i]) for i in range(6)]


def rain_loop():
    return [rain(t, 32, eyes='shut' if t in (20, 21) else 'open', look=(1, -2) if 6 < t < 16 else (1, 0), sway=round(math.sin(t / 32 * 2 * math.pi))) for t in range(32)]


def rain_splash(jumps, height, n):
    out = []
    for t in range(n):
        step = t % (n // jumps)
        up = hop(step - 3, 7, height)
        out.append(rain(t, n, bob=-up + (1 if step in (2, 10) else 0), look=(0, 1), eyes='happy' if step > 4 else 'open', mouth='smile', splash=step - 10))
    return out


def thunder(t, n=40):
    scared = 8 <= t < 26
    jump = hop(t - 8, 5, 9)
    img, d = frame()
    shake = (t % 2) * 2 - 1 if scared and t > 13 else 0
    clawd(d, dx=shake, bob=-jump, look=(0, -2) if scared else (1, -1), mouth='brr' if scared else None, right='up', eyes='shut' if 14 < t < 22 else 'open')
    shape = umbrella(d, max(-jump, -5) + (5 if 14 <= t < 24 else 0))
    bounce(d, t, n, *shape)
    return img


# Snow

MAN = 146
BALLS = ((FLOOR - 9, 11), (FLOOR - 26, 9), (FLOOR - 40, 7))


def snowman(d, parts=9, hat=0, tilt=0, splat=0):
    for i, (y, r) in enumerate(BALLS):
        if parts > i:
            disc(d, MAN, y, r, SNOW_D), disc(d, MAN - 1, y - 1, r - 1, SNOW)
    if parts > 3:
        for ex in (-4, 2):
            box(d, MAN + ex, BALLS[2][0] - 3, 2, 2, INK)
        for by in (-4, 1):
            box(d, MAN - 1, BALLS[1][0] + by, 2, 2, INK)
    if parts > 4:
        box(d, MAN - 8, BALLS[2][0], 7, 2, CARROT), box(d, MAN - 10, BALLS[2][0], 2, 1, CARROT)
    if parts > 5:
        for side in (-1, 1):
            for i in range(9):
                box(d, MAN + side * (9 + i), BALLS[1][0] - 2 - i // 2 - (0 if i < 6 else i - 5), 1, 2, WOOD_D)
    if parts > 6:
        y = BALLS[2][0] - 8 - hat
        box(d, MAN - 9 + tilt, y, 18, 2, INK), box(d, MAN - 6 + tilt, y - 10, 12, 10, INK), box(d, MAN - 6 + tilt, y - 3, 12, 2, RED)
    if splat:
        for i in range(8):
            a = i / 8 * 2 * math.pi
            box(d, MAN - 6 + math.cos(a) * splat * 3, BALLS[2][0] + math.sin(a) * splat * 3, 2, 2, WHITE)


def snow(parts=9, dx=0, bob=0, ball=None, hat=0, tilt=0, splat=0, flap=0, breath=None, bare=False, **how):
    img, d = frame()
    snowman(d, parts, hat, tilt, splat)
    clawd(d, dx=dx, bob=bob, **how)
    if not bare:
        scarf(d, dx, bob, flap), bobble_hat(d, dx, bob)
    if ball:
        x, y, r = ball
        disc(d, x, y, r, SNOW_D), disc(d, x - 1, y - 1, max(1, r - 1), SNOW)
    if breath is not None and 0 <= breath < 8:
        for i in range(3):
            box(d, OX + dx + 52 + breath * 2 + i * 4, OY + 13 - breath - i % 2, 3, 2, WHITE)
    return img


def snow_build():
    """Rolls three snowballs, stacks them, and dresses the snowman."""
    out = [snow(0, look=(2, 1), mouth='smile')] * 4
    far = MAN - 11 - (OX + 10 * G)
    for i, (y, r) in enumerate(BALLS):
        reach = far + 11 - r
        steps = 14 - i * 2
        for k in range(steps):
            t = (k + 1) / steps
            size = round(3 + (r - 3) * t)
            dx = round(reach * t)
            out.append(snow(i, dx=dx, bob=k % 2, look=(2, 2), walk=k // 2, ball=(OX + 10 * G + dx + size, FLOOR - size + 2, size)))
        if i:                         # lifts it onto the others
            for k in range(5):
                t = ease((k + 1) / 5)
                out.append(snow(i, dx=reach, bob=-round(3 * t), look=(2, round(2 - 4 * t)), right='up' if k > 1 else 'rest',
                                ball=(MAN, FLOOR - r + 2 + (y - FLOOR + r - 2) * t, r)))
        if i < 2:
            back = 7 - i
            for k in range(back):
                out.append(snow(i + 1, dx=round(reach * (1 - (k + 1) / back)), look=(-2, 1), walk=k // 2))
    reach = far + 4
    for parts in (4, 5, 6, 7):
        for k in range(5):
            out.append(snow(parts, dx=reach, bob=-hop(k, 4, 3), look=(2, -1), right='up' if k in (1, 2) else 'rest', hat=(14, 7, 2, 0, 0)[k] if parts == 7 else 0))
    for k in range(12):
        out.append(snow(9, dx=round(reach * (1 - ease((k + 1) / 12))), look=(-2, 0), walk=k // 2))
    return out + [snow(mouth='smile', eyes='happy')] * 6


def snow_loop():
    return [snow(dx=(t % 2) if 8 < t < 20 else 0, mouth='brr' if 8 < t < 20 else 'smile', look=(2, 0), eyes='shut' if t in (26, 27) else 'open',
                 breath=t - 21, flap=1 if t % 12 < 6 else 0) for t in range(40)]


def snow_wave():
    """Clawd waves, and the snowman lifts his hat."""
    out = []
    for t in range(40):
        lift = round(8 * ease((t - 14) / 4) * (1 - ease((t - 24) / 4)))
        out.append(snow(look=(2, 0), mouth='smile', right='up' if 4 <= t < 30 and (t // 3) % 2 else 'rest', hat=lift, tilt=1 if lift else 0, flap=1 if t % 12 < 6 else 0))
    return out


def snow_throw():
    out = []
    x0, y0, x1, y1 = OX + 10 * G, OY + 4, MAN - 9, BALLS[2][0]
    for t in range(30):
        fly = (t - 9) / 6
        ball = (OX + 10 * G - 3, OY + 24 - min(t, 6) * 4, 4) if t < 9 else (x0 + (x1 - x0) * fly, y0 + (y1 - y0) * fly - 14 * 4 * fly * (1 - fly), 4) if t < 15 else None
        hit = t - 15
        out.append(snow(look=(2, 0), right='up' if 5 < t < 11 else 'rest', ball=ball, splat=hit + 1 if 0 <= hit < 5 else 0, tilt=3 if 0 <= hit < 9 else 0, hat=hop(hit, 6, 6),
                        eyes='happy' if hit >= 0 else 'open', mouth='smile', bob=-hop(hit - 1, 4, 5) - hop(hit - 6, 4, 5)))
    return out


def cold(t):
    img, d = frame()
    shiver = 4 < t < 24
    clawd(d, dx=t % 2 if shiver else 0, look=(0, 0), mouth='brr' if shiver else 'smile', eyes='shut' if t in (30, 31) else 'open')
    scarf(d, t % 2 if shiver else 0, flap=1 if t % 12 < 6 else 0), bobble_hat(d, t % 2 if shiver else 0)
    puff = t - 25
    if 0 <= puff < 9:
        for i in range(3):
            box(d, OX + 52 + puff * 2 + i * 4, OY + 13 - puff - i % 2, 3, 2, WHITE)
    return img


# Wind, sun and fog

def kite(t, n, loop=False):
    a = t / n * 2 * math.pi
    kx, ky = 142 + 12 * math.sin(a), 22 + 7 * math.sin(2 * a)
    if loop:                          # one big circle
        b = ease((t - 4) / 20) * 2 * math.pi
        kx, ky = 142 + 24 * math.sin(b), 22 + 20 * (1 - math.cos(b)) + 0 * a
    img, d = frame()
    pull = 1 if math.sin(a) > .3 else 0
    clawd(d, dx=pull, look=(2, -2), mouth='smile', eyes='happy' if loop and 8 < t < 26 else 'shut' if t == 20 and not loop else 'open', right='up')
    hx, hy = OX + 10 * G - 3 + pull, OY - 2
    for i in range(41):               # the string sags a little
        s = i / 40
        box(d, hx + (kx - hx) * s, hy + (ky + 8 - hy) * s + 14 * s * (1 - s), 1, 1, WHITE)
    for row in range(-11, 13):
        w = round((11 - abs(row)) * .8) if row <= 0 else round((12 - row) * .75)
        box(d, kx - w, ky + row, w, 1, RED if row < 0 else YELLOW), box(d, kx, ky + row, w + 1, 1, YELLOW if row < 0 else RED)
    for i in range(4):
        tx = kx + 3 * math.sin(2 * a + i * 1.4) - i
        box(d, tx - 3, ky + 14 + i * 5, 2, 3, BLUE), box(d, tx + 1, ky + 14 + i * 5, 2, 3, BLUE), box(d, tx - 1, ky + 15 + i * 5, 2, 1, WHITE)
    return img


def sunny(t, scoops=2, lick=None):
    img, d = frame()
    lick = (10 <= t < 14 or 18 <= t < 22) if lick is None else lick
    clawd(d, bob=0, eyes='none', mouth='open' if lick else 'smile', right='rest')
    x, y = OX, OY + G - 1
    for lx in (x + 4, x + 27):
        box(d, lx, y, 16, 9, INK), box(d, lx + 2, y + 1, 4, 2, (96, 104, 136))
        box(d, lx + 1 + (t - 24) * 2, y + 3, 2, 4, WHITE) if 24 <= t < 31 else None
    box(d, x + 20, y + 1, 7, 2, INK), box(d, x, y + 1, 4, 2, INK), box(d, x + 43, y + 1, 5, 2, INK)
    ix, iy = OX + 64 - (6 if lick else 0), OY + 20 - (6 if lick else 0)
    for i in range(9):                # ice cream
        box(d, ix - 5 + i // 2, iy + i, 11 - i // 2 * 2, 1, (226, 170, 98) if i % 3 else (190, 130, 70))
    for i in range(scoops):
        disc(d, ix, iy - 5 - i * 7, 6 if i == 0 else 5, (PINK, (255, 244, 214), (150, 214, 170), (196, 150, 104), YELLOW)[i])
    box(d, ix - 3, iy - 8, 2, 2, WHITE), box(d, ix - 1, iy - 5 - scoops * 7, 3, 3, RED)
    return img


def sunny_click():
    """More and more scoops, eaten from the top."""
    return [sunny(0, (2, 3, 4, 5, 5, 4, 3, 2)[t // 4], lick=16 <= t < 28 and t % 4 < 2) for t in range(32)]


def fog(t, n=40, bright=0):
    img, d = frame()
    swing = round(3 * math.sin(t / n * 2 * math.pi))
    x, y = OX + 10 * G + 5 + swing, OY + 22
    for py in range(-32, 33):         # the glow is a pattern of dots, as a GIF has no half see-through pixels. The dots stay put while the lantern swings
        for px in range(-32, 33):
            far = math.hypot(px, py)
            if (x + px + y + py) % 2 == 0 and far < 11 + bright + (t // 5) % 2 or (x + px) % 2 == 0 and (y + py) % 2 == 0 and far < 17 + bright + (t // 5) % 2:
                box(d, x + px, y + 9 + py, 1, 1, (255, 226, 130))
    clawd(d, look=(2, 0) if t < 24 or bright else (-1, 0), eyes='happy' if bright > 6 else 'shut' if t in (22, 23) else 'open', mouth='smile' if bright else None)
    box(d, OX + 10 * G - 2, OY + 14, 9, 2, INK), box(d, x - 1, OY + 15, 2, 5, INK)
    box(d, x - 5, y - 2, 11, 3, INK), box(d, x - 4, y + 1, 9, 13, (255, 218, 96)), box(d, x - 1, y + 5, 3, 7, (255, 246, 200)), box(d, x - 5, y + 14, 11, 3, INK)
    return img


def fog_click():
    return [fog(t, 28, round(12 * math.sin(t / 27 * math.pi))) for t in range(28)]


# Bed

def bed(t, n=48, eyes='shut', look=(0, 0), breath=None):
    img, d = frame()
    rise = round(1.5 + 1.5 * math.sin(t / n * 2 * math.pi * 2)) if breath is None else breath
    box(d, 2, 36, 7, 52, WOOD_D), box(d, 3, 37, 5, 50, WOOD)
    box(d, 152, 54, 6, 34, WOOD_D), box(d, 153, 55, 4, 32, WOOD)
    box(d, 8, 76, 145, 6, WOOD_D), box(d, 9, 77, 143, 4, WOOD)
    box(d, 9, 68, 143, 8, (226, 230, 242))
    box(d, 11, 54, 64, 15, (206, 214, 234)), box(d, 13, 53, 60, 13, WHITE)          # pillow
    y = 36
    box(d, 20, y, 48, 30, CORAL)
    for ex in (26, 56):
        if eyes == 'shut':
            box(d, ex, y + 14, G, 2, BLACK)
        else:
            cover = 3 if eyes == 'half' else 0
            box(d, ex + look[0], y + 11 + look[1] + cover, G, G - cover, BLACK)
    box(d, 41, y + 20, 6, 2, BLACK)
    # The nightcap hangs over to the left, with a bobble at its tip.
    box(d, 17, y - 2, 54, 7, WHITE)
    for i in range(12):
        box(d, 21 + i, y - 2 - i, 46 - i * 3, 1, BLUE_D if (i // 3) % 2 else BLUE)
    for i in range(10):
        box(d, 24 - i, y - 12 + i, 12 - i // 2, 3, BLUE if i % 4 < 2 else BLUE_D)
    disc(d, 14, y + 1, 4, WHITE)
    # The blanket is higher over the tummy, and goes up and down.
    for x in range(14, 152):
        hump = round((10 + rise) * math.sin(min(1, max(0, (x - 40) / 105)) * math.pi)) if x > 40 else 0
        top = 61 - hump
        d.line([x, top, x, 74], fill=((104, 84, 168) if ((x - 14) // 12 + 0) % 2 else (124, 102, 192)))
        d.line([x, top, x, top + 3], fill=(214, 204, 244))
    box(d, 24, 58, 9, 7, CORAL), box(d, 56, 58, 9, 7, CORAL)                         # hands on the blanket
    if eyes == 'shut':
        for k in range(3):
            age = ((t + k * 16) % 48) / 48
            zx, zy, s = round(76 + age * 24), round(40 - age * 34), 1 + (age > .3) + (age > .65)
            if zy > 0 and age < .92:
                box(d, zx, zy, 4 * s, s, DROP), box(d, zx + 2 * s, zy + s, s, s, DROP), box(d, zx + s, zy + 2 * s, s, s, DROP), box(d, zx, zy + 3 * s, 4 * s, s, DROP)
    return img


def bed_stir():
    """Opens an eye to see who's there, and goes back to sleep."""
    plan = [('half', (0, 0))] * 4 + [('open', (0, 0))] * 5 + [('open', (2, 0))] * 6 + [('open', (-2, 0))] * 6 + [('half', (0, 0))] * 6
    return [bed(t, eyes=e, look=l, breath=1) for t, (e, l) in enumerate(plan)]


def bed_enter():
    """Too tired to keep both eyes open."""
    plan = ['open'] * 6 + ['half'] * 5 + ['shut'] * 3 + ['open'] * 5 + ['half'] * 7
    return [bed(t, eyes=e, breath=1) for t, e in enumerate(plan)]


# Clicks

def heart(d, x, y, color=PINK):
    for row, (a, w) in enumerate(((1, 2), (0, 7), (0, 7), (1, 5), (2, 3), (3, 1))):
        box(d, x + a, y + row, w, 1, color)
    box(d, x + 4, y, 2, 1, color)


def poke(warm=False):
    out = []
    for t in range(24):
        img, d = frame()
        squash = (0, 4, 8, 5, 0)[t] if t < 5 else 0
        up = hop(t - 4, 7, 14) + hop(t - 12, 5, 6)
        clawd(d, bob=-up, squash=squash, eyes='happy', mouth='smile', right='up' if up > 3 else 'rest', left='up' if up > 3 else 'rest')
        if warm:
            scarf(d, 0, squash - up), bobble_hat(d, 0, squash - up)
        for i, x in enumerate((8, 40, 66)):
            age = t - 6 - i * 3
            if 0 <= age < 12:
                heart(d, x + round(2 * math.sin(age)), 34 - age * 2, PINK if i % 2 else RED)
        out.append(img)
    return out


def dizzy():
    out = []
    for t in range(36):
        img, d = frame()
        clawd(d, dx=round(3 * math.sin(t / 12 * 2 * math.pi)), eyes='dizzy' if t < 32 else 'shut', mouth='brr')
        for i in range(4):
            a = (t / 12 + i / 4) * 2 * math.pi
            if t < 32:
                x, y = OX + 24 + math.cos(a) * 28, OY - 10 + math.sin(a) * 5
                box(d, x - 1, y - 3, 3, 7, YELLOW), box(d, x - 3, y - 1, 7, 3, YELLOW)
        out.append(img)
    return out


def somersault():
    """A jump with a full turn, in quarter turns so the pixels stay square."""
    out = []
    for t in range(22):
        img, d = frame()
        up = hop(t - 3, 12, 16)
        clawd(d, squash=3 if t in (1, 2, 16) else 0, eyes='happy', mouth='smile')
        turn = 0 if t < 6 or t >= 14 else (t - 6) // 2 % 4
        body = img.crop((0, OY - 12, 80, OY + 68 - 12))
        body = body.transpose({1: Image.Transpose.ROTATE_270, 2: Image.Transpose.ROTATE_180, 3: Image.Transpose.ROTATE_90}[turn]) if turn else body
        img, _ = frame()
        img.paste(body, (0, OY - 12 - up))
        out.append(img)
    return out


# Saving

def save(frames, path):
    """A see-through GIF with one palette for all frames. The last colour in it means see-through."""
    key = (255, 0, 255)
    flat = [Image.alpha_composite(Image.new('RGBA', f.size, key + (255,)), f).convert('RGB') for f in frames]
    strip = Image.new('RGB', (W, H * len(flat)))
    for i, f in enumerate(flat):
        strip.paste(f, (0, i * H))
    colors = strip.quantize(colors=255, method=Image.Quantize.MEDIANCUT).getpalette()[:765]
    palette = Image.new('P', (1, 1))
    palette.putpalette(colors + [0] * (765 - len(colors)) + list(key))
    out = []
    for f, rgb in zip(frames, flat):
        p = rgb.quantize(palette=palette, dither=Image.Dither.NONE)
        p.paste(255, mask=f.getchannel('A').point(lambda a: 255 if a == 0 else 0))
        out.append(p)
    path.parent.mkdir(parents=True, exist_ok=True)
    out[0].save(path, save_all=True, append_images=out[1:], duration=100, disposal=2, transparency=255, optimize=False, loop=0)


SETS = {
    'my-rain': {'enter': rain_open(), 'loop': rain_loop(), 'loop-2': rain_splash(3, 6, 42), 'click': rain_splash(1, 10, 22)},
    'my-thunder': {'loop': [thunder(t) for t in range(40)]},
    'my-snow': {'enter': snow_build(), 'loop': snow_loop(), 'loop-2': snow_wave(), 'click': snow_throw()},
    'my-cold': {'loop': [cold(t) for t in range(40)], 'click': poke(warm=True)},
    'my-kite': {'loop': [kite(t, 40) for t in range(40)], 'click': [kite(t, 28, True) for t in range(28)]},
    'my-sunny': {'loop': [sunny(t) for t in range(40)], 'click': sunny_click()},
    'my-fog': {'loop': [fog(t) for t in range(40)], 'click': fog_click()},
    'my-bed': {'enter': bed_enter(), 'loop': [bed(t) for t in range(48)], 'click': bed_stir()},
    'my-click': {'poke': poke(), 'dizzy': dizzy(), 'somersault': somersault()},
}

if __name__ == '__main__':
    for name, clips in SETS.items():
        for clip, frames in clips.items():
            save(frames, OUT / name / f'{clip}.gif')
            print(f'{name}/{clip}', len(frames) * 100)
            if len(sys.argv) > 1:
                saved = Image.open(OUT / name / f'{clip}.gif')
                shown = []
                for i in range(10):
                    saved.seek(round(i * (saved.n_frames - 1) / 9))
                    shown.append(saved.convert('RGBA'))
                sheet = Image.new('RGBA', (5 * W, 2 * H), (120, 170, 205, 255))
                for i, f in enumerate(shown):
                    sheet.alpha_composite(f, (i % 5 * W, i // 5 * H))
                Path(sys.argv[1]).mkdir(parents=True, exist_ok=True)
                sheet.convert('RGB').save(Path(sys.argv[1]) / f'{name}-{clip}.png')
        # For people who ask for less motion: a still picture of the scene, and one of what a click does.
        if 'loop' in clips:
            clips['loop'][0].save(OUT / name / 'still.png')
        for clip in ('click', 'poke'):
            if clip in clips:
                clips[clip][len(clips[clip]) // 2].save(OUT / name / f'{clip}.png')
