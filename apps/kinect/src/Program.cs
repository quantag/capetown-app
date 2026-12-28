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
                // The libraries for the first and for the second Kinect have one name and differ in their version.
                System.Reflection.AssemblyName want;
                try { want = new System.Reflection.AssemblyName(e.Name); } catch (Exception) { return null; }
                if (want.Name != "Microsoft.Kinect" || want.Version == null) return null;
                var files = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
                var roots = want.Version.Major == 2
                    ? new[] { Environment.GetEnvironmentVariable("KINECTSDK20_DIR"), Path.Combine(files, "Microsoft SDKs", "Kinect", "v2.0_1409"), Path.Combine(files, "Microsoft Kinect Runtime", "v2.0_1409") }
                    : want.Version.Major == 1
                    ? new[] { Environment.GetEnvironmentVariable("KINECTSDK10_DIR"), Path.Combine(files, "Microsoft SDKs", "Kinect", "v" + want.Version.Major + "." + want.Version.Minor) }
                    : new string[0];
                foreach (var r in roots)
                {
                    if (string.IsNullOrEmpty(r)) continue;
                    foreach (var f in new[] { Path.Combine(r, "Assemblies", "Microsoft.Kinect.dll"), Path.Combine(r, "Microsoft.Kinect.dll") })
                    {
                        if (!File.Exists(f)) continue;
                        // Only the version that was asked for (the other Kinect's library in its place would not fit),
                        // and only one that bears Microsoft's key.
                        try { var has = System.Reflection.AssemblyName.GetAssemblyName(f); if (has.Version != want.Version || BitConverter.ToString(has.GetPublicKeyToken() ?? new byte[0]) != "31-BF-38-56-AD-36-4E-35") continue; return System.Reflection.Assembly.LoadFrom(f); } catch (Exception) { }
                    }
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
            // For making such a file with a sensor: --record <file> writes the next 30 pictures of the first sensor
            // that answers, with no window and no page.
            for (int i = 0; i + 1 < args.Length; i++) if (args[i] == "--record") return Record(args[i + 1]);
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

        static int Record(string file)
        {
            var got = new List<byte[]>();
            var all = Sensors.All();
            if (all.Count == 0) { Console.WriteLine("no driver"); return 3; }
            foreach (var s in all)
            {
                s.Problem += (what) => { if (what != null) Console.WriteLine(what); };
                s.Frame += (frame, n) => { lock (got) if (got.Count < 30) got.Add(frame); };
                try { s.Start(); } catch (Exception e) when (Sensors.Missing(e)) { }
            }
            for (int i = 0; i < 300; i++) { Thread.Sleep(100); lock (got) if (got.Count >= 30) break; }
            foreach (var s in all) s.Dispose();
            lock (got)
            {
                if (got.Count == 0) { Console.WriteLine("no pictures"); return 2; }
                using (var o = File.Create(file)) foreach (var f in got) { o.Write(BitConverter.GetBytes(f.Length), 0, 4); o.Write(f, 0, f.Length); }
                Console.WriteLine("written " + got.Count.ToString(CultureInfo.InvariantCulture));
            }
            return 0;
        }

        static int Play(string file, List<string> origins)
        {
            var frames = new List<byte[]>();
            var all = File.ReadAllBytes(file);
            for (int at = 0; at + 4 <= all.Length;) { int n = BitConverter.ToInt32(all, at); at += 4; if (n <= 0 || at + n > all.Length) break; var f = new byte[n]; Buffer.BlockCopy(all, at, f, 0, n); frames.Add(f); at += n; }
            if (frames.Count == 0) return 2;
            // A recording says its size in every picture; the size tells which Kinect made it.
            var first = frames[0];
            var shape = first.Length > 8 && (first[4] | (first[5] << 8)) == Shape.One.W && (first[6] | (first[7] << 8)) == Shape.One.H ? Shape.One : Shape.Two;
            using (var wire = new Wire(origins, shape.Hello("A recording")))
            {
                wire.Start();
                Console.WriteLine("playing");
                for (int i = 0; ; i++) { wire.Offer(frames[i % frames.Count]); Thread.Sleep(66); }
            }
        }
    }

    /// <summary>The sensors this computer has a driver for: the second Kinect first, then the first.</summary>
    static class Sensors
    {
        public static List<ISource> All()
        {
            var all = new List<ISource>();
            // Without Microsoft's driver its library cannot be loaded; then that Kinect is left out.
            try { all.Add(Two()); }
            catch (Exception e) when (Missing(e)) { }
            try { var lib = Sensor1.Find(); if (lib != null) all.Add(new Sensor1(lib)); }
            catch (Exception e) when (Missing(e)) { }
            return all;
        }
        public static bool Missing(Exception e) { return e is FileNotFoundException || e is FileLoadException || e is DllNotFoundException || e is BadImageFormatException || e is TypeLoadException || e is TypeInitializationException || e is InvalidOperationException || e is ArgumentException; }
        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        static ISource Two() { return new Sensor(); }
    }

    /// <summary>
    /// The window: it says in words what is going on, shows what leaves the program while a page is watching, and
    /// has one button to stop that. The picture is shown here exactly as it is handed over, so the person always
    /// sees what is sent of them, and that it is nothing while nobody watches.
    /// </summary>
    sealed class Window : Form
    {
        readonly Label state = new Label { Dock = DockStyle.Top, Height = 96, Padding = new Padding(12, 10, 12, 4), Font = new Font("Segoe UI", 10.5f) };
        readonly PictureBox view = new PictureBox { Dock = DockStyle.Fill, SizeMode = PictureBoxSizeMode.Zoom, BackColor = Color.Black };
        readonly Button stop = new Button { Dock = DockStyle.Bottom, Height = 40, Text = "Stop sending", Enabled = false, Font = new Font("Segoe UI", 10f) };
        List<ISource> sensors = new List<ISource>();
        readonly HashSet<ISource> plugged = new HashSet<ISource>();
        ISource sensor;
        readonly Wire wire;
        string page, problem; int people; long shownAt;

        public Window(List<string> origins)
        {
            Text = "GateCape Kinect"; ClientSize = new Size(420, 430); MinimumSize = new Size(320, 320);
            StartPosition = FormStartPosition.CenterScreen;
            Controls.Add(view); Controls.Add(stop); Controls.Add(state);
            wire = new Wire(origins, Shape.Two.Hello());
            wire.Changed += (site) => Ui(() => { page = site; if (site == null) view.Image = null; Say(); });
            stop.Click += (s, e) => wire.Hang();
            Load += (s, e) => Begin();
            FormClosed += (s, e) => { wire.Dispose(); foreach (var one in sensors) one.Dispose(); };
            Say();
        }

        void Begin()
        {
            sensors = Sensors.All();
            foreach (var one in sensors)
            {
                var s = one;
                s.Wanted = () => wire.Watched && sensor == s;
                s.Available += (on) => Ui(() => { if (on) plugged.Add(s); else plugged.Remove(s); Pick(); });
                s.Problem += (what) => Ui(() => { problem = what; Say(); });
                s.Frame += (frame, n) => { if (sensor != s) return; wire.Offer(frame); Ui(() => Show(n)); };
            }
            foreach (var one in sensors.ToArray())
            {
                try { one.Start(); }
                catch (Exception e) when (Sensors.Missing(e)) { sensors.Remove(one); }
            }
            try { wire.Start(); }
            catch (Exception) { state.Text = "Another program uses the port this one needs (" + Wire.Port.ToString(CultureInfo.InvariantCulture) + "). Close it and start GateCape Kinect again."; return; }
            Say();
        }

        /// <summary>The sensor that is sent is the one that is plugged in; of two, the second Kinect, whose picture is finer.</summary>
        void Pick()
        {
            ISource now = null;
            foreach (var s in sensors) if (plugged.Contains(s)) { now = s; break; }
            if (now != sensor)
            {
                sensor = now; people = 0;
                if (now != null) wire.Hello = now.Shape.Hello();
                // A page that is watching was told the other sensor's size: it has to ask again.
                wire.Hang();
            }
            Say();
        }

        void Show(int n)
        {
            people = n;
            // The window shows about five pictures a second: enough to see what is sent.
            long now = Environment.TickCount;
            if (now - shownAt < 200 || page == null || sensor == null) return;
            shownAt = now;
            var old = view.Image;
            view.Image = sensor.Shot();
            if (old != null) old.Dispose();
            Say();
        }

        void Say()
        {
            stop.Enabled = page != null;
            bool two = false, one = false;
            foreach (var s in sensors) { if (s.Shape == Shape.Two) two = true; if (s.Shape == Shape.One) one = true; }
            const string get2 = "\"Kinect for Windows Runtime 2.0\"", get1 = "\"Kinect for Windows SDK 1.8\"";
            state.Text = !two && !one ? "Microsoft's Kinect driver is not installed. Install " + get2 + " for a Kinect for Xbox One, or " + get1 + " for a Kinect for Xbox 360, from Microsoft, and start this program again."
                : sensor == null && problem != null ? problem
                : sensor == null ? "No Kinect found. "
                    + (two ? "A Kinect for Xbox One goes into a blue USB 3 port with its adapter. " : "For a Kinect for Xbox One install " + get2 + " from Microsoft. ")
                    + (one ? "A Kinect for Xbox 360 needs its power supply with the USB plug." : "For a Kinect for Xbox 360 install " + get1 + " from Microsoft.")
                : page == null ? "The " + sensor.Shape.Name + " is ready. In GateCape open VR chat, enter a room and choose Kinect under \"How the others see you\". Nothing is sent now."
                : people == 0 ? "VR chat is watching, but the Kinect sees nobody. Step back until it sees you from head to hips at least."
                : "Sending to VR chat (" + page + "): only what you see below.";
        }

        void Ui(Action a) { if (IsDisposed) return; try { if (InvokeRequired) BeginInvoke(a); else a(); } catch (ObjectDisposedException) { } catch (InvalidOperationException) { } }
    }
}
