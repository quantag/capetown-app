// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The languages of the translator (Apps, Tools) and the files each one needs. Plain data: the build reads it too.
 *
 * The files are Mozilla's own language models, the ones Firefox translates pages with (MPL 2.0, see NOTICE). There is
 * one for each direction between English and another language, so a text from German to Ukrainian goes through
 * English. `vite.translate.ts` fetches them when the site is built and compares every file with the sum written here;
 * a device gets them from our own site only, under the sum as their name.
 *
 * Another language: its two directions below, taken from db/models.json at SOURCE (releaseStatus "Release"), its name
 * in LANGS and its voice in voice.ts. One language is about 50 MB more on the server.
 */
export const SOURCE = 'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/';

/** The program that runs the models (Bergamot, MPL 2.0), from its npm package. The folder's name changes with the version: browsers keep it for good. */
export const ENGINE = {
  dir: '/assets/translator-0.4.9/',
  start: 'translator-worker.js',
  files: {
    'translator-worker.js': '90257af9ee0758983501bdce77ca7ec168cd7360d4689298c20a81b0251d6b62',
    'bergamot-translator-worker.js': '748b2418418a2ffc6e70721aeb10098d8e6fb589ea156b91f4ae8bc3490d8f7a',
    'bergamot-translator-worker.wasm': '95a2b58dd6773bf1b3f345d71f9149928b9f75f4ec9c9064c0b3e42c298671b2',
  } as Record<string, string>,
};

/** The six languages of Offra, by their own order in the lists here: alphabetical. */
export const LANGS = { en: 'English', fr: 'French', de: 'German', it: 'Italian', es: 'Spanish', uk: 'Ukrainian' } as const;
export type Lang = keyof typeof LANGS;
export const isLang = (x: unknown): x is Lang => typeof x === 'string' && Object.hasOwn(LANGS, x);

export interface PackFile { from: string; bytes: number; sha256: string }
export type Pair = `${Lang}-${Lang}`;
/** Of each direction: the model, the short list of likely words, the vocabulary. Packed with gzip. */
export const PACKS: Partial<Record<Pair, readonly [PackFile, PackFile, PackFile]>> = {
  'de-en': [
    { from: 'models/de-en/retrain_hr2_WZOW24i4QJmIib61LeHfwg/exported/model.deen.intgemm.alphas.bin.gz', bytes: 22403755, sha256: '38b245bcfc23f6d61fd98a187436ea1320a38f41896df411b103df3e83f51681' },
    { from: 'models/de-en/retrain_hr2_WZOW24i4QJmIib61LeHfwg/exported/lex.50.50.deen.s2t.bin.gz', bytes: 2626658, sha256: '231e9caf62e0e867775d5f4c1f4cfae21e37c70d9bf2bd628fa468aeeb2ba869' },
    { from: 'models/de-en/retrain_hr2_WZOW24i4QJmIib61LeHfwg/exported/vocab.deen.spm.gz', bytes: 413879, sha256: '88dcd7fdbf20dc60837ce837244d0d55b20f7079f2cbd2ba8e63530632028310' },
  ],
  'en-de': [
    { from: 'models/en-de/retrain_hr_fix_names_SCgGhxUPQ2WAECHLRtzrMg/exported/model.ende.intgemm.alphas.bin.gz', bytes: 22992073, sha256: 'e3a74458faba3ab2752ed8355c5e3979f13395279c8fc1bd3f54a3c2316e4975' },
    { from: 'models/en-de/retrain_hr_fix_names_SCgGhxUPQ2WAECHLRtzrMg/exported/lex.50.50.ende.s2t.bin.gz', bytes: 2314750, sha256: '0370d79cda6fed5dfa8f9b2a0009459bd2766893825bb5b8b5114169d18da6c4' },
    { from: 'models/en-de/retrain_hr_fix_names_SCgGhxUPQ2WAECHLRtzrMg/exported/vocab.ende.spm.gz', bytes: 413879, sha256: '3b2ddbfac73f994f151a8994447d6b3d41ab0d3435da56f79c233f34d03e45c2' },
  ],
  'es-en': [
    { from: 'models/es-en/retrain_hr_HbNjJ60BTwmVTbhfFxuduA/exported/model.esen.intgemm.alphas.bin.gz', bytes: 23288494, sha256: '54247f1e057180bca1d404dfd5c12836f65bc96cef7af98e59e55acb8bd093b1' },
    { from: 'models/es-en/retrain_hr_HbNjJ60BTwmVTbhfFxuduA/exported/lex.50.50.esen.s2t.bin.gz', bytes: 2543246, sha256: '3d7856bfa3b12804bdc80f12fd828fd9062c462113ab73fbf87c5c3b68420813' },
    { from: 'models/es-en/retrain_hr_HbNjJ60BTwmVTbhfFxuduA/exported/vocab.esen.spm.gz', bytes: 409312, sha256: '1658b529b8858cf2e1e8cef2c4e2d69654d77b5f714ac52205864b336dfeb3ee' },
  ],
  'en-es': [
    { from: 'models/en-es/retrain_hr_fix_names_CUAEXUHoQum_cFqh-ZAryw/exported/model.enes.intgemm.alphas.bin.gz', bytes: 22698792, sha256: 'fe4025fde24a4d5f80533cfb7acd53d0eb7f194dfc2d8f427f0d4563cfb6ac06' },
    { from: 'models/en-es/retrain_hr_fix_names_CUAEXUHoQum_cFqh-ZAryw/exported/lex.50.50.enes.s2t.bin.gz', bytes: 2265250, sha256: '37a067966f28ff0ba430fddb7412bc5b07afa2cd2fd5a46d9ad74045a1a06380' },
    { from: 'models/en-es/retrain_hr_fix_names_CUAEXUHoQum_cFqh-ZAryw/exported/vocab.enes.spm.gz', bytes: 409312, sha256: 'ae2760c04bc6eb5362b16e5c2f145c376bb04bac421c33ba3c0766805e6f03b3' },
  ],
  'fr-en': [
    { from: 'models/fr-en/retrain_hr_EFgIftH_RrCyzl5gjemVNg/exported/model.fren.intgemm.alphas.bin.gz', bytes: 23175075, sha256: '06b1eeedd3944260d00a393d12ec7192490c5b7c930b97212faf4d5f5c90a2ee' },
    { from: 'models/fr-en/retrain_hr_EFgIftH_RrCyzl5gjemVNg/exported/lex.50.50.fren.s2t.bin.gz', bytes: 2649934, sha256: '395aa7767220e1bcfc085f2b2787ff98005d0075e55451f1e0832885e3d9642a' },
    { from: 'models/fr-en/retrain_hr_EFgIftH_RrCyzl5gjemVNg/exported/vocab.fren.spm.gz', bytes: 409706, sha256: '8d15b219ffd32327b4cabf0d94a05a4fecb8923a4f386badbcbe5e86ede453a7' },
  ],
  'en-fr': [
    { from: 'models/en-fr/retrain_hr_NLIxDbE1TBGyOTI-zwZagw/exported/model.enfr.intgemm.alphas.bin.gz', bytes: 23045432, sha256: '22cdaf3dc9a1da6e5818b5576737182467f3cd97e6fd6f94e4273eb7b56d1e3f' },
    { from: 'models/en-fr/retrain_hr_NLIxDbE1TBGyOTI-zwZagw/exported/lex.50.50.enfr.s2t.bin.gz', bytes: 2297334, sha256: '055987f0b585b61c4914fb4469e2392fda0b25d3f7784275974f920e7b631997' },
    { from: 'models/en-fr/retrain_hr_NLIxDbE1TBGyOTI-zwZagw/exported/vocab.enfr.spm.gz', bytes: 409706, sha256: '5dcadaad8191fb4eb7677bce07098a20221dec95976a4db796f3a17cc82b4541' },
  ],
  'it-en': [
    { from: 'models/it-en/retrain_hr_d1nPDwVeSD6t-HdtWA4xNg/exported/model.iten.intgemm.alphas.bin.gz', bytes: 23301774, sha256: '0bc7221c2730723ac4477e8aa1d1d5bd0b9c3450cb8d006a6f86fe5da9129c27' },
    { from: 'models/it-en/retrain_hr_d1nPDwVeSD6t-HdtWA4xNg/exported/lex.50.50.iten.s2t.bin.gz', bytes: 2532929, sha256: '504877085b31edfa3d31a1918a9a42c20fcbf85ff018caf46c54641db5538e62' },
    { from: 'models/it-en/retrain_hr_d1nPDwVeSD6t-HdtWA4xNg/exported/vocab.iten.spm.gz', bytes: 407598, sha256: 'df05fae498f519a828eb388cd08ec1b7205a8bcaf2405a5feb9f5e30c49a0977' },
  ],
  'en-it': [
    { from: 'models/en-it/retrain_hr_fix_names_GPSr_u8PSmC9fOx1ZDCHoA/exported/model.enit.intgemm.alphas.bin.gz', bytes: 23892889, sha256: 'cfff470e9f29e27132723589a8bc985648f92773410e5f6fc43293d9e19f97f1' },
    { from: 'models/en-it/retrain_hr_fix_names_GPSr_u8PSmC9fOx1ZDCHoA/exported/lex.50.50.enit.s2t.bin.gz', bytes: 2209348, sha256: 'cd7ef06c0b872c15286a9796f105eb62693f14665490546ac70ce1c6c8f16d47' },
    { from: 'models/en-it/retrain_hr_fix_names_GPSr_u8PSmC9fOx1ZDCHoA/exported/vocab.enit.spm.gz', bytes: 407598, sha256: '8f99a6f493bf7e1a03fbba19928d7dc7bf9a1b7938238467f3e80a58c0d50485' },
  ],
  'uk-en': [
    { from: 'models/uk-en/spring-2024_WEPBsc-zQWSDn34b5KFscw/exported/model.uken.intgemm.alphas.bin.gz', bytes: 12677432, sha256: '7cbdd1d664b22e757320ba47f79c7f658d3a581383e1f73868fce83b3fcad3d1' },
    { from: 'models/uk-en/spring-2024_WEPBsc-zQWSDn34b5KFscw/exported/lex.50.50.uken.s2t.bin.gz', bytes: 1790588, sha256: '86af22d2c43268f87fc5b5ba32485d25defceba5ed38195b27e6c25c44c07ab9' },
    { from: 'models/uk-en/spring-2024_WEPBsc-zQWSDn34b5KFscw/exported/vocab.uken.spm.gz', bytes: 415266, sha256: '7dbbba94effd24a118ade251686c0cea991217c29123362b36f56ea5f2de6362' },
  ],
  'en-uk': [
    { from: 'models/en-uk/docmt-vocab_a2OVwdI-Sg-SBZ_0Joqb0w/exported/model.enuk.intgemm.alphas.bin.gz', bytes: 22864374, sha256: 'a832a434ce97764c285dd9f7c193d0c283b80a61bf93fbafdcb8a6bd02273e12' },
    { from: 'models/en-uk/docmt-vocab_a2OVwdI-Sg-SBZ_0Joqb0w/exported/lex.50.50.enuk.s2t.bin.gz', bytes: 1564122, sha256: '0c368488f43c5165c341b5112a02e42a1fabcc7bd0103d56262da025a9b3196f' },
    { from: 'models/en-uk/docmt-vocab_a2OVwdI-Sg-SBZ_0Joqb0w/exported/vocab.enuk.spm.gz', bytes: 436850, sha256: '3e8e291d2c09f9ef98bace26e8092269807bbdad69f367d9a11b5c7c2cc009bb' },
  ],
};

export const packUrl = (f: PackFile) => `/translate/${f.sha256.slice(0, 32)}.bin`;
export const packBytes = (p: Pair) => PACKS[p]!.reduce((n, f) => n + f.bytes, 0);
/** The packs a translation needs, in the order they are used: one with English on either side, else two. */
export function route(from: Lang, to: Lang): Pair[] {
  if (from === to) return [];
  return from === 'en' || to === 'en' ? [`${from}-${to}`] : [`${from}-en`, `en-${to}`];
}
