// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Security.Cryptography;
using System.Text;
using Windows.Data.Xml.Dom;
using Windows.UI.Notifications;

namespace CapeTown.Desktop;

/// <summary>
/// Windows notifications and the number on the taskbar icon. The texts come from the messenger, which never
/// puts message text into a notification; this class only hands them to Windows.
/// </summary>
internal sealed class Notifier(NotifyIcon tray, Action<Action> onUiThread)
{
    private const string Group = "capetown";
    private Action? _balloonClick;

    public void Show(string title, string body, string tag, Action clicked)
    {
        if (Autostart.Packaged && TryToast(title, body, tag, clicked)) return;
        // Not installed as a package (development), or Windows refused the toast: the classic balloon.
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
            };
            note.Activated += (_, _) => onUiThread(clicked);
            ToastNotificationManager.CreateToastNotifier().Show(note);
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
        if (!Autostart.Packaged) return;
        try { ToastNotificationManager.History.Clear(); } catch (Exception) { }
    }

    // Windows allows short tags only.
    private static string ShortTag(string tag) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(tag)))[..16];

    private static string Clip(string s, int max) => s.Length <= max ? s : s[..(max - 1)] + "…";
}
