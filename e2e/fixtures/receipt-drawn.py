# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
#
# Draws the receipts that e2e/food.mjs shows to the reader, as photos of paper lying a little askew. The restaurant
# and the shop are made up:  python3 e2e/fixtures/receipt-drawn.py
import os, random
from PIL import Image, ImageDraw, ImageFilter, ImageFont
random.seed(11)
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'

def photo(name, rows, angle, turn=0):
    f = ImageFont.truetype(FONT, 30)
    w, h = 760, 60 + 44 * len(rows)
    paper = Image.new('RGB', (w, h), (243, 240, 233))
    d = ImageDraw.Draw(paper)
    for i, (left, right) in enumerate(rows):
        d.text((40, 30 + i * 44), left, font=f, fill=(70, 68, 72))
        d.text((w - 40 - d.textlength(right, font=f), 30 + i * 44), right, font=f, fill=(70, 68, 72))
    table = Image.new('RGB', (w + 260, h + 260), (122, 88, 60))
    t = ImageDraw.Draw(table)
    for y in range(0, h + 260, 9):
        c = random.randint(-12, 12)
        t.line((0, y, w + 260, y + random.randint(-6, 6)), fill=(122 + c, 88 + c, 60 + c), width=6)
    sheet = Image.new('RGBA', table.size)
    sheet.paste(paper, (130, 130))
    sheet = sheet.rotate(angle, resample=Image.BICUBIC)
    table.paste(sheet, (0, 0), sheet)
    im = table.filter(ImageFilter.GaussianBlur(1.1)).rotate(turn, expand=True)
    im.save(os.path.join(HERE, name), quality=80)

photo('receipt-meal.jpg', [
    ('Gasthaus Zur Linde', ''), ('Musterweg 1, 12345 Musterstadt', ''), ('Tisch 7', 'Bon 0412'), ('14.03.2024 12:34', ''), ('', ''),
    ('ANZ ARTIKEL', 'EUR'), ('2 Cappuccino', '7,80'), ('1 Schnitzel', '14,90'), ('1 Pommes', '4,50'), ('  ohne Salz', ''),
    ('1 Pils 0,5l', '4,90'), ('1 Apfelkuchen', '3,80'), ('SUMME', '35,90'), ('MwSt 19%', '2,31'), ('Bar', '40,00'), ('Rückgeld', '4,10')], 4)
photo('receipt-shop.jpg', [
    ('СУПЕРМАРКЕТ', ''), ('Чек № 1234', ''), ('2 X 45.90', ''), ('Молоко 2,5%', '91.80 А'), ('Хліб пшеничний', '32.50 А'),
    ('0.512 X 189.00', ''), ('Сир твердий', '96.77 А'), ('Банани', '40.10 А'), ('Пакет', '5.00 А'), ('СУМА', '266.17'), ('26.12.2026 19:02', '')], -3, 90)
