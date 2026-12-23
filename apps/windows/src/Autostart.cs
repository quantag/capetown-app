// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Runtime.InteropServices;
using Microsoft.Win32;
using Windows.ApplicationModel;
using Windows.ApplicationModel.Activation;

namespace CapeTown.Desktop;

/// <summary>
/// "Start with Windows". Installed from the Store the app uses the start-up entry declared in its package,
/// which the person also sees and controls in Windows Settings, under Apps, Startup. Run as a plain program
/// (during development) it uses the usual per-user Run key.
/// </summary>
internal static class Autostart
{
    /// <summary>Must be the TaskId of the start-up entry in package/AppxManifest.xml.</summary>
    private const string TaskId = "CapeTownStartup";
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunName = "CapeTown";

    public enum State { Off, On, TurnedOffInWindows, NotAllowed }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetCurrentPackageFullName(ref int length, char[]? name);

    /// <summary>True when the program runs from its Store package (it then has an identity in Windows).</summary>
    public static bool Packaged { get; } = DetectPackage();

    private static bool DetectPackage()
    {
        const int noPackage = 15700; // APPMODEL_ERROR_NO_PACKAGE
        try
        {
            var length = 0;
            return GetCurrentPackageFullName(ref length, null) != noPackage;
        }
        catch (Exception) { return false; }
    }

    public static bool StartedByWindows()
    {
        if (!Packaged) return false;
        try { return AppInstance.GetActivatedEventArgs()?.Kind == ActivationKind.StartupTask; }
        catch (Exception) { return false; }
    }

    public static async Task<State> Get()
    {
        if (!Packaged)
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKey);
            return key?.GetValue(RunName) is string ? State.On : State.Off;
        }
        try { return Map((await StartupTask.GetAsync(TaskId)).State); }
        catch (Exception) { return State.NotAllowed; }
    }

    /// <summary>Turns it on or off and returns what Windows made of it.</summary>
    public static async Task<State> Set(bool on)
    {
        if (!Packaged)
        {
            using var key = Registry.CurrentUser.CreateSubKey(RunKey);
            if (on) key.SetValue(RunName, $"\"{Environment.ProcessPath}\" --tray");
            else key.DeleteValue(RunName, false);
            return on ? State.On : State.Off;
        }
        try
        {
            var task = await StartupTask.GetAsync(TaskId);
            if (!on) { task.Disable(); return State.Off; }
            // Windows may show its own question the first time. If the person once turned the entry off in
            // Windows itself, only they can turn it on again there; the app is not allowed to.
            return Map(await task.RequestEnableAsync());
        }
        catch (Exception) { return State.NotAllowed; }
    }

    private static State Map(StartupTaskState s) => s switch
    {
        StartupTaskState.Enabled or StartupTaskState.EnabledByPolicy => State.On,
        StartupTaskState.DisabledByUser => State.TurnedOffInWindows,
        StartupTaskState.DisabledByPolicy => State.NotAllowed,
        _ => State.Off,
    };
}
