// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace CapeTown.Desktop;

/// <summary>
/// "CapeTown.exe --selftest folder": the check the build machine runs on real Windows. It opens the site as
/// usual, asks the page what works in this window (notifications, passkeys, camera access, the sign-in
/// button), sends itself a notification, hides to the icon by the clock, and writes what it saw into the
/// folder as results.json with pictures of the window. It signs in nowhere and changes nothing.
/// </summary>
internal sealed partial class MainForm
{
    private readonly List<string> _newWindows = [];
    private int _notified;

    /// <summary>During the self test, a line into events.log in its folder, written at once so it survives a crash.</summary>
    private void Note(string line)
    {
        if (_selfTestDir == null) return;
        try
        {
            Directory.CreateDirectory(_selfTestDir);
            File.AppendAllText(Path.Combine(_selfTestDir, "events.log"), $"{DateTime.UtcNow:HH:mm:ss.fff} {line}{Environment.NewLine}");
        }
        catch (Exception) { }
    }

    private const string Probe = """
        (async () => {
          const r = {
            address: location.href,
            title: document.title,
            userAgent: navigator.userAgent,
            secureContext: isSecureContext,
            notificationPermission: window.Notification ? Notification.permission : 'missing',
            serviceWorker: 'serviceWorker' in navigator,
            serviceWorkerActive: false,
            pushManager: 'PushManager' in window,
            indexedDB: 'indexedDB' in window,
            webAssembly: typeof WebAssembly === 'object',
            passkeys: 'PublicKeyCredential' in window,
            passkeyOnThisDevice: null,
            camerasAndMicrophones: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
            screenSharing: !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia),
            webRtc: 'RTCPeerConnection' in window,
            encodedTransforms: 'RTCRtpScriptTransform' in window || ('RTCRtpSender' in window && 'createEncodedStreams' in RTCRtpSender.prototype),
            appBadge: 'setAppBadge' in navigator,
            bridgeToProgram: !!(window.chrome && window.chrome.webview && window.chrome.webview.hostObjects && Object.keys(window.chrome.webview.hostObjects).length),
            seenAsApp: !!(window.chrome && window.chrome.webview),
            homePageShown: !!document.querySelector('.landing:not(.seo)'),
            googleButton: !!document.querySelector('iframe[src*="accounts.google.com"]'),
            visibility: document.visibilityState,
          };
          try { r.passkeyOnThisDevice = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch (e) { r.passkeyOnThisDevice = String(e); }
          try { r.serviceWorkerActive = !!(await navigator.serviceWorker.getRegistration())?.active; } catch (e) {}
          window.__capetownProbe = JSON.stringify(r);
        })(); 0
        """;

    private async Task SelfTest(string dir)
    {
        Application.ThreadException += (_, e) => Note("error in the window: " + e.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Note("error: " + e.ExceptionObject);
        TaskScheduler.UnobservedTaskException += (_, e) => Note("error in a task: " + e.Exception);
        Note("self test started");
        var result = new Dictionary<string, object?> { ["packaged"] = Autostart.Packaged, ["startedHidden"] = !_mayShow };
        var code = 0;
        try
        {
            Directory.CreateDirectory(dir);
            var core = _web.CoreWebView2;
            var loaded = new TaskCompletionSource<bool>();
            core.NavigationCompleted += (_, e) => loaded.TrySetResult(e.IsSuccess);
            var first = await Task.WhenAny(loaded.Task, Task.Delay(60_000));
            result["loaded"] = first == loaded.Task && loaded.Task.Result;
            await Task.Delay(8000); // the page starts its own parts, the service worker installs

            await core.ExecuteScriptAsync(Probe);
            var probe = "null";
            for (var i = 0; i < 40 && probe is "null" or "undefined"; i++)
            {
                await Task.Delay(250);
                probe = await core.ExecuteScriptAsync("window.__capetownProbe || null");
            }
            result["page"] = probe is "null" or "undefined" ? null : JsonSerializer.Deserialize<JsonElement>(JsonSerializer.Deserialize<string>(probe)!);
            await Snap(core, Path.Combine(dir, "window.png"));

            // The "Continue with Google" button: a real click, to see which window it asks for.
            result["frames"] = JsonSerializer.Deserialize<JsonElement>(await core.ExecuteScriptAsync(
                "[...document.querySelectorAll('iframe')].map(f => { const b = f.getBoundingClientRect(); return (f.src || '').split('?')[0].slice(0, 70) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height); })"));
            var box = await core.ExecuteScriptAsync(
                "(() => { let f = document.querySelector('iframe[src*=\"accounts.google.com\"]'); while (f && (f.getBoundingClientRect().width < 40 || f.getBoundingClientRect().height < 20)) f = f.parentElement; if (!f) return null; f.scrollIntoView({block:'center'}); const b = f.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()");
            if (box != "null")
            {
                var at = JsonSerializer.Deserialize<double[]>(box)!;
                await Task.Delay(1500);
                result["signInButtonAt"] = at;
                result["underTheClick"] = JsonSerializer.Deserialize<string>(await core.ExecuteScriptAsync(
                    $"(() => {{ const e = document.elementFromPoint({at[0]:0}, {at[1]:0}); return e ? e.tagName + ' ' + (e.src || '').slice(0, 60) : 'nothing'; }})()"));
                foreach (var type in new[] { "mouseMoved", "mousePressed", "mouseReleased" })
                {
                    var args = JsonSerializer.Serialize(new { type, x = at[0], y = at[1], button = type == "mouseMoved" ? "none" : "left", buttons = type == "mousePressed" ? 1 : 0, clickCount = type == "mouseMoved" ? 0 : 1 });
                    await core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", args);
                    await Task.Delay(120);
                }
                await Task.Delay(10_000);
                await Snap(core, Path.Combine(dir, "after-click.png"));
                result["signInWindowOpened"] = _signIn != null;
                if (_signIn?.Page is { } page)
                {
                    result["signInAddress"] = new Uri(page.Source).GetLeftPart(UriPartial.Path);
                    result["signInTitle"] = page.DocumentTitle;
                    result["signInText"] = JsonSerializer.Deserialize<string>(await page.ExecuteScriptAsync("document.body ? document.body.innerText.slice(0, 600) : ''"));
                    await Snap(page, Path.Combine(dir, "sign-in.png"));
                    Note("closing the sign-in window");
                    _signIn.Close();
                    await Task.Delay(1500);
                    Note("sign-in window closed");
                }
            }
            result["windowsAskedFor"] = _newWindows.Select(u => Uri.TryCreate(u, UriKind.Absolute, out var p) ? p.GetLeftPart(UriPartial.Path) : u).ToArray();

            Note("closing the main window");
            // Closing the window leaves the app by the clock; the page must then count as "not looked at".
            Close();
            await Task.Delay(3000);
            result["windowHiddenAfterClose"] = !Visible;
            result["visibilityWhenClosed"] = JsonSerializer.Deserialize<string>(await core.ExecuteScriptAsync("document.visibilityState"));
            await core.ExecuteScriptAsync("new Notification('CapeTown', { body: 'Self test: a notification from the page', tag: 'selftest' }); 0");
            await core.ExecuteScriptAsync("document.title = '(7) ' + document.title.replace(/^\\(\\d+\\) /, ''); 0");
            await Task.Delay(3000);
            result["notificationsHandedToWindows"] = _notified;
            result["unreadOnIcon"] = _unread;
            result["trayText"] = _tray.Text;
            result["startWithWindows"] = (await Autostart.Get()).ToString();
        }
        catch (Exception e)
        {
            Note("self test stopped: " + e);
            result["error"] = e.ToString();
            code = 2;
        }
        try { File.WriteAllText(Path.Combine(dir, "results.json"), JsonSerializer.Serialize(result, new JsonSerializerOptions { WriteIndented = true })); }
        catch (Exception) { code = 2; }
        if (Environment.GetEnvironmentVariable("CAPETOWN_SELFTEST_STAY") == "1") return; // the build machine takes a picture of the desktop first
        Quit(code);
    }

    private static async Task Snap(CoreWebView2 core, string file)
    {
        // A window that is not on the screen may have no picture to give; that must not stop the test.
        using var stream = new MemoryStream();
        var done = core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
        if (await Task.WhenAny(done, Task.Delay(5000)) != done) return;
        await File.WriteAllBytesAsync(file, stream.ToArray());
    }
}
