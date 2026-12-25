// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Drawing;

namespace CapeTown.Desktop;

/// <summary>
/// How large the windows are. The sizes here are for a display at 100 %; Windows counts in real pixels, so
/// each is multiplied by the display's scale (dpi / 96) and then kept inside the free part of the screen.
/// Only arithmetic, no Windows calls, so it can be checked on any computer.
/// </summary>
internal static class Sizes
{
    private static readonly Size MainDefault = new(1100, 760);
    private static readonly Size MainSmallest = new(380, 560);
    private static readonly Size SignIn = new(560, 760);

    private static Size At(Size size, int dpi, Rectangle area) => new(
        Math.Min(size.Width * dpi / 96, area.Width),
        Math.Min(size.Height * dpi / 96, area.Height));

    public static Size MainMinimum(int dpi, Rectangle area) => At(MainSmallest, dpi, area);

    /// <summary>The main window where nothing is remembered: in the middle of the screen, with a margin.</summary>
    public static Rectangle MainPlace(int dpi, Rectangle area)
    {
        var margin = 20 * dpi / 96;
        return Centered(At(MainDefault, dpi, Rectangle.Inflate(area, -margin, -margin)), area, area);
    }

    /// <summary>Google's sign-in: over the middle of the main window, but never cut to that window's size.</summary>
    public static Rectangle SignInOver(Rectangle owner, int dpi, Rectangle area) => Centered(At(SignIn, dpi, area), owner, area);

    private static Rectangle Centered(Size size, Rectangle over, Rectangle area) => new(
        Math.Clamp(over.Left + (over.Width - size.Width) / 2, area.Left, area.Right - size.Width),
        Math.Clamp(over.Top + (over.Height - size.Height) / 2, area.Top, area.Bottom - size.Height),
        size.Width, size.Height);
}
