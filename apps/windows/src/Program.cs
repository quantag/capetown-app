// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

namespace CapeTown.Desktop;

/// <summary>
/// GateCape for Windows. A small program that shows the GateCape site in its own window and keeps it running
/// in the notification area by the clock. The messenger itself, with all of its encryption, is the same code
/// that runs in a browser; this program adds only what a browser tab cannot do: the icon by the clock,
/// Windows notifications while the window is closed, and starting together with Windows.
/// </summary>
internal static class Program
{
    /// <summary>
    /// The only site this program ever shows, and the only one it gives any permission to. Until 1.1.1 it was
    /// https://capetown-app.site. Chats belong to an address: what that version kept stays in the data folder
    /// untouched, and here the person signs in again and takes the chats over from another device.
    /// </summary>
    public const string Origin = "https://gatecape.app";

    /// <summary>
    /// The address the window opens: the messenger. /app is the messenger at every address it ever had
    /// (apps/web/src/lib/place.ts).
    /// </summary>
    public const string Start = Origin + "/app";

    /// <summary>When this copy was started by an earlier one whose engine had failed (Unix seconds), else 0.</summary>
    public static long RestartedAt { get; private set; }

    /// <summary>During a self test, the throwaway folder the page keeps its data in; otherwise null.</summary>
    public static string? SelfTestData { get; private set; }

    private const string InstanceName = "CapeTown.Desktop.Instance";
    private const string ShowName = "CapeTown.Desktop.Show";

    [STAThread]
    private static int Main(string[] args)
    {
        // One running copy per person. A second start only asks the first to show its window.
        using var instance = new Mutex(true, InstanceName, out var first);
        using var show = new EventWaitHandle(false, EventResetMode.AutoReset, ShowName);
        if (!first && args.Any(a => a.StartsWith("--restarted=")))
        {
            // Started by a copy that is on its way out: wait for it to go.
            try { first = instance.WaitOne(10_000); } catch (AbandonedMutexException) { first = true; }
        }
        if (!first)
        {
            show.Set();
            return 0;
        }

        string? selfTest = null;
        var at = Array.IndexOf(args, "--selftest");
        if (at >= 0 && at + 1 < args.Length)
        {
            selfTest = Path.GetFullPath(args[at + 1]);
            SelfTestData = Path.Combine(Path.GetTempPath(), "CapeTown-selftest-" + Guid.NewGuid().ToString("N"));
        }

        // Started by Windows at sign-in: stay by the clock, don't put a window on the screen.
        var hidden = args.Contains("--tray") || (selfTest == null && Autostart.StartedByWindows());

        var restarted = args.FirstOrDefault(a => a.StartsWith("--restarted="));
        if (restarted != null && long.TryParse(restarted["--restarted=".Length..], out var at2)) RestartedAt = at2;

        ApplicationConfiguration.Initialize();
        Notifier.Register();
        var form = new MainForm(hidden, selfTest);

        var stop = new CancellationTokenSource();
        var waiter = new Thread(() =>
        {
            while (WaitHandle.WaitAny([show, stop.Token.WaitHandle]) == 0)
            {
                try { form.BeginInvoke(form.ShowWindow); } catch (InvalidOperationException) { /* closing */ }
            }
        }) { IsBackground = true, Name = "show-requests" };
        waiter.Start();

        Application.Run(form);
        stop.Cancel();
        var code = form.ExitCode;
        form.Dispose();
        if (SelfTestData != null) RemoveSelfTestData(SelfTestData);
        return code;
    }

    // The engine lets go of its files a moment after the window is gone.
    private static void RemoveSelfTestData(string folder)
    {
        for (var i = 0; i < 20; i++)
        {
            try
            {
                if (Directory.Exists(folder)) Directory.Delete(folder, true);
                return;
            }
            catch (Exception) { Thread.Sleep(500); }
        }
    }
}
