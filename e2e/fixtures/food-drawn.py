# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
#
# Draws e2e/fixtures/food-drawn.jpg, the picture of a burger that e2e/food.mjs shows to the dish model.
# It is drawn here from shapes, so that the test needs nobody else's photo:  python3 e2e/fixtures/food-drawn.py
import random, sys
from PIL import Image, ImageDraw, ImageFilter
random.seed(7)
W = H = 768
im = Image.new('RGB', (W, H), (236, 228, 214))
d = ImageDraw.Draw(im)
d.ellipse((40, 520, 728, 740), fill=(250, 250, 248))                       # the plate
d.ellipse((110, 500, 658, 690), fill=(196, 128, 52))                       # bottom bun
d.rectangle((110, 520, 658, 600), fill=(196, 128, 52))
d.rounded_rectangle((90, 440, 678, 540), 46, fill=(84, 48, 26))            # patty
for _ in range(900):
    x, y = random.randint(100, 668), random.randint(446, 534); d.point((x, y), fill=(60 + random.randint(0, 50), 34, 18))
d.polygon([(80, 430), (688, 430), (640, 500), (560, 452), (470, 506), (384, 452), (290, 506), (200, 452), (130, 500)], fill=(250, 190, 40))  # cheese
d.rounded_rectangle((96, 384, 672, 436), 24, fill=(206, 44, 34))           # tomato
for x in range(70, 700, 42):
    d.ellipse((x - 34, 350 + random.randint(-8, 8), x + 40, 410 + random.randint(-6, 10)), fill=(96 + random.randint(0, 40), 170 + random.randint(0, 30), 56))  # lettuce
d.pieslice((84, 90, 684, 640), 180, 360, fill=(214, 140, 56))              # top bun
d.pieslice((120, 110, 600, 560), 190, 300, fill=(228, 160, 76))
for _ in range(70):
    x, y = random.randint(150, 620), random.randint(130, 340)
    if ((x - 384) / 300) ** 2 + ((y - 365) / 275) ** 2 < 0.86:
        d.ellipse((x, y, x + 13, y + 7), fill=(250, 236, 200))             # sesame
im = im.filter(ImageFilter.GaussianBlur(1.6))
im.save(sys.argv[1] if len(sys.argv) > 1 else 'e2e/fixtures/food-drawn.jpg', quality=88)
