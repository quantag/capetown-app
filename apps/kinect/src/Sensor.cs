// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Kinect;

namespace GateCape.Kinect
{
    /// <summary>The picture of the Kinect's depth camera: its size, and how wide and high it sees, in degrees.</summary>
    static class Shape { public const int W = 512, H = 424; public const double Wide = 70.6, High = 60.0; }

    /// <summary>
    /// What the window knows of a sensor. Microsoft's library is named only in the class behind this, so the
    /// window can open and say what is missing on a computer where the driver is not installed.
    /// </summary>
    interface ISource : IDisposable
    {
        event Action<byte[], int> Frame;
        event Action<bool> Available;
        Func<bool> Wanted { get; set; }
        Bitmap Picture { get; }
        void Start();
    }

    /// <summary>
    /// Reads the Kinect for Xbox One with Microsoft's driver (Kinect for Windows Runtime 2.0) and makes of each moment
    /// one picture for the page: for every point of the depth camera (512 x 424) its distance and its colour, and
    /// only where the sensor recognises a person. The room behind the person never leaves this program.
    /// The Kinect shows its pictures as a mirror does; they are turned here, so the figure is seen as a camera sees.
    /// </summary>
    sealed class Sensor : ISource
    {
        public const int W = Shape.W, H = Shape.H;
        const int Head = 20;
        KinectSensor kinect; MultiSourceFrameReader reader; CoordinateMapper mapper;
        readonly ushort[] depth = new ushort[W * H];
        readonly byte[] who = new byte[W * H];
        readonly ColorSpacePoint[] where = new ColorSpacePoint[W * H];
        byte[] colour; int cw, ch;
        readonly Bitmap picture = new Bitmap(W, H, PixelFormat.Format32bppRgb);
        readonly ImageCodecInfo jpeg = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
        readonly EncoderParameters quality = new EncoderParameters(1);
        short upX, upY = 10000, upZ; ushort height; int count;
        /// <summary>A picture is ready: the bytes for the page, and how many people are in it.</summary>
        public event Action<byte[], int> Frame;
        /// <summary>The sensor was plugged in or pulled out.</summary>
        public event Action<bool> Available;
        /// <summary>Whether a picture is wanted at all; without a page nothing is worked out.</summary>
        public Func<bool> Wanted { get; set; } = () => true;
        public Bitmap Picture { get { return picture; } }

        public void Start()
        {
            quality.Param[0] = new EncoderParameter(Encoder.Quality, 82L);
            kinect = KinectSensor.GetDefault();
            if (kinect == null) throw new InvalidOperationException("no sensor");
            mapper = kinect.CoordinateMapper;
            kinect.IsAvailableChanged += (s, e) => Available?.Invoke(e.IsAvailable);
            reader = kinect.OpenMultiSourceFrameReader(FrameSourceTypes.Color | FrameSourceTypes.Depth | FrameSourceTypes.BodyIndex | FrameSourceTypes.Body);
            reader.MultiSourceFrameArrived += Arrived;
            kinect.Open();
        }

        void Arrived(object sender, MultiSourceFrameArrivedEventArgs e)
        {
            // The sensor gives 30 pictures a second; every second one is enough for a figure and halves the work.
            if ((++count & 1) == 1) return;
            var all = e.FrameReference.AcquireFrame();
            if (all == null) return;
            using (var b = all.BodyFrameReference.AcquireFrame())
            {
                if (b != null)
                {
                    // Which way is up as the sensor sees it, and how high it is over the floor. The sensor's own x
                    // grows to its left; the turned picture's x grows to the right.
                    var f = b.FloorClipPlane;
                    if (f.W > 0.2f && f.W < 3f && f.Y > 0.5f) { upX = (short)Math.Round(-f.X * 10000); upY = (short)Math.Round(f.Y * 10000); upZ = (short)Math.Round(f.Z * 10000); height = (ushort)Math.Round(f.W * 1000); }
                    else height = 0;
                }
            }
            if (!Wanted()) return;
            using (var d = all.DepthFrameReference.AcquireFrame())
            using (var i = all.BodyIndexFrameReference.AcquireFrame())
            using (var c = all.ColorFrameReference.AcquireFrame())
            {
                if (d == null || i == null || c == null) return;
                if (d.FrameDescription.Width != W || d.FrameDescription.Height != H) return;
                d.CopyFrameDataToArray(depth);
                i.CopyFrameDataToArray(who);
                cw = c.FrameDescription.Width; ch = c.FrameDescription.Height;
                if (colour == null || colour.Length != cw * ch * 4) colour = new byte[cw * ch * 4];
                c.CopyConvertedFrameDataToArray(colour, ColorImageFormat.Bgra);
            }
            mapper.MapDepthFrameToColorSpace(depth, where);

            var seen = new bool[6]; int people = 0;
            var bits = picture.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.WriteOnly, PixelFormat.Format32bppRgb);
            var mm = new byte[W * H * 2];
            try
            {
                unsafe
                {
                    for (int y = 0; y < H; y++)
                    {
                        uint* row = (uint*)((byte*)bits.Scan0 + y * bits.Stride);
                        for (int x = 0; x < W; x++)
                        {
                            // Turned left to right.
                            int from = y * W + (W - 1 - x), to = y * W + x;
                            uint pixel = 0; ushort far = 0;
                            byte person = who[from];
                            if (person < 6 && depth[from] >= 400 && depth[from] <= 8000)
                            {
                                var p = where[from];
                                int px = (int)Math.Floor(p.X + 0.5f), py = (int)Math.Floor(p.Y + 0.5f);
                                if (px >= 0 && px < cw && py >= 0 && py < ch)
                                {
                                    int at = (py * cw + px) * 4;
                                    pixel = (uint)(colour[at] | (colour[at + 1] << 8) | (colour[at + 2] << 16));
                                    far = depth[from];
                                    if (!seen[person]) { seen[person] = true; people++; }
                                }
                            }
                            row[x] = pixel;
                            mm[to * 2] = (byte)far; mm[to * 2 + 1] = (byte)(far >> 8);
                        }
                    }
                }
            }
            finally { picture.UnlockBits(bits); }

            byte[] colours;
            using (var ms = new MemoryStream(48 * 1024)) { picture.Save(ms, jpeg, quality); colours = ms.ToArray(); }
            var frame = new byte[Head + colours.Length + mm.Length];
            frame[0] = (byte)'G'; frame[1] = (byte)'C'; frame[2] = (byte)'S'; frame[3] = (byte)'1';
            Put16(frame, 4, W); Put16(frame, 6, H);
            frame[8] = (byte)colours.Length; frame[9] = (byte)(colours.Length >> 8); frame[10] = (byte)(colours.Length >> 16); frame[11] = (byte)(colours.Length >> 24);
            Put16(frame, 12, (ushort)upX); Put16(frame, 14, (ushort)upY); Put16(frame, 16, (ushort)upZ); Put16(frame, 18, height);
            Buffer.BlockCopy(colours, 0, frame, Head, colours.Length);
            Buffer.BlockCopy(mm, 0, frame, Head + colours.Length, mm.Length);
            Frame?.Invoke(frame, people);
        }
        static void Put16(byte[] b, int at, int v) { b[at] = (byte)v; b[at + 1] = (byte)(v >> 8); }

        public void Dispose()
        {
            try { if (reader != null) reader.Dispose(); } catch { }
            try { if (kinect != null && kinect.IsOpen) kinect.Close(); } catch { }
        }
    }
}
