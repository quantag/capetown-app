// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Runtime.InteropServices;

namespace CapeTown.Desktop;

/// <summary>The scale of the display a window is on, known before the window exists.</summary>
internal static class Display
{
    [StructLayout(LayoutKind.Sequential)]
    private struct Rect { public int Left, Top, Right, Bottom; }

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromRect(ref Rect rect, uint flags);

    [DllImport("shcore.dll")]
    private static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint x, out uint y);

    /// <summary>96 at 100 %, 192 at 200 %.</summary>
    public static int Dpi(Rectangle place)
    {
        var r = new Rect { Left = place.Left, Top = place.Top, Right = place.Right, Bottom = place.Bottom };
        var monitor = MonitorFromRect(ref r, 2 /* the nearest one */);
        return GetDpiForMonitor(monitor, 0 /* effective */, out var x, out _) == 0 && x > 0 ? (int)x : 96;
    }
}
