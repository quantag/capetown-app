// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace GateCape.Kinect
{
    /// <summary>
    /// The way to the page: a WebSocket that listens on this computer only (127.0.0.1) and hands the pictures to
    /// one page at a time. A browser tells truthfully which site a page belongs to (the Origin line), so only the
    /// messenger's own address is answered; every other site, and anything that names no site, is turned away
    /// before it gets a single byte. Nothing is ever read from the page but "is it still there".
    /// </summary>
    sealed class Wire : IDisposable
    {
        public const int Port = 47370;
        readonly HashSet<string> origins;
        readonly TcpListener listener = new TcpListener(IPAddress.Loopback, Port);
        readonly object gate = new object();
        readonly AutoResetEvent fresh = new AutoResetEvent(false);
        TcpClient page; volatile string hello; byte[] next; volatile bool closed;
        /// <summary>A page came or went; the argument is its site, or null.</summary>
        public event Action<string> Changed;
        /// <summary>The first words to the next page: they name the sensor that is plugged in now.</summary>
        public string Hello { set { hello = value; } }
        public bool Watched { get { lock (gate) return page != null; } }

        public Wire(IEnumerable<string> allowed, string helloText)
        {
            origins = new HashSet<string>(allowed, StringComparer.Ordinal);
            hello = helloText;
        }

        public void Start()
        {
            listener.Start(4);
            new Thread(Accept) { IsBackground = true, Name = "accept" }.Start();
            new Thread(Send) { IsBackground = true, Name = "send" }.Start();
        }

        /// <summary>The newest picture; one that was not sent yet is replaced, so a slow page never piles them up.</summary>
        public void Offer(byte[] frame) { if (!Watched) return; Interlocked.Exchange(ref next, frame); fresh.Set(); }

        void Accept()
        {
            while (!closed)
            {
                TcpClient c;
                try { c = listener.AcceptTcpClient(); } catch { return; }
                try
                {
                    c.NoDelay = true; c.ReceiveTimeout = 5000; c.SendTimeout = 5000;
                    var s = c.GetStream();
                    string origin, key;
                    if (!ReadRequest(s, out origin, out key)) { Refuse(s, "400 Bad Request"); c.Close(); continue; }
                    if (origin == null || !origins.Contains(origin)) { Refuse(s, "403 Forbidden"); c.Close(); continue; }
                    lock (gate) { if (page != null) { Refuse(s, "503 Service Unavailable"); c.Close(); continue; } }
                    string accept;
                    using (var sha = SHA1.Create()) accept = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                    var ok = Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
                    s.Write(ok, 0, ok.Length);
                    WriteFrame(s, 1, Encoding.UTF8.GetBytes(hello));
                    c.ReceiveTimeout = 0; c.SendTimeout = 4000;
                    lock (gate) page = c;
                    Changed?.Invoke(origin);
                    var mine = c;
                    new Thread(() => Listen(mine)) { IsBackground = true, Name = "listen" }.Start();
                }
                catch { try { c.Close(); } catch { } }
            }
        }

        /// <summary>The opening lines of the page's request: at most 8 KB, and it must ask for a WebSocket.</summary>
        static bool ReadRequest(NetworkStream s, out string origin, out string key)
        {
            origin = null; key = null;
            var buf = new byte[8192]; int n = 0;
            while (n < buf.Length)
            {
                int got = s.Read(buf, n, buf.Length - n);
                if (got <= 0) return false;
                n += got;
                if (n >= 4 && buf[n - 4] == 13 && buf[n - 3] == 10 && buf[n - 2] == 13 && buf[n - 1] == 10) break;
            }
            var lines = Encoding.ASCII.GetString(buf, 0, n).Split(new[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries);
            if (lines.Length == 0 || !lines[0].StartsWith("GET ", StringComparison.Ordinal)) return false;
            bool upgrade = false; int origins = 0;
            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':'); if (colon < 1) continue;
                string name = lines[i].Substring(0, colon).Trim().ToLowerInvariant(), value = lines[i].Substring(colon + 1).Trim();
                if (name == "origin") { origin = value; origins++; }
                else if (name == "sec-websocket-key") key = value;
                else if (name == "upgrade" && value.ToLowerInvariant() == "websocket") upgrade = true;
            }
            // Two Origin lines are no honest browser.
            if (origins > 1) origin = null;
            return upgrade && key != null && key.Length <= 64;
        }

        static void Refuse(NetworkStream s, string status)
        {
            try { var b = Encoding.ASCII.GetBytes("HTTP/1.1 " + status + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); s.Write(b, 0, b.Length); } catch { }
        }

        static void WriteFrame(NetworkStream s, int opcode, byte[] data)
        {
            var head = new byte[10]; int h;
            head[0] = (byte)(0x80 | opcode);
            if (data.Length < 126) { head[1] = (byte)data.Length; h = 2; }
            else if (data.Length < 65536) { head[1] = 126; head[2] = (byte)(data.Length >> 8); head[3] = (byte)data.Length; h = 4; }
            else { head[1] = 127; long len = data.Length; for (int i = 0; i < 8; i++) head[2 + i] = (byte)(len >> (8 * (7 - i))); h = 10; }
            s.Write(head, 0, h); s.Write(data, 0, data.Length);
        }

        /// <summary>What the page sends is not looked at, except that it closed. Anything large ends the line.</summary>
        void Listen(TcpClient c)
        {
            try
            {
                var s = c.GetStream(); var head = new byte[2]; var rest = new byte[4 + 125];
                while (!closed)
                {
                    if (!Fill(s, head, 2)) break;
                    int opcode = head[0] & 15, len = head[1] & 127;
                    if ((head[1] & 128) == 0 || len > 125) break;
                    if (!Fill(s, rest, 4 + len)) break;
                    if (opcode == 8) break;
                    if (opcode == 9) { var pong = new byte[len]; for (int i = 0; i < len; i++) pong[i] = (byte)(rest[4 + i] ^ rest[i % 4]); lock (c) WriteFrame(s, 10, pong); }
                }
            }
            catch { }
            Drop(c);
        }
        static bool Fill(NetworkStream s, byte[] b, int n) { int at = 0; while (at < n) { int got = s.Read(b, at, n - at); if (got <= 0) return false; at += got; } return true; }

        void Send()
        {
            while (!closed)
            {
                fresh.WaitOne(1000);
                var frame = Interlocked.Exchange(ref next, null);
                TcpClient c; lock (gate) c = page;
                if (frame == null || c == null) continue;
                try { lock (c) WriteFrame(c.GetStream(), 2, frame); } catch { Drop(c); }
            }
        }

        void Drop(TcpClient c)
        {
            bool was;
            lock (gate) { was = page == c; if (was) page = null; }
            try { c.Close(); } catch { }
            if (was) Changed?.Invoke(null);
        }

        /// <summary>Sends the page away (the Stop button).</summary>
        public void Hang() { TcpClient c; lock (gate) c = page; if (c != null) Drop(c); }

        public void Dispose() { closed = true; try { listener.Stop(); } catch { } Hang(); fresh.Set(); }
    }
}
