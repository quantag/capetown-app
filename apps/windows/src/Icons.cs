// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;

namespace CapeTown.Desktop;

/// <summary>The app's icon, and the same icon with the unread number on it for the notification area.</summary>
internal static class Icons
{
    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr handle);

    public static Icon App(int size)
    {
        using var stream = typeof(Icons).Assembly.GetManifestResourceStream("app.ico")
            ?? throw new InvalidOperationException("app.ico is missing from the program");
        return new Icon(stream, size, size);
    }

    /// <summary>The icon by the clock. With unread messages it carries a red disc with the number.</summary>
    public static Icon Tray(int unread, int size)
    {
        using var baseIcon = App(size);
        if (unread <= 0) return (Icon)baseIcon.Clone();

        using var bmp = new Bitmap(size, size);
        using (var g = Graphics.FromImage(bmp))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.DrawIcon(baseIcon, new Rectangle(0, 0, size, size));
            // The disc covers the lower right part; at 16 pixels there is room for one or two digits.
            var d = size * 0.66f;
            var disc = new RectangleF(size - d, size - d, d, d);
            using var red = new SolidBrush(Color.FromArgb(229, 72, 77));
            g.FillEllipse(red, disc);
            var label = unread > 99 ? "99" : unread.ToString();
            using var font = new Font("Segoe UI", d * (label.Length > 1 ? 0.52f : 0.66f), FontStyle.Bold, GraphicsUnit.Pixel);
            using var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
            g.DrawString(label, font, Brushes.White, disc, format);
        }
        var handle = bmp.GetHicon();
        try { return (Icon)Icon.FromHandle(handle).Clone(); }
        finally { DestroyIcon(handle); }
    }
}
