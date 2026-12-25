// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;
using Windows.Data.Xml.Dom;
using Windows.UI.Notifications;

namespace CapeTown.Desktop;

/// <summary>
/// Windows notifications and the number on the taskbar icon. The texts come from the messenger, which never
/// puts message text into a notification; this class only hands them to Windows.
///
/// At most one is there at a time for each tag, and the messenger uses one tag for all messages: a newer one
/// takes the place of the older, it goes away by itself, and opening the window removes it. The classic
/// balloons cannot do that. Windows keeps them in a row and shows one after another, each to be clicked away,
/// so they are only the last resort. The number of unread messages is on the icons.
/// </summary>
internal sealed class Notifier(NotifyIcon tray, Action<Action> onUiThread)
{
    private const string Group = "capetown";
    private Action? _balloonClick;
    private long _balloonAt = -10_000;

    // A program that is not installed as a package needs a name under which Windows shows its notifications.
    private const string LooseId = "CapeTown.Desktop";
    private const string LooseKey = @"Software\Classes\AppUserModelId\" + LooseId;

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SetCurrentProcessExplicitAppUserModelID(string id);

    /// <summary>Once, before the first window: gives the unpackaged program its name and icon in notifications.</summary>
    public static void Register()
    {
        if (Autostart.Packaged) return;
        try
        {
            var icon = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CapeTown", "notification.png");
            Directory.CreateDirectory(Path.GetDirectoryName(icon)!);
            using (var picture = Icons.App(48))
            using (var bitmap = picture.ToBitmap())
                bitmap.Save(icon, System.Drawing.Imaging.ImageFormat.Png);
            using var key = Registry.CurrentUser.CreateSubKey(LooseKey);
            key.SetValue("DisplayName", "CapeTown");
            key.SetValue("IconUri", icon);
            SetCurrentProcessExplicitAppUserModelID(LooseId);
        }
        catch (Exception) { /* then notifications come as balloons */ }
    }

    private static ToastNotifier Toasts() =>
        Autostart.Packaged ? ToastNotificationManager.CreateToastNotifier() : ToastNotificationManager.CreateToastNotifier(LooseId);

    /// <summary>How many of the app's notifications Windows holds now; -1 when it does not say. For the self test.</summary>
    public static int Held()
    {
        try { return (Autostart.Packaged ? ToastNotificationManager.History.GetHistory() : ToastNotificationManager.History.GetHistory(LooseId)).Count; }
        catch (Exception) { return -1; }
    }

    public void Show(string title, string body, string tag, Action clicked)
    {
        if (TryToast(title, body, tag, clicked)) return;
        // Windows refused the toast: the classic balloon, and not another one while the last may still be up.
        if (Environment.TickCount64 - _balloonAt < 10_000) return;
        _balloonAt = Environment.TickCount64;
        _balloonClick = clicked;
        tray.BalloonTipClicked -= BalloonClicked;
        tray.BalloonTipClicked += BalloonClicked;
        tray.ShowBalloonTip(5000, Clip(title, 60), Clip(body, 200), ToolTipIcon.None);
    }

    private void BalloonClicked(object? sender, EventArgs e) => _balloonClick?.Invoke();

    private bool TryToast(string title, string body, string tag, Action clicked)
    {
        try
        {
            // Built node by node, never by pasting text into XML.
            var xml = new XmlDocument();
            var toast = xml.CreateElement("toast");
            var visual = xml.CreateElement("visual");
            var binding = xml.CreateElement("binding");
            binding.SetAttribute("template", "ToastGeneric");
            foreach (var line in new[] { Clip(title, 120), Clip(body, 300) })
            {
                var text = xml.CreateElement("text");
                text.AppendChild(xml.CreateTextNode(line));
                binding.AppendChild(text);
            }
            visual.AppendChild(binding);
            toast.AppendChild(visual);
            xml.AppendChild(toast);

            var note = new ToastNotification(xml)
            {
                // The same tag replaces the earlier notification instead of piling up, as in a browser.
                Tag = ShortTag(tag),
                Group = Group,
                // Yesterday's notification tells nothing the number on the icon does not.
                ExpirationTime = DateTimeOffset.Now.AddHours(12),
            };
            note.Activated += (_, _) => onUiThread(clicked);
            Toasts().Show(note);
            return true;
        }
        catch (Exception) { return false; }
    }

    /// <summary>The unread number on the app's taskbar and Start icon. Zero removes it.</summary>
    public static void Badge(int unread)
    {
        if (!Autostart.Packaged) return;
        try
        {
            var updater = BadgeUpdateManager.CreateBadgeUpdaterForApplication();
            if (unread <= 0) { updater.Clear(); return; }
            var xml = new XmlDocument();
            var badge = xml.CreateElement("badge");
            badge.SetAttribute("value", Math.Min(unread, 99).ToString());
            xml.AppendChild(badge);
            updater.Update(new BadgeNotification(xml));
        }
        catch (Exception) { /* a missing badge is not worth an error */ }
    }

    /// <summary>Takes the app's notifications out of the notification centre once the window is looked at.</summary>
    public static void ClearAll()
    {
        try
        {
            if (Autostart.Packaged) ToastNotificationManager.History.Clear();
            else ToastNotificationManager.History.Clear(LooseId);
        }
        catch (Exception) { }
    }

    // Windows allows short tags only.
    private static string ShortTag(string tag) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(tag)))[..16];

    private static string Clip(string s, int max) => s.Length <= max ? s : s[..(max - 1)] + "…";
}
