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
        var windowErrors = new List<string>();
        Application.ThreadException += (_, e) => { windowErrors.Add(e.Exception.Message); Note("error in the window: " + e.Exception); };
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
            result["displayScale"] = DeviceDpi * 100 / 96;
            result["windowSize"] = $"{Width}x{Height}";

            // Switching the keyboard to other languages, as Windows tells a window about it.
            foreach (var language in new[] { 0x0419, 0x0422, 0x0407, 0x040D, 0x0411, 0x0409 })
                SendMessage(Handle, 0x0051 /* WM_INPUTLANGCHANGE */, IntPtr.Zero, (IntPtr)((language << 16) | language));

            await ThroughBrowser(core, result);

            // Google's own button: a real click, to see which window it asks for.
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
                await ClickAt(core, at[0], at[1]);
                await Task.Delay(10_000);
                await Snap(core, Path.Combine(dir, "after-click.png"));
                result["signInWindowOpened"] = _signIn != null;
                if (_signIn?.Page is { } page)
                {
                    result["signInAddress"] = new Uri(page.Source).GetLeftPart(UriPartial.Path);
                    result["signInWindowSize"] = $"{_signIn.Width}x{_signIn.Height}";
                    result["signInTitle"] = page.DocumentTitle;
                    result["signInText"] = JsonSerializer.Deserialize<string>(await page.ExecuteScriptAsync("document.body ? document.body.innerText.slice(0, 600) : ''"));
                    await Snap(page, Path.Combine(dir, "sign-in.png"));
                    Note("closing the sign-in window");
                    _signIn.Close();
                    await Task.Delay(7000);
                    Note("sign-in window closed");
                    result["signInWindowGone"] = _signIn == null;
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
            // Many messages must leave one notification, not a row of them, and opening the window none.
            for (var i = 2; i <= 6; i++)
            {
                await core.ExecuteScriptAsync($"new Notification('CapeTown', {{ body: 'Self test: notification {i}', tag: 'selftest' }}); 0");
                await Task.Delay(400);
            }
            await Task.Delay(1500);
            result["notificationsHandedToWindows"] = _notified;
            result["notificationsHeldByWindows"] = Notifier.Held();
            Notifier.ClearAll();
            await Task.Delay(1000);
            result["notificationsHeldAfterOpening"] = Notifier.Held();
            result["numberOnTaskbar"] = ShowUnreadOnTaskbar();
            result["unreadOnIcon"] = _unread;
            result["trayText"] = _tray.Text;
            result["errorsInWindow"] = windowErrors.ToArray();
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

    // Our own "Continue with Google": a real click must make the program wait for the browser's answer. The test
    // then plays the browser and leaves a made-up answer; the page must get it and refuse it, for it is not
    // encrypted to its key. Then "Sign in here" brings Google's own button for the rest of the test.
    private async Task ThroughBrowser(CoreWebView2 core, Dictionary<string, object?> result)
    {
        const string middle = "(() => {{ const e = document.querySelector('{0}'); if (!e) return null; e.scrollIntoView({{block:'center'}}); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }})()";
        result["seenAsWindowsProgram"] = JsonSerializer.Deserialize<string>(await core.ExecuteScriptAsync("window.capetownApp ? capetownApp.platform + ' ' + capetownApp.version : 'no'"));
        var button = await core.ExecuteScriptAsync(string.Format(middle, ".gnative"));
        result["browserSignInOffered"] = button != "null";
        if (button == "null") return;
        var at = JsonSerializer.Deserialize<double[]>(button)!;
        await ClickAt(core, at[0], at[1]);
        await Task.Delay(1500);
        result["browserSignInWaits"] = _browserSignIn != null;
        if (_browserSignIn != null)
        {
            using var http = new HttpClient(new SocketsHttpHandler { AllowAutoRedirect = false, UseProxy = false });
            result["browserSignInWrongPath"] = (int)(await http.GetAsync(new Uri(new Uri(_browserSignIn.ReturnAddress), "/other"))).StatusCode;
            var answer = await http.GetAsync(_browserSignIn.ReturnAddress + "?d=" + new string('A', 200));
            result["browserSignInAnswer"] = $"{(int)answer.StatusCode} {answer.Headers.Location}";
            await Task.Delay(1500);
            result["browserSignInPageSays"] = JsonSerializer.Deserialize<string>(await core.ExecuteScriptAsync("document.querySelector('.card.login .error')?.textContent || ''"));
        }
        await ClickAt(core, at[0], at[1]);
        await Task.Delay(1000);
        var here = await core.ExecuteScriptAsync(string.Format(middle, "button[name=signinhere]"));
        result["signInHereOffered"] = here != "null";
        if (here == "null") return;
        at = JsonSerializer.Deserialize<double[]>(here)!;
        await ClickAt(core, at[0], at[1]);
        await Task.Delay(5000); // Google's button loads
    }

    private static async Task ClickAt(CoreWebView2 core, double x, double y)
    {
        foreach (var type in new[] { "mouseMoved", "mousePressed", "mouseReleased" })
        {
            var args = JsonSerializer.Serialize(new { type, x, y, button = type == "mouseMoved" ? "none" : "left", buttons = type == "mousePressed" ? 1 : 0, clickCount = type == "mouseMoved" ? 0 : 1 });
            await core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", args);
            await Task.Delay(120);
        }
    }

    [System.Runtime.InteropServices.DllImport("user32.dll", EntryPoint = "SendMessageW")]
    private static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

    private static async Task Snap(CoreWebView2 core, string file)
    {
        // A window that is not on the screen may have no picture to give; that must not stop the test.
        using var stream = new MemoryStream();
        var done = core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
        if (await Task.WhenAny(done, Task.Delay(5000)) != done) return;
        await File.WriteAllBytesAsync(file, stream.ToArray());
    }
}
