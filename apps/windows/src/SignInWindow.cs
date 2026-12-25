// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace CapeTown.Desktop;

/// <summary>
/// The small window for Google's sign-in, opened by the "Continue with Google" button. It always shows the
/// address of the page in it, so the person can see where they type their password. Pages in this window
/// get no permissions at all.
/// </summary>
internal sealed class SignInWindow : Form
{
    private readonly WebView2 _web = new() { Dock = DockStyle.Fill };
    private readonly TextBox _address = new()
    {
        Dock = DockStyle.Top, ReadOnly = true, BorderStyle = BorderStyle.FixedSingle, TabStop = false,
    };
    private const string Blank = "about:blank";
    private readonly CoreWebView2Environment _env;
    private bool _leaving;
    private bool _emptied;

    public SignInWindow(Form owner, CoreWebView2Environment env)
    {
        _env = env;
        Text = "Sign in · CapeTown";
        Icon = owner.Icon;
        ShowInTaskbar = false;
        MinimizeBox = false;
        StartPosition = FormStartPosition.Manual;
        var area = Screen.FromControl(owner).WorkingArea;
        Bounds = Sizes.SignInOver(owner.Bounds, Display.Dpi(owner.Bounds), area);
        Controls.Add(_web);
        Controls.Add(_address);
    }

    /// <summary>Prepares the page before the window is shown; Google's page is then loaded into it.</summary>
    public async Task<CoreWebView2> Ready()
    {
        CreateHandle();
        await _web.EnsureCoreWebView2Async(_env);
        var core = _web.CoreWebView2;
        var s = core.Settings;
        s.IsWebMessageEnabled = false;
        s.AreHostObjectsAllowed = false;
        s.AreDevToolsEnabled = false;
        s.IsStatusBarEnabled = false;
        s.IsPasswordAutosaveEnabled = false;
        s.IsGeneralAutofillEnabled = false;
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        // Sign-in pages are https and nothing else.
        core.NavigationStarting += (_, e) =>
        {
            if (_leaving && e.Uri == Blank) return;
            if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps) e.Cancel = true;
        };
        core.NewWindowRequested += (_, e) => { e.Handled = true; MainForm.OpenOutside(e.Uri); };
        core.SourceChanged += (_, _) => _address.Text = ShortAddress(core.Source);
        // Not from inside the page's own event: the page is taken apart when the window closes.
        core.WindowCloseRequested += (_, _) => BeginInvoke(Close);
        return core;
    }

    // Taking the window apart while Google's page is still in it can bring down the whole engine, the main
    // window's page included (seen with WebView2 158: an access violation within two seconds). So the window
    // disappears at once, but its page is unloaded first and only then let go.
    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        // The program itself is ending: no time for this, and nothing left to protect.
        if (_emptied || _web.CoreWebView2 == null || e.CloseReason is not (CloseReason.UserClosing or CloseReason.None)) return;
        e.Cancel = true;
        if (_leaving) return;
        _leaving = true;
        Hide();
        Owner?.Activate();
        _ = LetPageGo();
    }

    private async Task LetPageGo()
    {
        try
        {
            var core = _web.CoreWebView2;
            var gone = new TaskCompletionSource();
            core.NavigationCompleted += (_, _) => { if (core.Source == Blank) gone.TrySetResult(); };
            core.Navigate(Blank);
            await Task.WhenAny(gone.Task, Task.Delay(3000));
            await Task.Delay(1000);
        }
        catch (Exception) { /* the page closed itself already */ }
        _emptied = true;
        if (!IsDisposed) Close();
    }

    public CoreWebView2? Page => _web.CoreWebView2;

    // Scheme and host are what matters for trust; the long tail of a sign-in address is noise. The host is
    // shown in its plain-letter form, so a name made of look-alike letters shows as what it really is.
    private static string ShortAddress(string? address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var u) ? $"{u.Scheme}://{u.IdnHost}" : "";

    protected override void Dispose(bool disposing)
    {
        if (disposing) _web.Dispose();
        base.Dispose(disposing);
    }
}
