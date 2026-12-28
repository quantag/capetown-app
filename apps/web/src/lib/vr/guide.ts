// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How to start with VR chat, step by step, for each thing a person may have. Shown in the window (ui/VrChat.tsx), in
 * the messenger and on gatecape.com, and written into the public page for search engines (vite.config.ts). Plain data.
 * Microsoft's names, files and addresses were looked up on 2026-12-28.
 */
export const KINECT_URL = 'https://github.com/quantag/capetown-app/releases/download/kinect/GateCape-Kinect.zip';
export interface Step { text: string; link?: { name: string; href: string } }
export interface Guide { id: 'screen' | 'depth' | 'headset' | 'kinect2' | 'kinect1'; title: string; steps: Step[]; note?: string }

const PROGRAM: Step = { text: 'Download our small program GateCape Kinect, unpack it and start GateCapeKinect.exe. It is not signed, so Windows may show "Windows protected your PC": choose More info, then Run anyway. Its window names the Kinect it found.', link: { name: 'Download GateCape Kinect', href: KINECT_URL } };
const SHOW: Step = { text: 'On the same computer open VR chat in Chrome, Edge or the GateCape program, sign in and enter the room of a chat. Press the button "How the others see you" and choose Kinect. If the browser asks whether the site may reach programs or devices on this computer, allow it.' };
const STAND: Step = { text: 'Stand two to three metres in front of the Kinect. The others now see you in 3D; your room is not sent.' };

export const VR_GUIDE: Guide[] = [
  { id: 'screen', title: 'With only a phone or a computer', steps: [
    { text: 'Press Look around alone to see the room, or sign in and choose a chat to meet its people.' },
    { text: 'Drag to look around. Walk with W A S D or the arrows, on a phone with the round stick.' },
    { text: 'To meet somebody, you both enter the room of the same chat. "Tell the chat that I am here" sends them a message with the link.' },
  ] },
  { id: 'depth', title: 'See depth without a headset (3D view)', steps: [
    { text: 'In the room press 3D view. The screen shows two pictures side by side, one for each eye. Hold a phone sideways.' },
    { text: 'Relaxed eyes: look through the screen, as if at something far behind it, until a third dot stands between the two dots. The picture under it has depth. If it does not work, make the pictures smaller with the slider.' },
    { text: 'Crossed eyes: choose Crossed eyes and look at a fingertip half way to the screen until the third dot appears.' },
    { text: 'A cardboard viewer works too, with Relaxed eyes.' },
  ], note: 'Take a break when your eyes get tired.' },
  { id: 'headset', title: 'With a VR headset', steps: [
    { text: 'Open gatecape.app in the browser of the headset itself, for example on a Meta Quest, and sign in.' },
    { text: 'Go to Apps, VR, VR chat, enter the room of a chat and press Enter VR.' },
    { text: 'The left stick walks, the right one turns. "In my room", where the headset offers it, puts the people into your own room.' },
  ] },
  { id: 'kinect2', title: 'Kinect v2 (Xbox One): others see you in 3D', steps: [
    { text: 'You need a computer with Windows 10 or 11 (64-bit), a USB 3 port, and the Kinect adapter for Windows with its power supply.' },
    { text: 'With the Kinect unplugged, install "Kinect for Windows Runtime 2.0" from Microsoft. Then connect the power and plug the Kinect into the USB 3 port. The first time it may disconnect and come back for about a minute.', link: { name: 'Kinect for Windows Runtime 2.0 at Microsoft', href: 'https://www.microsoft.com/en-us/download/details.aspx?id=44559' } },
    PROGRAM, SHOW, STAND,
  ] },
  { id: 'kinect1', title: 'Kinect v1 (Xbox 360): others see you in 3D', steps: [
    { text: 'You need a computer with Windows 10 or 11 (64-bit) and the Kinect power supply with a USB plug. Power from USB alone is not enough, even if the light is on.' },
    { text: 'With the Kinect unplugged, install "Kinect for Windows SDK 1.8" from Microsoft; it holds the driver. Then connect the power and plug the Kinect into a USB port.', link: { name: 'Kinect for Windows SDK 1.8 at Microsoft', href: 'https://www.microsoft.com/en-us/download/details.aspx?id=40278' } },
    PROGRAM, SHOW, STAND,
  ], note: 'Microsoft made this driver for Windows 7 and 8. If Windows 11 does not recognise the Kinect, people report that the setting Memory integrity (Windows Security, Device security, Core isolation) blocks it. Switching that off weakens the protection of the computer, so decide for yourself.' },
];
