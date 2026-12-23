// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Text.Json;

namespace CapeTown.Desktop;

/// <summary>
/// What this program remembers by itself: where its window was, and that it has explained the icon by the
/// clock once. Nothing of the messenger is kept here; its data lives in the page's own encrypted storage.
/// </summary>
internal sealed class ShellSettings
{
    public int X { get; set; }
    public int Y { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public bool Maximized { get; set; }
    public bool ToldAboutTray { get; set; }

    private static string FilePath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CapeTown", "window.json");

    public static ShellSettings Load()
    {
        try { return JsonSerializer.Deserialize<ShellSettings>(File.ReadAllText(FilePath)) ?? new(); }
        catch (Exception) { return new(); }
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this));
        }
        catch (Exception) { /* a forgotten window position is not worth an error */ }
    }

    [System.Text.Json.Serialization.JsonIgnore]
    public Rectangle Window
    {
        get => new(X, Y, Width, Height);
        set => (X, Y, Width, Height) = (value.X, value.Y, value.Width, value.Height);
    }

    /// <summary>The remembered place if it is still on a screen, otherwise the middle of the main screen.</summary>
    public Rectangle WindowOrDefault()
    {
        var w = Window;
        if (w.Width >= 380 && w.Height >= 560 && Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(w))) return w;
        var area = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1280, 800);
        var size = new Size(Math.Min(1100, area.Width - 40), Math.Min(760, area.Height - 40));
        return new Rectangle(area.Left + (area.Width - size.Width) / 2, area.Top + (area.Height - size.Height) / 2, size.Width, size.Height);
    }
}
