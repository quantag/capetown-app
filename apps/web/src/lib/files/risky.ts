// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

const RISKY = /\.(exe|msi|bat|cmd|com|scr|pif|js|jse|vbs|vbe|wsf|ps1|jar|apk|app|dmg|pkg|iso|img|lnk|html?|svg|xhtml|hta|docm|xlsm|pptm|dotm|reg|sh|msix|appx|cpl|chm|url|desktop|command|xll|xlsb|xlam|vhdx?|deb|rpm)$/i;
/** Whether a file of this name can run a program or open a page. Dots and blanks at the end count for nothing on Windows. */
export const canRun = (name: string): boolean => RISKY.test(name.replace(/[.\s]+$/, ''));
export const RUNS = 'A file of this kind can run a program or open a page when you open it. Save it only if you know the sender and expected it.';
