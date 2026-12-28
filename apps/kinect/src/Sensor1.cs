// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
using System;
using System.Collections;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

namespace GateCape.Kinect
{
    /// <summary>
    /// Reads the first Kinect (Kinect for Xbox 360, Kinect for Windows) with Microsoft's driver for it, the
    /// "Kinect for Windows SDK 1.8", and makes the same picture for the page as the reader of the second Kinect:
    /// for every point of the depth camera (640 x 480) its distance and its colour, and only where the sensor
    /// recognises a person.
    ///
    /// Microsoft's library for the first Kinect has the same name as the one for the second ("Microsoft.Kinect"),
    /// and a program can be compiled against one of the two only. So this reader names nothing of it at compile
    /// time: it loads the library that is installed and calls it by the names of its parts. A name that is not
    /// there is said in the window, in words, and never guessed around.
    /// </summary>
    sealed class Sensor1 : ISource
    {
        const int W = 640, H = 480;
        // The first Kinect marks, in the three lowest bits of every distance, which person a point belongs to (0 nobody).
        const int PersonBits = 3, PersonMask = 7;
        readonly Assembly lib;
        readonly Type sensors, depthKind, colourKind, pointKind;
        readonly object depthFormat, colourFormat;
        object kinect, depthStream, colourStream, bodyStream, mapper;
        MethodInfo map; bool mapOld;
        Array where, pixels;
        readonly short[] depth = new short[W * H];
        readonly byte[] colour = new byte[W * H * 4];
        bool haveColour;
        readonly Bitmap picture = new Bitmap(W, H, PixelFormat.Format32bppRgb);
        readonly Pack pack = new Pack();
        short upX, upY = 10000, upZ; ushort height; int count;
        Thread worker; volatile bool closed; string said;
        public event Action<byte[], int> Frame;
        public event Action<bool> Available;
        public event Action<string> Problem;
        public Func<bool> Wanted { get; set; } = () => true;
        public Bitmap Shot() { lock (picture) return (Bitmap)picture.Clone(); }
        public Shape Shape { get { return Shape.One; } }

        /// <summary>Microsoft's library for the first Kinect where it is installed, or null.</summary>
        public static Assembly Find()
        {
            foreach (var v in new[] { new Version(1, 8, 0, 0), new Version(1, 7, 0, 0), new Version(1, 6, 0, 0), new Version(1, 5, 0, 0), new Version(1, 0, 0, 0) })
            {
                // Where Windows does not find it by itself, Program's AssemblyResolve looks in the folders of the kit.
                try { var a = Assembly.Load("Microsoft.Kinect, Version=" + v + ", Culture=neutral, PublicKeyToken=31bf3856ad364e35"); if (a != null && a.GetName().Version.Major == 1) return a; }
                catch (FileNotFoundException) { } catch (FileLoadException) { } catch (BadImageFormatException) { }
            }
            return null;
        }

        public Sensor1(Assembly library)
        {
            lib = library;
            sensors = Kind("KinectSensor"); depthKind = Kind("DepthImageFormat"); colourKind = Kind("ColorImageFormat"); pointKind = Kind("ColorImagePoint");
            depthFormat = Enum.Parse(depthKind, "Resolution640x480Fps30");
            colourFormat = Enum.Parse(colourKind, "RgbResolution640x480Fps30");
            // A point of the colour picture is two whole numbers, x then y: they are read straight from memory below.
            if (Marshal.SizeOf(pointKind) != 8) throw new InvalidOperationException("ColorImagePoint is not two whole numbers");
        }
        Type Kind(string name) { var t = lib.GetType("Microsoft.Kinect." + name, false); if (t == null) throw new InvalidOperationException("Microsoft.Kinect." + name + " is missing"); return t; }

        public void Start()
        {
            worker = new Thread(Run) { IsBackground = true, Name = "kinect 1" };
            worker.Start();
        }

        // The parts of Microsoft's library, by name.
        static object Get(object of, string name)
        {
            var p = of.GetType().GetProperty(name, BindingFlags.Public | BindingFlags.Instance);
            if (p == null) throw new MissingMemberException(of.GetType().Name, name);
            return p.GetValue(of, null);
        }
        static MethodInfo Way(Type of, string name, params Type[] takes)
        {
            var m = of.GetMethod(name, BindingFlags.Public | BindingFlags.Instance, null, takes, null);
            if (m == null) throw new MissingMemberException(of.Name, name);
            return m;
        }
        static object Do(object of, string name, params object[] with)
        {
            var takes = new Type[with.Length];
            for (int i = 0; i < with.Length; i++) takes[i] = with[i].GetType();
            try { return Way(of.GetType(), name, takes).Invoke(of, with); }
            catch (TargetInvocationException e) when (e.InnerException != null) { System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(e.InnerException).Throw(); throw; }
        }

        void Run()
        {
            while (!closed)
            {
                try
                {
                    if (kinect == null) { if (!Plug()) { Thread.Sleep(1000); continue; } }
                    if (Get(kinect, "Status").ToString() != "Connected") { Unplug(); continue; }
                    Say(null);
                    Floor();
                    // Without a page nothing is worked out; the sensor's pictures are let go by.
                    if (!Wanted()) { Thread.Sleep(150); continue; }
                    if (!Depth()) continue;
                    Colour();
                    // The sensor gives 30 pictures a second; every second one is enough for a figure and halves the work.
                    if ((++count & 1) == 1 || !haveColour) continue;
                    Make();
                }
                catch (Exception e) when (!closed)
                {
                    // Said in the window, and tried again after a pause: a sensor that was pulled out answers so too.
                    Say(e is IOException ? "Another program is using the Kinect for Xbox 360. Close it."
                        : e is MissingMemberException ? "The installed driver of the Kinect for Xbox 360 lacks a part this program needs (" + e.Message + "). Install \"Kinect for Windows SDK 1.8\" from Microsoft."
                        : "The Kinect for Xbox 360 does not answer as expected (" + e.GetType().Name + ": " + e.Message + ").");
                    Unplug();
                    Thread.Sleep(2000);
                }
            }
            Unplug();
        }
        void Say(string what) { if (what == said) return; said = what; Problem?.Invoke(what); }

        /// <summary>Takes the first sensor that is plugged in and has power, and starts its three streams.</summary>
        bool Plug()
        {
            var list = sensors.GetProperty("KinectSensors", BindingFlags.Public | BindingFlags.Static);
            if (list == null) throw new MissingMemberException("KinectSensor", "KinectSensors");
            object found = null;
            foreach (var s in (IEnumerable)list.GetValue(null, null)) if (Get(s, "Status").ToString() == "Connected") { found = s; break; }
            if (found == null) return false;
            colourStream = Get(found, "ColorStream"); depthStream = Get(found, "DepthStream"); bodyStream = Get(found, "SkeletonStream");
            Do(colourStream, "Enable", colourFormat);
            Do(depthStream, "Enable", depthFormat);
            // The sensor tells which points belong to a person only while it also follows people.
            Do(bodyStream, "Enable");
            // Which point of the colour picture belongs to a point of the depth picture: the sensor's own way of
            // the first versions of the driver, or its newer one.
            where = Array.CreateInstance(pointKind, W * H);
            var old = sensors.GetMethod("MapDepthFrameToColorFrame", BindingFlags.Public | BindingFlags.Instance, null, new[] { depthKind, typeof(short[]), colourKind, where.GetType() }, null);
            if (old != null) { map = old; mapOld = true; mapper = found; pixels = null; }
            else
            {
                var pixel = lib.GetType("Microsoft.Kinect.DepthImagePixel", false);
                if (pixel == null) throw new MissingMemberException("KinectSensor", "MapDepthFrameToColorFrame");
                pixels = Array.CreateInstance(pixel, W * H);
                mapper = Get(found, "CoordinateMapper");
                map = Way(mapper.GetType(), "MapDepthFrameToColorFrame", depthKind, pixels.GetType(), colourKind, where.GetType());
                mapOld = false;
            }
            Do(found, "Start");
            kinect = found; haveColour = false; height = 0;
            Available?.Invoke(true);
            return true;
        }

        void Unplug()
        {
            var k = kinect; kinect = null;
            if (k == null) return;
            try { Do(k, "Stop"); } catch (Exception) { }
            Available?.Invoke(false);
        }

        /// <summary>Which way is up as the sensor sees it, and how high it is over the floor.</summary>
        void Floor()
        {
            var f = Do(bodyStream, "OpenNextFrame", 0);
            if (f == null) return;
            using ((IDisposable)f)
            {
                var plane = Get(f, "FloorClipPlane") as Tuple<float, float, float, float>;
                // The sensor's own x grows to its left; the turned picture's x grows to the right.
                if (plane != null && plane.Item4 > 0.2f && plane.Item4 < 3f && plane.Item2 > 0.5f) { upX = (short)Math.Round(-plane.Item1 * 10000); upY = (short)Math.Round(plane.Item2 * 10000); upZ = (short)Math.Round(plane.Item3 * 10000); height = (ushort)Math.Round(plane.Item4 * 1000); }
                else height = 0;
            }
        }

        bool Depth()
        {
            var f = Do(depthStream, "OpenNextFrame", 100);
            if (f == null) return false;
            using ((IDisposable)f)
            {
                if ((int)Get(f, "Width") != W || (int)Get(f, "Height") != H || (int)Get(f, "PixelDataLength") != W * H) return false;
                Do(f, "CopyPixelDataTo", depth);
                if (!mapOld) Do(f, "CopyDepthImagePixelDataTo", pixels);
            }
            return true;
        }

        void Colour()
        {
            var f = Do(colourStream, "OpenNextFrame", 0);
            if (f == null) return;
            using ((IDisposable)f)
            {
                if ((int)Get(f, "PixelDataLength") != colour.Length) return;
                Do(f, "CopyPixelDataTo", colour);
                haveColour = true;
            }
        }

        void Make()
        {
            try { map.Invoke(mapper, mapOld ? new object[] { depthFormat, depth, colourFormat, where } : new object[] { depthFormat, pixels, colourFormat, where }); }
            catch (TargetInvocationException e) when (e.InnerException != null) { System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(e.InnerException).Throw(); throw; }

            var seen = new bool[PersonMask + 1]; int people = 0;
            var mm = new byte[W * H * 2];
            byte[] frame;
            var pin = GCHandle.Alloc(where, GCHandleType.Pinned);
            lock (picture)
            {
                var bits = picture.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.WriteOnly, PixelFormat.Format32bppRgb);
                try
                {
                    unsafe
                    {
                        int* at = (int*)pin.AddrOfPinnedObject();
                        for (int y = 0; y < H; y++)
                        {
                            uint* row = (uint*)((byte*)bits.Scan0 + y * bits.Stride);
                            for (int x = 0; x < W; x++)
                            {
                                // The first Kinect shows its pictures as a mirror does, like the second: turned left to right.
                                int from = y * W + (W - 1 - x), to = y * W + x;
                                uint pixel = 0; int far = 0;
                                int v = (ushort)depth[from], person = v & PersonMask, d = v >> PersonBits;
                                if (person != 0 && d >= 400 && d <= 8000)
                                {
                                    int px = at[from * 2], py = at[from * 2 + 1];
                                    if (px >= 0 && px < W && py >= 0 && py < H)
                                    {
                                        int c = (py * W + px) * 4;
                                        pixel = (uint)(colour[c] | (colour[c + 1] << 8) | (colour[c + 2] << 16));
                                        far = d;
                                        if (!seen[person]) { seen[person] = true; people++; }
                                    }
                                }
                                row[x] = pixel;
                                mm[to * 2] = (byte)far; mm[to * 2 + 1] = (byte)(far >> 8);
                            }
                        }
                    }
                }
                finally { picture.UnlockBits(bits); pin.Free(); }
                frame = pack.Frame(picture, mm, upX, upY, upZ, height);
            }
            Frame?.Invoke(frame, people);
        }

        public void Dispose()
        {
            closed = true;
            try { if (worker != null && !worker.Join(1500)) { var k = kinect; if (k != null) Do(k, "Stop"); } } catch (Exception) { }
        }
    }
}
