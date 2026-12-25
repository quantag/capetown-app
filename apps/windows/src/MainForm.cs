// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace CapeTown.Desktop;

/// <summary>
/// The window with the messenger in it, and the icon by the clock.
///
/// Rules this window keeps, on purpose:
///  - It shows one site only (Program.Origin). Any other address opens in the person's own browser.
///  - The page gets no bridge into this program: no messages, no host objects. It can do in here exactly
///    what it can do in a browser, nothing more. What this program learns from the page is what a browser
///    shows on a tab: its title (the unread number) and its notifications, and the addresses it wants to open.
///    One of those, /windows-signin/, starts the sign-in in the browser (BrowserSignIn.cs); its encrypted
///    answer is the one thing this program hands to the page, besides its name and version.
///  - Only the site itself is ever granted a permission; frames from elsewhere are refused.
/// </summary>
internal sealed partial class MainForm : Form
{
    private static readonly Color Backdrop = Color.FromArgb(0x0e, 0x16, 0x21);
    private static readonly Regex UnreadInTitle = new(@"^\((\d{1,6})\) ", RegexOptions.Compiled);
    // The messenger's wording for a ringing call (apps/web/src/lib/engine.ts). If it changes there, a call
    // still notifies and rings; only the window stops coming up by itself.
    private static readonly Regex IncomingCall = new(@"^Incoming (video|voice) call", RegexOptions.Compiled);

    private readonly WebView2 _web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Backdrop };
    private readonly NotifyIcon _tray = new();
    private readonly TaskbarNumber _taskbar = new();
    private readonly ToolStripMenuItem _autostartItem = new("Start with Windows");
    private readonly Notifier _notifier;
    private readonly ShellSettings _settings = ShellSettings.Load();
    private readonly string? _selfTestDir;
    private SignInWindow? _signIn;
    private BrowserSignIn? _browserSignIn;
    private bool _mayShow;
    private bool _shown;
    private bool _quiet;
    private bool _quitting;
    private bool _started;
    private int _unread;
    private FormBorderStyle _borderBeforeFullScreen;
    private FormWindowState _stateBeforeFullScreen;

    public int ExitCode { get; private set; }

    public MainForm(bool startHidden, string? selfTestDir)
    {
        _selfTestDir = selfTestDir;
        _mayShow = !startHidden;
        _notifier = new Notifier(_tray, a => { try { BeginInvoke(a); } catch (InvalidOperationException) { } });

        Text = "CapeTown";
        Icon = Icons.App(32);
        BackColor = Backdrop;
        StartPosition = FormStartPosition.Manual;
        Bounds = _settings.WindowOrDefault();
        MinimumSize = Sizes.MainMinimum(Display.Dpi(Bounds), Screen.FromRectangle(Bounds).WorkingArea);
        if (_settings.Maximized) WindowState = FormWindowState.Maximized;
        Controls.Add(_web);

        BuildTray();
        // A hidden start never reaches the usual "shown" moment, so the page is started from here.
        if (startHidden) CreateHandle();
    }

    // ---------------------------------------------------------------- window

    protected override bool ShowWithoutActivation => _quiet;

    protected override void SetVisibleCore(bool value)
    {
        _shown = value && _mayShow;
        // The page is told before the window goes and after it comes: a part of a hidden window can no
        // longer be switched, Windows Forms takes it for hidden already.
        if (!_shown) TellPageWhetherSeen();
        base.SetVisibleCore(_shown);
        if (_shown) TellPageWhetherSeen();
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        DarkTitleBar();
        if (_started) return;
        _started = true;
        _ = Start();
    }

    /// <summary>Brings the window to the front. Used by the tray icon, a notification click and a second start.</summary>
    public void ShowWindow()
    {
        _mayShow = true;
        _quiet = false;
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = _settings.Maximized ? FormWindowState.Maximized : FormWindowState.Normal;
        Activate();
        SetForegroundWindow(Handle);
        Notifier.ClearAll();
    }

    /// <summary>For a ringing call: the window comes up without taking the keyboard away from other work.</summary>
    private void ShowForCall()
    {
        if (Visible && WindowState != FormWindowState.Minimized) { FlashWindow(Handle, true); return; }
        _mayShow = true;
        _quiet = true;
        if (WindowState == FormWindowState.Minimized) ShowWindowNative(Handle, 4 /* SW_SHOWNOACTIVATE */);
        else Show();
        _quiet = false;
        FlashWindow(Handle, true);
    }

    // Moved to a display with another scale, or the scale was changed: Windows Forms resizes the window by
    // itself, the smallest allowed size has to follow.
    protected override void OnDpiChanged(DpiChangedEventArgs e)
    {
        MinimumSize = Size.Empty;
        base.OnDpiChanged(e);
        MinimumSize = Sizes.MainMinimum(e.DeviceDpiNew, Screen.FromRectangle(e.SuggestedRectangle).WorkingArea);
    }

    // However the person came to the window: what it shows needs no notification any more.
    protected override void OnActivated(EventArgs e)
    {
        base.OnActivated(e);
        Notifier.ClearAll();
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        TellPageWhetherSeen();
    }

    // A window that is closed to the icon or minimised counts as "not looked at": only then does the
    // messenger send its notifications. The page does not find this out by itself, it has to be told.
    private void TellPageWhetherSeen() => _web.Visible = _shown && WindowState != FormWindowState.Minimized;

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        RememberWindow();
        if (e.CloseReason == CloseReason.UserClosing && !_quitting)
        {
            // The X button closes the window, not the messenger: it stays by the clock.
            e.Cancel = true;
            Hide();
            if (!_settings.ToldAboutTray)
            {
                _settings.ToldAboutTray = true;
                _settings.Save();
                _tray.ShowBalloonTip(6000, "CapeTown is still running",
                    "It stays here by the clock and tells you about new messages and calls. Right-click the icon to quit.", ToolTipIcon.None);
            }
            return;
        }
        _settings.Save();
        _tray.Visible = false;
        Notifier.ClearAll(); // a click on one would find nobody
        base.OnFormClosing(e);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _tray.Dispose();
            _taskbar.Dispose();
            _signIn?.Dispose();
            _browserSignIn?.Dispose();
            _web.Dispose();
        }
        base.Dispose(disposing);
    }

    private void Quit(int code = 0)
    {
        ExitCode = code;
        _quitting = true;
        Close();
    }

    private void RememberWindow()
    {
        if (FormBorderStyle == FormBorderStyle.None) return; // full screen video is not a window size to keep
        _settings.Maximized = WindowState == FormWindowState.Maximized;
        var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        if (b.Width >= MinimumSize.Width && b.Height >= MinimumSize.Height) _settings.Window = b;
    }

    private void DarkTitleBar()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            var dark = key?.GetValue("AppsUseLightTheme") is int v && v == 0 ? 1 : 0;
            DwmSetWindowAttribute(Handle, 20 /* DWMWA_USE_IMMERSIVE_DARK_MODE */, ref dark, sizeof(int));
        }
        catch (Exception) { /* older Windows 10: the title bar stays as it is */ }
    }

    // ---------------------------------------------------------------- icon by the clock

    private void BuildTray()
    {
        var open = new ToolStripMenuItem("Open CapeTown") { Font = new Font(SystemFonts.MenuFont ?? Font, FontStyle.Bold) };
        open.Click += (_, _) => ShowWindow();
        _autostartItem.Click += async (_, _) => await ToggleAutostart();
        var reload = new ToolStripMenuItem("Reload");
        reload.Click += (_, _) => { if (_web.CoreWebView2 != null) _web.CoreWebView2.Navigate(Program.Start); };
        var quit = new ToolStripMenuItem("Quit CapeTown");
        quit.Click += (_, _) => Quit();

        var menu = new ContextMenuStrip();
        menu.Items.AddRange([open, _autostartItem, reload, new ToolStripSeparator(), quit]);
        menu.Opening += async (_, _) => _autostartItem.Checked = await Autostart.Get() == Autostart.State.On;

        _tray.ContextMenuStrip = menu;
        _tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) ShowWindow(); };
        ShowUnread(0);
        _tray.Visible = true;
    }

    private async Task ToggleAutostart()
    {
        var want = await Autostart.Get() != Autostart.State.On;
        var now = await Autostart.Set(want);
        _autostartItem.Checked = now == Autostart.State.On;
        if (!want || now == Autostart.State.On) return;
        var text = now == Autostart.State.TurnedOffInWindows
            ? "Starting with Windows was turned off for CapeTown in Windows itself. Turn it on again in Windows Settings, under Apps, Startup."
            : "Windows does not allow CapeTown to start by itself on this computer.";
        MessageBox.Show(this, text, "CapeTown", MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    private void ShowUnread(int unread)
    {
        _unread = unread;
        var old = _tray.Icon;
        _tray.Icon = Icons.Tray(unread, SystemInformation.SmallIconSize.Width);
        old?.Dispose();
        _tray.Text = unread > 0 ? $"CapeTown · {unread} unread" : "CapeTown";
        Notifier.Badge(unread);
        if (IsHandleCreated) ShowUnreadOnTaskbar();
    }

    private bool ShowUnreadOnTaskbar() => _taskbar.Show(Handle, _unread, 16 * DeviceDpi / 96);

    protected override void WndProc(ref Message m)
    {
        base.WndProc(ref m);
        if (m.Msg == TaskbarNumber.ButtonCreated) ShowUnreadOnTaskbar();
    }

    // ---------------------------------------------------------------- the page

    private async Task Start()
    {
        try
        {
            // The self test never opens the person's own data: it gets an empty folder of its own, so it
            // always sees the signed-out site, and Program deletes that folder afterwards.
            var data = Program.SelfTestData ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CapeTown", "WebView2");
            var options = new CoreWebView2EnvironmentOptions
            {
                // A call must be able to ring while the window is closed, before anyone has clicked in it, and
                // the connection must stay awake while the app sits by the clock.
                AdditionalBrowserArguments = "--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling",
            };
            var env = await CoreWebView2Environment.CreateAsync(null, data, options);
            await _web.EnsureCoreWebView2Async(env);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            NoRuntime();
            return;
        }
        catch (Exception e)
        {
            MessageBox.Show($"CapeTown could not start its window.\n\n{e.Message}", "CapeTown", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Quit(1);
            return;
        }

        var core = _web.CoreWebView2;
        var s = core.Settings;
        s.IsWebMessageEnabled = false;
        s.AreHostObjectsAllowed = false;
        s.AreDevToolsEnabled = false;
        s.AreBrowserAcceleratorKeysEnabled = false;
        s.IsStatusBarEnabled = false;
        s.IsPasswordAutosaveEnabled = false;
        s.IsGeneralAutofillEnabled = false;
        s.IsSwipeNavigationEnabled = false;
        s.IsBuiltInErrorPageEnabled = true;

        core.NavigationStarting += (_, e) =>
        {
            if (IsApp(e.Uri)) return;
            e.Cancel = true;
            if (e.IsUserInitiated) OpenOutside(e.Uri);
        };
        core.NewWindowRequested += OnNewWindow;
        core.PermissionRequested += (_, e) =>
        {
            // Frames from other sites get nothing. The site itself may notify; for the camera, the microphone
            // and the rest the person is asked once, as in a browser, and the answer is remembered.
            if (!IsApp(e.Uri)) e.State = CoreWebView2PermissionState.Deny;
            else if (e.PermissionKind == CoreWebView2PermissionKind.Notifications) e.State = CoreWebView2PermissionState.Allow;
        };
        core.NotificationReceived += OnNotification;
        core.DocumentTitleChanged += (_, _) =>
        {
            var m = UnreadInTitle.Match(core.DocumentTitle ?? "");
            var n = m.Success && IsApp(core.Source) ? int.Parse(m.Groups[1].Value) : 0;
            if (n != _unread) ShowUnread(n);
        };
        core.ContainsFullScreenElementChanged += (_, _) => FullScreen(core.ContainsFullScreenElement);
        core.ProcessFailed += OnProcessFailed;
        core.NavigationCompleted += async (_, e) =>
        {
            if (!e.IsSuccess || !IsApp(core.Source)) return;
            // The messenger asks for notifications only from a button in its settings, made for browsers.
            // In this app they are simply on; Windows has its own switch for them under Notifications.
            try { await core.ExecuteScriptAsync("if (window.Notification && Notification.permission === 'default') Notification.requestPermission();"); }
            catch (Exception) { }
        };

        // The page is told which program it is in, so that it signs in through the browser. A name, not a channel.
        await core.AddScriptToExecuteOnDocumentCreatedAsync(
            $"if (window.top === window && location.origin === '{Program.Origin}') Object.defineProperty(window, 'capetownApp', {{ value: Object.freeze({{ platform: 'windows', version: '{Application.ProductVersion.Split('+')[0]}' }}) }});");

        core.Navigate(Program.Start);
        if (_selfTestDir != null) _ = SelfTest(_selfTestDir);
    }

    private static bool IsApp(string? address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var u) && $"{u.Scheme}://{u.Authority}" == Program.Origin;

    /// <summary>Google's own sign-in window, opened by the "Continue with Google" button.</summary>
    private static bool IsGoogleSignIn(string? address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps && u.Host == "accounts.google.com";

    private void OnNewWindow(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        _newWindows.Add(e.Uri);
        e.Handled = true;
        if (BrowserSignIn.KeyIn(e.Uri) is { } key)
        {
            if (e.IsUserInitiated) _ = SignInThroughBrowser(key);
            return;
        }
        if (!IsGoogleSignIn(e.Uri) || !e.IsUserInitiated)
        {
            // Links in messages and on our pages: the person's own browser is the right place for them.
            OpenOutside(e.Uri);
            return;
        }
        var wait = e.GetDeferral();
        _ = OpenSignIn(e, wait);
    }

    private async Task SignInThroughBrowser(string key)
    {
        try
        {
            // Only from the sign-in form: a link in a message must not start this with somebody else's key.
            if (await _web.CoreWebView2.ExecuteScriptAsync("!!document.querySelector('.card.login .gnative')") != "true") return;
            _browserSignIn?.Dispose();
            _browserSignIn = new BrowserSignIn(key, answer =>
            {
                try { BeginInvoke(() => GiveToPage(answer)); } catch (InvalidOperationException) { /* closing */ }
            });
            // The self test must not leave a browser open on the build machine.
            if (_selfTestDir == null) OpenOutside(_browserSignIn.Address);
        }
        catch (Exception e) { Note("sign-in through the browser did not start: " + e.Message); }
    }

    private async void GiveToPage(string answer)
    {
        try
        {
            if (!IsApp(_web.CoreWebView2.Source)) return;
            // Safe to put into the script as it is: BrowserSignIn lets only letters, digits, "-" and "_" through.
            await _web.CoreWebView2.ExecuteScriptAsync($"window.dispatchEvent(new CustomEvent('capetown-signin', {{ detail: '{answer}' }})); 0");
            ShowWindow();
        }
        catch (Exception) { /* the page is gone; the person presses the button again */ }
    }

    private async Task OpenSignIn(CoreWebView2NewWindowRequestedEventArgs e, CoreWebView2Deferral wait)
    {
        try
        {
            _signIn?.Close();
            _signIn = new SignInWindow(this, _web.CoreWebView2.Environment);
            _signIn.FormClosed += (s, _) => { if (ReferenceEquals(_signIn, s)) _signIn = null; };
            e.NewWindow = await _signIn.Ready();
            _signIn.Show(this);
        }
        catch (Exception) { _signIn?.Close(); }
        finally { wait.Complete(); }
    }

    private void OnNotification(object? sender, CoreWebView2NotificationReceivedEventArgs e)
    {
        e.Handled = true; // never the browser's own pop-up
        if (!IsApp(e.SenderOrigin)) return;
        var n = e.Notification;
        _notified++;
        _notifier.Show(n.Title, n.Body, string.IsNullOrEmpty(n.Tag) ? "capetown" : n.Tag, () =>
        {
            ShowWindow();
            try { n.ReportClicked(); } catch (Exception) { }
        });
        try { n.ReportShown(); } catch (Exception) { }
        if (IncomingCall.IsMatch(n.Body)) ShowForCall();
    }

    private void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        Note($"engine process failed: {e.ProcessFailedKind}, {e.Reason}, exit code {e.ExitCode}");
        switch (e.ProcessFailedKind)
        {
            case CoreWebView2ProcessFailedKind.RenderProcessExited:
            case CoreWebView2ProcessFailedKind.RenderProcessUnresponsive:
                _web.CoreWebView2.Navigate(Program.Start);
                break;
            case CoreWebView2ProcessFailedKind.BrowserProcessExited:
                // The whole engine is gone; only a fresh start of the program brings it back. One fresh start,
                // not a chain of them: a program started this way quits if the engine goes again within a minute.
                var justRestarted = DateTimeOffset.UtcNow.ToUnixTimeSeconds() - Program.RestartedAt < 60;
                if (justRestarted || _selfTestDir != null || Environment.ProcessPath is not { } exe) { Quit(1); break; }
                try
                {
                    var start = new ProcessStartInfo(exe) { UseShellExecute = false };
                    if (!Visible) start.ArgumentList.Add("--tray");
                    start.ArgumentList.Add($"--restarted={DateTimeOffset.UtcNow.ToUnixTimeSeconds()}");
                    Process.Start(start)?.Dispose();
                }
                catch (Exception) { }
                Quit(1);
                break;
        }
    }

    private void FullScreen(bool on)
    {
        if (on == (FormBorderStyle == FormBorderStyle.None)) return;
        if (on)
        {
            RememberWindow();
            _borderBeforeFullScreen = FormBorderStyle;
            _stateBeforeFullScreen = WindowState;
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = Screen.FromControl(this).Bounds;
        }
        else
        {
            FormBorderStyle = _borderBeforeFullScreen;
            Bounds = _settings.WindowOrDefault();
            WindowState = _stateBeforeFullScreen;
        }
    }

    private void NoRuntime()
    {
        const string page = "https://developer.microsoft.com/microsoft-edge/webview2/";
        var answer = MessageBox.Show(
            "CapeTown needs Microsoft Edge WebView2, a part of Windows that is missing on this computer.\n\nOpen Microsoft's page to install it?",
            "CapeTown", MessageBoxButtons.YesNo, MessageBoxIcon.Information);
        if (answer == DialogResult.Yes) OpenOutside(page);
        Quit(1);
    }

    /// <summary>Hands an address to the person's own browser. Web and mail addresses only, never a file or a program.</summary>
    internal static void OpenOutside(string? address)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var u)) return;
        if (u.Scheme != Uri.UriSchemeHttps && u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeMailto) return;
        try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true })?.Dispose(); }
        catch (Exception) { }
    }

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool FlashWindow(IntPtr window, bool invert);

    [DllImport("user32.dll", EntryPoint = "ShowWindow")]
    private static extern bool ShowWindowNative(IntPtr window, int command);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}
