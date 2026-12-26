// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Takes the place of apps/web/src/lib/messageSound.ts: the terminal's bell.
import { hooks } from '../env';

export const messageSoundOn = () => true;
export const setMessageSound = (_on: boolean) => {};
export const messageSound = () => hooks.bell();
