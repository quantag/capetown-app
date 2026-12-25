// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Runtime.InteropServices;

namespace CapeTown.Desktop;

/// <summary>
/// The unread number on the taskbar button of the program when it is not installed as a package. The package
/// has a badge of its own for this (Notifier.Badge), which Windows does not offer to other programs.
/// </summary>
internal sealed class TaskbarNumber : IDisposable
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int RegisterWindowMessage(string name);

    /// <summary>Windows sends this to a window whose button has just appeared; a new button has no number yet.</summary>
    public static readonly int ButtonCreated = RegisterWindowMessage("TaskbarButtonCreated");

    // Only the methods up to the one used here; their order is the interface.
    [ComImport, Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ITaskbarList3
    {
        void HrInit();
        void AddTab(IntPtr window);
        void DeleteTab(IntPtr window);
        void ActivateTab(IntPtr window);
        void SetActiveAlt(IntPtr window);
        void MarkFullscreenWindow(IntPtr window, [MarshalAs(UnmanagedType.Bool)] bool on);
        void SetProgressValue(IntPtr window, ulong done, ulong total);
        void SetProgressState(IntPtr window, int state);
        void RegisterTab(IntPtr tab, IntPtr window);
        void UnregisterTab(IntPtr tab);
        void SetTabOrder(IntPtr tab, IntPtr before);
        void SetTabActive(IntPtr tab, IntPtr window, uint reserved);
        void ThumbBarAddButtons(IntPtr window, uint count, IntPtr buttons);
        void ThumbBarUpdateButtons(IntPtr window, uint count, IntPtr buttons);
        void ThumbBarSetImageList(IntPtr window, IntPtr images);
        void SetOverlayIcon(IntPtr window, IntPtr icon, [MarshalAs(UnmanagedType.LPWStr)] string? description);
    }

    [ComImport, Guid("56FDF344-FD6D-11d0-958A-006097C9A090")]
    private class TaskbarList;

    private ITaskbarList3? _bar;
    private Icon? _icon;

    /// <returns>False when Windows did not take it.</returns>
    public bool Show(IntPtr window, int unread, int size)
    {
        if (Autostart.Packaged) return true;
        try
        {
            if (_bar == null)
            {
                _bar = (ITaskbarList3)new TaskbarList();
                _bar.HrInit();
            }
            var icon = unread > 0 ? Icons.Number(unread, size) : null;
            _bar.SetOverlayIcon(window, icon?.Handle ?? IntPtr.Zero, unread > 0 ? $"{unread} unread" : null);
            _icon?.Dispose();
            _icon = icon;
            return true;
        }
        catch (Exception) { return false; /* a missing number is not worth an error */ }
    }

    public void Dispose() => _icon?.Dispose();
}
