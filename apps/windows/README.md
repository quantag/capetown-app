# CapeTown for Windows

A small Windows program that shows CapeTown in its own window and keeps it running in the notification
area by the clock. It is built for the Microsoft Store.

## What it does

- Opens the CapeTown site in a window of its own (Microsoft Edge WebView2, a part of Windows 10 and 11).
- Closing the window does not quit: the icon stays by the clock. Click it to open the window again;
  right-click for the menu (Open CapeTown, Start with Windows, Reload, Quit CapeTown).
- The icon shows the number of unread messages; installed from the Store, the taskbar icon shows it too.
- New messages and calls arrive as Windows notifications while the window is closed or minimised. A click
  on one opens the window. For a ringing call the window comes up by itself, without taking the keyboard.
- "Start with Windows" in the menu: the app then starts by the clock at sign-in, without a window.
- Links to other sites open in your own browser.

## What it is not

The messenger, with all of its encryption, is the same code a browser runs: this program has no copy of it
and no second implementation. That is on purpose. It updates the moment the site does, and there is only
one place where the encryption lives.

## Rules the program keeps

- It shows one site, `https://capetown-app.site`, and nothing else. Any other address goes to the browser.
- The page has no channel into the program: web messages and host objects are off. Inside this window the
  page can do exactly what it can do in a browser. The program reads two things from it, both of which a
  browser shows on a tab anyway: the title (for the unread number) and its notifications.
- Only the site itself is given permissions. Notifications are on from the start (Windows has its own
  switch for them). For the camera, the microphone and the rest the person is asked once, as in a browser.
  Frames from other sites are refused everything.
- "Continue with Google" opens the person's own browser at /windows-signin/ (`src/BrowserSignIn.cs`, page side
  `apps/web/src/lib/windowsSignIn.ts`): passkeys fail inside a program's window, and Google asks programs to use
  the browser. The browser leaves the new session at a random path on 127.0.0.1, encrypted to a key that only the
  page in this program holds; the program passes it on and cannot read it. One answer, ten minutes at most.
- "Sign in here", for a computer where that does not work, is the older way:
  Google's page in a small window that always shows the address of the page
  in it and gives that page no permissions.
- Developer tools, saved passwords and form autofill are off.
- The keys and messages live in the page's storage inside the app's own folder. Uninstalling the app
  removes them, like clearing a browser; sign in again and approve the device as usual.

## Build

On Windows with the .NET 10 SDK and the Windows SDK:

    pwsh apps/windows/build.ps1 -TestSign

writes `apps/windows/out/CapeTown_<version>_x64.msix`, signed with a throwaway certificate whose key is
made for that one build and deleted at its end. This test package is for developers and build machines
only: installing it needs `out/CapeTown-test.cer` in "Trusted People" of the local machine, which nobody
should do on a computer they use. People install CapeTown from the Store.
For the Store, pass the three values Partner Center shows for the app under Product identity; that
package is left unsigned because the Store signs it:

    pwsh apps/windows/build.ps1 -IdentityName <Name> -Publisher <CN=...> -PublisherDisplayName <name>

To run it without a package: `dotnet run --project apps/windows`. The code also compiles on Linux and
macOS (`dotnet build apps/windows`), which is useful as a check; it runs only on Windows.

`CapeTown.exe --selftest <folder>` opens the site, checks what works in the window, and writes
`results.json` with pictures into the folder. The build runs it on a Windows machine. It never touches
an account on the computer: it works in an empty data folder of its own, which it deletes at the end, so
it always sees the signed-out site.

Run without a package, the program keeps the page's data, with the device's keys, in
`%LOCALAPPDATA%\CapeTown`, and its name for notifications in the registry under
`HKCU\Software\Classes\AppUserModelId\CapeTown.Desktop`. Deleting the program deletes neither; delete them by hand. The
Store package cleans up after itself when it is uninstalled.

The version of this program is `<Version>` in `CapeTown.csproj`. It is separate from the messenger's
version, which comes from the site. Raise it for every package sent to the Store.

The pictures in `package/Assets` are drawn from the messenger's icon by `tools/make-assets.mjs`: the full
picture from 64 pixels up, its flat version below that. `Assets/app.ico` is the ready-made icon file of
the same set.

## Limits

- 64-bit Intel and AMD computers. Windows on Arm runs it through its built-in translation.
- Windows 10 version 2004 or newer.
- Notifications need the app to be running (by the clock is enough). After "Quit CapeTown" nothing arrives
  until it is started again; "Start with Windows" covers restarts of the computer.
