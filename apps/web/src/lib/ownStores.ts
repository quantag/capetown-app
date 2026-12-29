// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What the engine keeps in step between a person's own devices for the apps: the Vault, the calendar, the
 * settings of the tools and the files of chats that go to the Disk. Nothing of an app is in the first download, so the engine does not import these stores:
 * it fetches this one file after the start (engine.stores()), in the background, and every use waits for it.
 * The terminal client puts its own stand-ins in the place of the three stores (apps/terminal/vite.config.ts goes
 * by the paths below, so keep them as they are).
 */
export * as vault from './vault/store';
export { outgoingTools, receiveTools, toolsQuestion } from './tools/sync';
export { docsChanged, toolsChanged } from './tools/changed';
export { faceMarksClear } from './vault/facelog';
export { calendarEvents, calendarQuestion, forgetCalendar, loadCalendar, onCalendar, outgoingCalendar, receiveCalendar } from './calendar/store';
export * as diskChats from './disk/chats';
export { reminders } from './calendar/dates';
