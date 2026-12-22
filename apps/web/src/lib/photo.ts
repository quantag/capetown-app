// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** Crops the centre square of a photo and scales it to 192 px JPEG (about 10 KB) as a data URL. Done on the device. */
export async function squarePhoto(file: File): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('Could not read this image.');
  });
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  canvas.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 192, 192);
  bmp.close();
  return canvas.toDataURL('image/jpeg', 0.82);
}
