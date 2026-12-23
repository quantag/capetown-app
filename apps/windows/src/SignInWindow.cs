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
    private readonly CoreWebView2Environment _env;

    public SignInWindow(Form owner, CoreWebView2Environment env)
    {
        _env = env;
        Text = "Sign in · CapeTown";
        Icon = owner.Icon;
        ShowInTaskbar = false;
        MinimizeBox = false;
        StartPosition = FormStartPosition.Manual;
        Size = new Size(Math.Min(520, owner.Width), Math.Min(680, owner.Height));
        Location = new Point(owner.Left + (owner.Width - Width) / 2, owner.Top + (owner.Height - Height) / 2);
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
            if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps) e.Cancel = true;
        };
        core.NewWindowRequested += (_, e) => { e.Handled = true; MainForm.OpenOutside(e.Uri); };
        core.SourceChanged += (_, _) => _address.Text = ShortAddress(core.Source);
        // Not from inside the page's own event: the page is taken apart when the window closes.
        core.WindowCloseRequested += (_, _) => BeginInvoke(Close);
        return core;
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
