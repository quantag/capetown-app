// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';

/**
 * A made-up agreement of two pages, for the public page of the tool: something to sign, to fill in and to turn. It is
 * written here, in the browser, when somebody asks for the example; the people and the garden in it do not exist.
 */
export const EXAMPLE_NAME = 'Garden plot agreement.pdf';
export async function examplePdf(): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create(), plain = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle('Garden plot agreement'); doc.setCreator('GateCape'); doc.setProducer('GateCape');
  const ink = rgb(0.1, 0.1, 0.12), soft = rgb(0.42, 0.45, 0.5), W = 595.28, H = 841.89, L = 64;
  const first = doc.addPage([W, H]);
  let y = H - 86;
  const line = (page: typeof first, t: string, size = 11.5, font = plain, colour = ink, gap = 19) => { page.drawText(t, { x: L, y, size, font, color: colour }); y -= gap; };
  line(first, 'Garden plot agreement', 22, bold, ink, 34);
  line(first, 'Riverside Allotments, plot 14', 12, plain, soft, 30);
  for (const t of [
    'This agreement is made between the Riverside Allotments Society (the Society)',
    'and the member named below (the Member).', '',
    '1.  The Society lets plot 14, about 120 square metres, to the Member for one season,',
    '     from 1 March to 31 October.',
    '2.  The Member pays 85 for the season, due by 15 March.',
    '3.  The Member keeps the plot tidy, the path beside it clear, and takes green waste',
    '     to the shared compost.',
    '4.  Water from the shared tap is for watering cans, not for hoses left running.',
    '5.  A shed up to 4 square metres may stay on the plot. Anything larger needs',
    '     the Society\u2019s written word.',
    '6.  Either side may end this agreement with four weeks\u2019 notice.',
  ]) line(first, t);
  y -= 16;
  line(first, 'The Member', 12.5, bold, ink, 26);
  const field = (page: typeof first, label: string, x: number, w: number) => { page.drawText(label, { x, y: y + 16, size: 9.5, font: plain, color: soft }); page.drawLine({ start: { x, y }, end: { x: x + w, y }, thickness: 0.8, color: soft }); };
  y -= 18; field(first, 'Full name', L, 250); field(first, 'Telephone', L + 280, 187); y -= 46;
  field(first, 'Address', L, 467); y -= 40;
  for (const [t, x] of [['I have read the rules of the Society', L], ['I would like a key to the tool shed', L + 250]] as const) { first.drawRectangle({ x, y: y - 2, width: 13, height: 13, borderColor: ink, borderWidth: 0.9 }); first.drawText(t, { x: x + 21, y, size: 11, font: plain, color: ink }); }
  y -= 78;
  field(first, 'Date', L, 150); field(first, 'Signature of the Member', L + 190, 277);
  first.drawText('Page 1 of 2', { x: W / 2 - 24, y: 40, size: 9, font: plain, color: soft });

  const second = doc.addPage([W, H]);
  y = H - 86;
  line(second, 'Plan of the plot', 18, bold, ink, 30);
  line(second, 'Mark where the shed and the water butt are to stand.', 11.5, plain, soft, 28);
  const x0 = L, y0 = y - 330, w = 467, h = 330;
  second.drawRectangle({ x: x0, y: y0, width: w, height: h, borderColor: ink, borderWidth: 1.2 });
  for (let i = 1; i < 6; i++) second.drawLine({ start: { x: x0 + (w / 6) * i, y: y0 }, end: { x: x0 + (w / 6) * i, y: y0 + h }, thickness: 0.4, color: rgb(0.8, 0.82, 0.85) });
  for (let i = 1; i < 4; i++) second.drawLine({ start: { x: x0, y: y0 + (h / 4) * i }, end: { x: x0 + w, y: y0 + (h / 4) * i }, thickness: 0.4, color: rgb(0.8, 0.82, 0.85) });
  second.drawText('Path', { x: x0 + w / 2 - 12, y: y0 - 16, size: 10, font: plain, color: soft });
  second.drawText('Hedge', { x: x0 + w / 2 - 16, y: y0 + h + 7, size: 10, font: plain, color: soft });
  second.drawText('Plot 13', { x: x0 - 44, y: y0 + h / 2, size: 10, font: plain, color: soft });
  second.drawText('Tap', { x: x0 + w + 8, y: y0 + 12, size: 10, font: plain, color: soft });
  second.drawCircle({ x: x0 + w + 4, y: y0 + 6, size: 3, color: soft });
  y = y0 - 70;
  field(second, 'For the Society', L, 220); field(second, 'Date', L + 260, 150);
  second.drawText('Page 2 of 2', { x: W / 2 - 24, y: 40, size: 9, font: plain, color: soft });
  return await doc.save() as Uint8Array<ArrayBuffer>;
}
