// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The nutrients the Food tool counts, in the order in which a food of the table and a diary entry hold them: kcal,
 * then grams of protein, fat, saturated fat, carbohydrates, sugars and fibre, milligrams of sodium, grams of alcohol
 * and of water, milligrams of caffeine. A file of its own, so the diary's store need not load the table's search.
 */
export const N = { kcal: 0, protein: 1, fat: 2, sat: 3, carbs: 4, sugar: 5, fibre: 6, sodium: 7, alcohol: 8, water: 9, caffeine: 10 } as const;
export const N_COUNT = 11;
