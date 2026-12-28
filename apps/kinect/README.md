# GateCape Kinect

A small Windows program that lets a Kinect show you as a figure in three dimensions in GateCape's VR chat. It reads
both Kinects and finds by itself which one is plugged in:

- the Kinect for Xbox One (the second Kinect, also sold as "Kinect for Windows v2"),
- the Kinect for Xbox 360 (the first Kinect, also sold as "Kinect for Windows").

A browser cannot read a Kinect. This program reads it with Microsoft's own driver and hands each picture to the
VR chat page that is open on the same computer. From there it travels like the rest of the room: as a video of
the room's call, encrypted end to end.

## What you need

Windows 10 or 11, 64-bit, and for your Kinect:

- Kinect for Xbox One: its adapter for Windows (power supply and USB 3 cable), a USB 3 port, and
  "Kinect for Windows Runtime 2.0" from Microsoft, installed once. It is the driver.
- Kinect for Xbox 360: its power supply with the USB plug (the sensor's own orange plug fits no computer), any
  USB port, and "Kinect for Windows SDK 1.8" from Microsoft, installed once. It holds the driver.

With both plugged in, the Kinect for Xbox One is used: its picture is finer.

## How to use it

1. Start `GateCapeKinect.exe`. Its window says whether it sees the Kinect.
2. Open GateCape (in Chrome or Edge, or the GateCape program), go to Apps, VR, VR chat, and enter a room.
3. Press the figure button, "How the others see you", and choose Kinect. The first time, the browser asks whether
   the site may reach programs on this computer: allow it.
4. Stand so that the Kinect sees you; about two metres away it sees you whole.

The window of this program shows exactly what is sent while VR chat is watching, and "Stop sending" ends it.

## Rules the program keeps

- It listens on this computer only (address 127.0.0.1, port 47370). Nothing from the network can reach it.
- It answers one site, `https://gatecape.app`. A browser tells truthfully which site a page belongs to, and every
  other site is turned away before it gets anything. (`--origin https://your.server` adds the address of a
  GateCape server of your own.)
- One page at a time, and nothing is worked out or sent while no page is watching.
- Only people leave the program: the Kinect itself tells which points belong to a person, and everything else,
  the room behind you, is black before the picture is handed over.
- It reads nothing from the page except that it is still there, keeps nothing, and reaches nothing on the internet.

## What is handed over

Described in `apps/web/src/lib/vr/depth.ts` (HELPER): for each picture the distances of the depth camera's
points (512 x 424 with the Kinect for Xbox One, 640 x 480 with the Kinect for Xbox 360), their colours, which way is up and how high the sensor is over the floor. With the last two
the figure stands on the floor of the room at its true height, however the Kinect is tilted.

## Build

    dotnet build apps/kinect -c Release

on any system with the .NET SDK; the program itself runs on Windows only (.NET Framework 4.8, which Windows has).
Microsoft's library `Microsoft.Kinect.dll` is not handed out: on the person's computer it comes with Microsoft's
driver. The two Kinects have two libraries of that one name. The second Kinect's is used for compiling
(`src/Sensor.cs`); the first Kinect's is loaded when the program runs and called by the names of its parts
(`src/Sensor1.cs`), because a program can be compiled against one of the two only.

`GateCapeKinect.exe --play <file>` hands over recorded pictures in place of a sensor, with no window; the tests
use it (`node e2e/fixtures/kinect-helper.mjs <file>` writes such a file). `--record <file>` writes such a file from
the sensor that is plugged in: 30 pictures, with no window.

## Not tried yet

Neither reader has run with a real Kinect: none was at hand. The second Kinect's reader (`src/Sensor.cs`) is
written against Microsoft's library and compiles. The first Kinect's reader (`src/Sensor1.cs`) could not even be
compiled against Microsoft's library, which is not offered as a package; it was tried with a stand-in that has the
shape Microsoft's documentation describes. Where the real library differs, the window says which part is missing.
The way to the page (`src/Wire.cs`) and everything after it were tried with recorded pictures of both sizes.
