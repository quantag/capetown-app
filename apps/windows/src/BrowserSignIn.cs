// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace CapeTown.Desktop;

/// <summary>
/// Signing in through the person's own browser, as Google asks of programs; passkeys work there and not in a
/// program's window. The page asks for it by opening /windows-signin/ with its public key. This class opens
/// that address in the browser together with a place where the answer can be left: a port on this computer
/// only (127.0.0.1) and a random path nobody else knows. One answer is taken, then the port is closed; after
/// ten minutes it is closed anyway.
///
/// The answer is encrypted to the page's key (apps/web/src/lib/windowsSignIn.ts). This program passes it on
/// and cannot read it.
/// </summary>
internal sealed partial class BrowserSignIn : IDisposable
{
    private const string PagePath = "/windows-signin/";
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(10);
    private const int LongestRequest = 16 * 1024;

    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CancellationTokenSource _stop = new(Lifetime);
    private readonly string _path = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    private readonly string _key;
    private readonly Action<string> _answered;
    private int _taken;

    [GeneratedRegex("^#k=([A-Za-z0-9_-]{87})\\z")]
    private static partial Regex Asked();

    [GeneratedRegex("^[A-Za-z0-9_-]{100,2000}\\z")]
    private static partial Regex Message();

    /// <summary>The page's key when this address is the site asking for a sign-in in the browser, else null.</summary>
    public static string? KeyIn(string? address)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var u) || $"{u.Scheme}://{u.Authority}" != Program.Origin || u.PathAndQuery != PagePath) return null;
        var m = Asked().Match(u.Fragment);
        return m.Success ? m.Groups[1].Value : null;
    }

    /// <param name="answered">Gets the answer: letters, digits, "-" and "_" only. Called on another thread.</param>
    public BrowserSignIn(string key, Action<string> answered)
    {
        _key = key;
        _answered = answered;
        _listener.Start();
        _ = Listen();
    }

    private int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;

    /// <summary>What to open in the browser. The part after # is not sent to any server.</summary>
    public string Address => $"{Program.Origin}{PagePath}#k={_key}&to={Port}.{_path}";

    /// <summary>Where the browser leaves the answer.</summary>
    public string ReturnAddress => $"http://127.0.0.1:{Port}/{_path}";

    private async Task Listen()
    {
        try
        {
            while (true)
            {
                // Each on its own: browsers open connections ahead and leave them silent.
                var client = await _listener.AcceptTcpClientAsync(_stop.Token);
                _ = Serve(client);
            }
        }
        catch (Exception e) when (e is OperationCanceledException or SocketException or ObjectDisposedException) { }
        finally { _listener.Stop(); }
    }

    private async Task Serve(TcpClient client)
    {
        using var _ = client;
        try
        {
            using var patience = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
            patience.CancelAfter(TimeSpan.FromSeconds(20));
            var stream = client.GetStream();
            var buffer = new byte[LongestRequest];
            var length = 0;
            while (length < buffer.Length)
            {
                var n = await stream.ReadAsync(buffer.AsMemory(length), patience.Token);
                if (n == 0) return;
                length += n;
                if (buffer.AsSpan(0, length).IndexOf("\r\n\r\n"u8) >= 0) break;
            }
            var message = Read(Encoding.ASCII.GetString(buffer, 0, length));
            if (message == null || Interlocked.Exchange(ref _taken, 1) != 0)
            {
                await stream.WriteAsync("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"u8.ToArray(), patience.Token);
                return;
            }
            // Back to the site at once, so the answer does not stay in the address bar.
            await stream.WriteAsync(Encoding.ASCII.GetBytes(
                $"HTTP/1.1 302 Found\r\nLocation: {Program.Origin}{PagePath}#done\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"), patience.Token);
            client.Client.Shutdown(SocketShutdown.Send);
            _answered(message);
            _stop.Cancel();
        }
        catch (Exception e) when (e is OperationCanceledException or IOException or SocketException or ObjectDisposedException) { }
    }

    private string? Read(string request)
    {
        var start = $"GET /{_path}?d=";
        if (!request.StartsWith(start, StringComparison.Ordinal)) return null;
        var end = request.IndexOf(' ', start.Length);
        if (end < 0 || !request.Contains($"\r\nHost: 127.0.0.1:{Port}\r\n", StringComparison.OrdinalIgnoreCase)) return null;
        var message = request[start.Length..end];
        return Message().IsMatch(message) ? message : null;
    }

    public void Dispose()
    {
        _stop.Cancel();
        _listener.Stop();
    }
}
