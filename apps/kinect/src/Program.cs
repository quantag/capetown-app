// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace GateCape.Kinect
{
    static class Program
    {
        public const string Site = "https://gatecape.app";

        [STAThread]
        static int Main(string[] args)
        {
            // Microsoft's library comes with its driver. Where Windows does not find it by itself, it is looked for
            // in the folders the driver and the developer kit install it to.
            AppDomain.CurrentDomain.AssemblyResolve += (s, e) =>
            {
                if (!e.Name.StartsWith("Microsoft.Kinect,", StringComparison.Ordinal)) return null;
                var roots = new[] { Environment.GetEnvironmentVariable("KINECTSDK20_DIR"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft SDKs", "Kinect", "v2.0_1409"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft Kinect Runtime", "v2.0_1409") };
                foreach (var r in roots)
                {
                    if (string.IsNullOrEmpty(r)) continue;
                    foreach (var f in new[] { Path.Combine(r, "Assemblies", "Microsoft.Kinect.dll"), Path.Combine(r, "Microsoft.Kinect.dll") })
                        if (File.Exists(f)) { try { return System.Reflection.Assembly.LoadFrom(f); } catch { } }
                }
                return null;
            };
            // Other addresses of the messenger (a server of one's own) are named on the command line: --origin https://chat.example
            var origins = new List<string> { Site };
            for (int i = 0; i + 1 < args.Length; i++)
                if (args[i] == "--origin") { Uri u; if (Uri.TryCreate(args[i + 1], UriKind.Absolute, out u) && (u.Scheme == "https" || (u.Scheme == "http" && u.IsLoopback))) origins.Add(u.GetLeftPart(UriPartial.Authority)); }
            // For trying the page without a sensor: --play <file> hands over recorded pictures (each with its length
            // in 4 bytes before it) again and again, with no window.
            for (int i = 0; i + 1 < args.Length; i++) if (args[i] == "--play") return Play(args[i + 1], origins);
            bool made;
            using (var one = new Mutex(true, "GateCapeKinect-one", out made))
            {
                if (!made) { MessageBox.Show("GateCape Kinect is already running. Look for its window.", "GateCape Kinect"); return 0; }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new Window(origins));
            }
            return 0;
        }

        static int Play(string file, List<string> origins)
        {
            var frames = new List<byte[]>();
            var all = File.ReadAllBytes(file);
            for (int at = 0; at + 4 <= all.Length;) { int n = BitConverter.ToInt32(all, at); at += 4; if (n <= 0 || at + n > all.Length) break; var f = new byte[n]; Buffer.BlockCopy(all, at, f, 0, n); frames.Add(f); at += n; }
            if (frames.Count == 0) return 2;
            var hello = string.Format(CultureInfo.InvariantCulture, "{{\"gatecape-sensor\":1,\"name\":\"A recording\",\"w\":{0},\"h\":{1},\"wide\":{2},\"high\":{3}}}", Shape.W, Shape.H, Shape.Wide, Shape.High);
            using (var wire = new Wire(origins, hello))
            {
                wire.Start();
                Console.WriteLine("playing");
                for (int i = 0; ; i++) { wire.Offer(frames[i % frames.Count]); Thread.Sleep(66); }
            }
        }
    }

    /// <summary>
    /// The window: it says in words what is going on, shows what leaves the program while a page is watching, and
    /// has one button to stop that. The picture is shown here exactly as it is handed over, so the person always
    /// sees what is sent of them, and that it is nothing while nobody watches.
    /// </summary>
    sealed class Window : Form
    {
        readonly Label state = new Label { Dock = DockStyle.Top, Height = 64, Padding = new Padding(12, 10, 12, 4), Font = new Font("Segoe UI", 10.5f) };
        readonly PictureBox view = new PictureBox { Dock = DockStyle.Fill, SizeMode = PictureBoxSizeMode.Zoom, BackColor = Color.Black };
        readonly Button stop = new Button { Dock = DockStyle.Bottom, Height = 40, Text = "Stop sending", Enabled = false, Font = new Font("Segoe UI", 10f) };
        ISource sensor;
        readonly Wire wire;
        bool available, driver = true; string page; int people; long shownAt;

        public Window(List<string> origins)
        {
            Text = "GateCape Kinect"; ClientSize = new Size(420, 430); MinimumSize = new Size(320, 320);
            StartPosition = FormStartPosition.CenterScreen;
            Controls.Add(view); Controls.Add(stop); Controls.Add(state);
            var hello = string.Format(CultureInfo.InvariantCulture, "{{\"gatecape-sensor\":1,\"name\":\"Kinect for Xbox One\",\"w\":{0},\"h\":{1},\"wide\":{2},\"high\":{3}}}", Shape.W, Shape.H, Shape.Wide, Shape.High);
            wire = new Wire(origins, hello);
            wire.Changed += (site) => Ui(() => { page = site; if (site == null) view.Image = null; Say(); });
            stop.Click += (s, e) => wire.Hang();
            Load += (s, e) => Begin();
            FormClosed += (s, e) => { wire.Dispose(); if (sensor != null) sensor.Dispose(); };
            Say();
        }

        void Begin()
        {
            // Without Microsoft's driver its library cannot be loaded: that is said in the window, in words.
            try { Open(); }
            catch (Exception e) when (e is FileNotFoundException || e is FileLoadException || e is DllNotFoundException || e is BadImageFormatException || e is TypeLoadException || e is TypeInitializationException || e is InvalidOperationException) { driver = false; sensor = null; }
            try { wire.Start(); }
            catch (Exception) { state.Text = "Another program uses the port this one needs (" + Wire.Port.ToString(CultureInfo.InvariantCulture) + "). Close it and start GateCape Kinect again."; return; }
            Say();
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        void Open()
        {
            var s = Make();
            s.Wanted = () => wire.Watched;
            s.Available += (on) => Ui(() => { available = on; Say(); });
            s.Frame += (frame, n) => { wire.Offer(frame); Ui(() => Show(n)); };
            s.Start();
            sensor = s;
        }
        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        static ISource Make() { return new Sensor(); }

        void Show(int n)
        {
            people = n;
            // The window shows about five pictures a second: enough to see what is sent.
            long now = Environment.TickCount;
            if (now - shownAt < 200 || page == null || sensor == null) return;
            shownAt = now;
            var old = view.Image;
            view.Image = (Bitmap)sensor.Picture.Clone();
            if (old != null) old.Dispose();
            Say();
        }

        void Say()
        {
            stop.Enabled = page != null;
            state.Text = !driver ? "Microsoft's Kinect driver is not installed. Install \"Kinect for Windows Runtime 2.0\" from Microsoft and start this program again."
                : !available ? "No Kinect found. Plug the Kinect for Xbox One into a blue USB 3 port with its adapter and wait a few seconds."
                : page == null ? "The Kinect is ready. In GateCape open VR chat, enter a room and choose Kinect under \"How the others see you\". Nothing is sent now."
                : people == 0 ? "VR chat is watching, but the Kinect sees nobody. Step back until it sees you from head to hips at least."
                : "Sending to VR chat (" + page + "): only what you see below.";
        }

        void Ui(Action a) { if (IsDisposed) return; try { if (InvokeRequired) BeginInvoke(a); else a(); } catch (ObjectDisposedException) { } catch (InvalidOperationException) { } }
    }
}
