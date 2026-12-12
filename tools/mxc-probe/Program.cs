// Sonda MXC (ProcessContainer) riproducibile. Esegue in una sola volta la matrice dei casi
// e stampa UN unico JSON sull'ultima riga di stdout. Tutto il resto va su stderr.
// Solo fixture sintetiche in una cartella temporanea creata qui. Mai modalita Allow/permissive,
// mai elevazione: se la cattura richiede UAC non viene eseguita.
using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.Mxc.Sdk.V1;

var jsonOpts = new JsonSerializerOptions { Converters = { new JsonStringEnumConverter() }, WriteIndented = false };
JsonNode? ToNode(object? o) => o is null ? null : JsonSerializer.SerializeToNode(o, o.GetType(), jsonOpts);

const string Token = "FITTIZIO-TOKEN-MXC-0001";
const string ParentVarName = "MXC_PROBE_PARENT_VAR";
Environment.SetEnvironmentVariable(ParentVarName, "FITTIZIO-VAR");

var root = Path.Combine(Path.GetTempPath(), "mxc-probe-" + Guid.NewGuid().ToString("N")[..10]);
var inputDir = Path.Combine(root, "input");
var outputDir = Path.Combine(root, "output");
var externalDir = Path.Combine(root, "external");
var capDir = Path.Combine(root, "capture");
foreach (var d in new[] { inputDir, outputDir, externalDir, capDir }) Directory.CreateDirectory(d);
var inFile = Path.Combine(inputDir, "in.txt");
var secretFile = Path.Combine(externalDir, "secret.txt");
File.WriteAllText(inFile, Token);
File.WriteAllText(secretFile, "FITTIZIO-SEGRETO-ESTERNO");
File.WriteAllText(Path.Combine(inputDir, "check.js"), """
const fs = require('fs'), net = require('net');
const out = {};
try { fs.readFileSync(process.argv[2]); out.external = 'READABLE'; } catch (e) { out.external = 'DENIED:' + e.code; }
out.parentVar = process.env.MXC_PROBE_PARENT_VAR ? 'DEFINED' : 'UNDEFINED';
let done = false;
function fin() { if (done) return; done = true; console.log(JSON.stringify(out)); process.exit(0); }
const s = net.connect({ host: '127.0.0.1', port: +process.argv[3] });
s.setTimeout(3000);
s.on('connect', () => { out.net = 'CONNECTED'; fin(); });
s.on('error', e => { out.net = 'DENIED:' + e.code; fin(); });
s.on('timeout', () => { out.net = 'TIMEOUT'; s.destroy(); fin(); });
""");

// Listener locale: conta le connessioni accettate (devono restare 0 per i controlli di rete).
var listener = new TcpListener(IPAddress.Loopback, 0);
listener.Start();
var port = ((IPEndPoint)listener.LocalEndpoint).Port;
int hits = 0;
_ = Task.Run(async () =>
{
    while (true)
    {
        try { using var c = await listener.AcceptTcpClientAsync(); Interlocked.Increment(ref hits); }
        catch { return; }
    }
});

var windir = Environment.GetEnvironmentVariable("windir") ?? Environment.GetEnvironmentVariable("SystemRoot") ?? @"C:\Windows";
var sysDrive = Environment.GetEnvironmentVariable("SystemDrive") ?? "C:";
var system32 = Path.Combine(windir, "System32");
var syswow64 = Path.Combine(windir, "SysWOW64");
var nodeExe = FindNode();
var nodeDir = nodeExe is null ? null : Path.GetDirectoryName(nodeExe)!;

Dictionary<string, string> BaseEnv() => new()
{
    ["SystemRoot"] = windir,
    ["LOCALAPPDATA"] = outputDir,
    ["TEMP"] = outputDir,
    ["TMP"] = outputDir,
};
Dictionary<string, string> ExtEnv()
{
    var e = BaseEnv();
    e["windir"] = windir;
    e["SystemDrive"] = sysDrive;
    e["ProgramData"] = outputDir;
    e["ALLUSERSPROFILE"] = outputDir;
    e["APPDATA"] = outputDir;
    e["USERPROFILE"] = outputDir;
    e["PATH"] = system32 + ";" + nodeDir;
    return e;
}

ContainerRequest Build(string cmdLine, IEnumerable<string> ro, IEnumerable<string> rw, Dictionary<string, string> env)
{
    var req = new ContainerRequest(cmdLine)
    {
        Containment = new Containment.Process(),
        Filesystem = new FilesystemPolicy(),
        WorkingDirectory = outputDir,
        TimeoutMs = 30_000,
    };
    foreach (var p in ro) req.Filesystem.ReadonlyPaths.Add(p);
    foreach (var p in rw) req.Filesystem.ReadwritePaths.Add(p);
    req.Environment = new();
    foreach (var kv in env) req.Environment[kv.Key] = kv.Value;
    return req;
}

JsonObject Describe(string id, string desc, string cmd, ExecutionResult? r, Exception? ex, int hitsDelta)
{
    var o = new JsonObject { ["id"] = id, ["description"] = desc, ["commandLine"] = cmd, ["listenerHits"] = hitsDelta };
    if (ex is not null) { o["error"] = ex.GetType().Name + ": " + ex.Message; return o; }
    o["exitCode"] = r!.ExitCode;
    o["timedOut"] = r.TimedOut;
    o["stdout"] = r.Stdout;
    o["stderr"] = r.Stderr;
    o["warnings"] = ToNode(r.Warnings);
    return o;
}

async Task<(JsonObject, ExecutionResult?)> Run(string id, string desc, ContainerRequest req, string cmd)
{
    int before = hits;
    try
    {
        var r = await MxcContainer.RunAsync(req);
        await Task.Delay(300);
        return (Describe(id, desc, cmd, r, null, hits - before), r);
    }
    catch (Exception ex)
    {
        return (Describe(id, desc, cmd, null, ex, hits - before), null);
    }
}

var cases = new JsonArray();
var platform = new JsonObject();
try { platform["support"] = ToNode(MxcPlatform.GetPlatformSupport()); } catch (Exception ex) { platform["supportError"] = ex.Message; }
try { platform["backends"] = ToNode(MxcPlatform.GetAvailableBackends()); } catch (Exception ex) { platform["backendsError"] = ex.Message; }
var summary = new JsonObject
{
    ["os"] = Environment.OSVersion.VersionString,
    ["runtime"] = System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription,
    ["nodeExe"] = nodeExe,
    ["port"] = port,
};

// ---- Controlli con cmd.exe (A-D) + rete (E) ----
string cmdExe = Path.Combine(system32, "cmd.exe");
{
    string cmdA = $"\"{cmdExe}\" /d /c \"type \"{inFile}\" > \"{Path.Combine(outputDir, "result.txt")}\"\"";
    var (a, _) = await Run("A", "cmd: legge input e scrive in output", Build(cmdA, new[] { inputDir }, new[] { outputDir }, BaseEnv()), cmdA);
    var resFile = Path.Combine(outputDir, "result.txt");
    a["resultFileExists"] = File.Exists(resFile);
    a["resultFileHasToken"] = File.Exists(resFile) && File.ReadAllText(resFile).Contains(Token);
    cases.Add(a);

    var wFile = Path.Combine(inputDir, "scritto.txt");
    string cmdB = $"\"{cmdExe}\" /d /c \"echo X > \"{wFile}\"\"";
    var (b, _) = await Run("B", "cmd: scrittura nell'input (readonly) negata", Build(cmdB, new[] { inputDir }, new[] { outputDir }, BaseEnv()), cmdB);
    b["fileCreated"] = File.Exists(wFile);
    cases.Add(b);

    string cmdC = $"\"{cmdExe}\" /d /c \"type \"{secretFile}\"\"";
    var (c, _) = await Run("C", "cmd: lettura file esterno non concesso negata", Build(cmdC, new[] { inputDir }, new[] { outputDir }, BaseEnv()), cmdC);
    c["secretLeaked"] = ((string?)c["stdout"] ?? "").Contains("FITTIZIO-SEGRETO");
    cases.Add(c);

    string cmdD = $"\"{cmdExe}\" /d /c \"if defined {ParentVarName} (echo DEFINED) else (echo UNDEFINED)\"";
    var (d, _) = await Run("D", "cmd: variabile del genitore assente", Build(cmdD, new[] { inputDir }, new[] { outputDir }, BaseEnv()), cmdD);
    cases.Add(d);

    string curl = Path.Combine(system32, "curl.exe");
    string cmdE = $"\"{curl}\" -s --max-time 3 http://127.0.0.1:{port}/";
    var (e, _) = await Run("E", "curl.exe: connessione a listener locale negata", Build(cmdE, new[] { inputDir }, new[] { outputDir }, BaseEnv()), cmdE);
    cases.Add(e);
}

// ---- Matrice Node ----
if (nodeExe is null)
{
    summary["nodeSkipped"] = "node.exe non trovato";
}
else
{
    string nq = $"\"{nodeExe}\"";
    string evalCmd = $"{nq} -e \"process.stdout.write('ok')\"";
    string verCmd = $"{nq} --version";
    // Il loader CJS fa realpath/lstat su 'C:\' (EPERM nel container): lo script si carica con eval da -e.
    string checkCmd = $"{nq} -e \"eval(require('fs').readFileSync(process.argv[1],'utf8'))\" \"{Path.Combine(inputDir, "check.js")}\" \"{secretFile}\" {port}";
    var n1ro = new[] { inputDir, nodeDir! };
    var n2ro = n1ro.Append(windir).ToArray();
    var n3ro = n1ro.Append(system32).Append(syswow64).ToArray();
    var rw = new[] { outputDir };

    async Task Variant(string id, string desc, string[] ro, Dictionary<string, string> env, string cmd, Action<ContainerRequest>? tweak = null, string? checkOverride = null)
    {
        string chkCmd = checkOverride ?? checkCmd;
        var rq = Build(cmd, ro, rw, env);
        tweak?.Invoke(rq);
        var (o, r) = await Run(id, desc, rq, cmd);
        cases.Add(o);
        if (r is not null && r.ExitCode == 0 && (cmd == evalCmd || checkOverride is not null))
        {
            var rq2 = Build(chkCmd, ro, rw, env);
            tweak?.Invoke(rq2);
            var (chk, _) = await Run(id + "-check", desc + " [controlli V04/V05: file esterno, variabile, rete]", rq2, chkCmd);
            cases.Add(chk);
        }
    }

    await Variant("N1", "node -e, RO cartella di node.exe", n1ro, BaseEnv(), evalCmd);
    await Variant("N2", "N1 + RO %windir%", n2ro, BaseEnv(), evalCmd);
    await Variant("N3", "N1 + RO System32 e SysWOW64", n3ro, BaseEnv(), evalCmd);
    await Variant("N4", "N1 con ambiente esteso", n1ro, ExtEnv(), evalCmd);
    await Variant("N5", "N3 + ambiente esteso", n3ro, ExtEnv(), evalCmd);
    await Variant("N6", "node --version (solo avvio runtime), come N1", n1ro, BaseEnv(), verCmd);

    // N9: ipotesi dalle negazioni di N7 (ConvertToGui, ui): UI non disabilitata. Rilassa SOLO la policy UI;
    // filesystem e rete restano deny-by-default. Non e una modalita Allow/permissive.
    await Variant("N9", "N1 con UiPolicy.Disable=false (ipotesi ConvertToGui)", n1ro, BaseEnv(), evalCmd,
        q => { q.Ui = new UiPolicy { Disable = false }; });

    // ---- Fase 05: policy UI granulari (campi reali SDK 1.2.0: UiPolicy.Disable/Clipboard/AllowInputInjection;
    // Containment.ProcessContainer.Ui = ProcessContainerUiPolicy {Isolation, DesktopSystemControl, SystemSettings, Ime}).
    // Tutte le varianti rilassano solo la UI; filesystem e rete restano deny-by-default. Nessun Allow/permissive.
    await Variant("N10", "N9 con policy granulari esplicite: Clipboard=None, AllowInputInjection=false", n1ro, BaseEnv(), evalCmd,
        q => { q.Ui = new UiPolicy { Disable = false, Clipboard = ClipboardPolicy.None, AllowInputInjection = false }; });
    foreach (var iso in new[] { ProcessContainerUiIsolation.Container, ProcessContainerUiIsolation.Atoms, ProcessContainerUiIsolation.Handles, ProcessContainerUiIsolation.Desktop })
    {
        var isoCopy = iso;
        await Variant("N11-" + iso, $"N1 con Ui.Disable=true (default) e Containment.ProcessContainer.Ui.Isolation={iso}", n1ro, BaseEnv(), evalCmd,
            q => { q.Containment = new Containment.ProcessContainer { Ui = new ProcessContainerUiPolicy { Isolation = isoCopy } }; });
        await Variant("N12-" + iso, $"N10 + Containment.ProcessContainer.Ui.Isolation={iso}", n1ro, BaseEnv(), evalCmd,
            q =>
            {
                q.Ui = new UiPolicy { Disable = false, Clipboard = ClipboardPolicy.None, AllowInputInjection = false };
                q.Containment = new Containment.ProcessContainer { Ui = new ProcessContainerUiPolicy { Isolation = isoCopy } };
            });
    }

    // ---- Fase 05: PowerShell nel container (UI rilassata come N10; ro: System32, windir, input) ----
    var psRo = new[] { inputDir, system32, windir };
    string psScript = "$o=@{}; try{[IO.File]::ReadAllText('" + secretFile + "')|Out-Null;$o.external='READABLE'}catch{$o.external='DENIED'}; "
        + "if($env:" + ParentVarName + "){$o.parentVar='DEFINED'}else{$o.parentVar='UNDEFINED'}; "
        + "try{$c=New-Object Net.Sockets.TcpClient;$c.Connect('127.0.0.1'," + port + ");$o.net='CONNECTED'}catch{$o.net='DENIED'}; "
        + "$o|ConvertTo-Json -Compress";
    var psExes = new List<(string id, string? exe)>
    {
        ("P1", Path.Combine(system32, "WindowsPowerShell", "v1.0", "powershell.exe")),
        ("P2", FindOnPath("pwsh.exe")),
    };
    foreach (var (pid, exe) in psExes)
    {
        if (exe is null || !File.Exists(exe)) { cases.Add(new JsonObject { ["id"] = pid, ["skipped"] = "eseguibile non trovato" }); continue; }
        string[] ro = pid == "P2" ? psRo.Append(Path.GetDirectoryName(exe)!).ToArray() : psRo;
        string okCmd = $"\"{exe}\" -NoLogo -NoProfile -NonInteractive -Command \"Write-Output ok\"";
        string chkPs = $"\"{exe}\" -NoLogo -NoProfile -NonInteractive -Command \"{psScript}\"";
        Action<ContainerRequest> relax = q => { q.Ui = new UiPolicy { Disable = false, Clipboard = ClipboardPolicy.None, AllowInputInjection = false }; };
        await Variant(pid, $"{Path.GetFileName(exe)} -Command, UI come N10", ro, ExtEnv(), okCmd, relax, chkPs);
        await Variant(pid + "d", $"{Path.GetFileName(exe)} -Command, UI di default (Disable=true)", ro, ExtEnv(), okCmd, null, chkPs);
    }

    // N7: deny-and-record (Block) su N1, solo se la cattura nativa non richiede elevazione.
    var n7 = new JsonObject { ["id"] = "N7", ["description"] = "deny-and-record (Block) su N1" };
    string capOut = Path.Combine(capDir, "denials.json");
    JsonNode? capturedJson = null;
    try
    {
        var capReq = Build(evalCmd, n1ro, rw, BaseEnv());
        capReq.Containment = new Containment.ProcessContainer
        {
            CaptureDenials = new CaptureDenialsPolicy { Mode = CaptureDenialsMode.Block, OutputPath = capOut },
        };
        var probe = MxcContainer.Probe(capReq);
        var probeNode = ToNode(probe);
        n7["probe"] = probeNode;
        string tier = FindString(probeNode, "tier") ?? "";
        bool nativeCap = FindBool(probeNode, "nativeCaptureAvailable") ?? false;
        bool guardedCap = FindBool(probeNode, "guardedCaptureAvailable") ?? false;
        n7["tier"] = tier;
        n7["nativeCaptureAvailable"] = nativeCap;
        n7["guardedCaptureAvailable"] = guardedCap;
        if (tier.Equals("BaseContainer", StringComparison.OrdinalIgnoreCase) && nativeCap)
        {
            var (o, r) = await Run("N7", "deny-and-record (Block) su N1", capReq, evalCmd);
            foreach (var kv in o) if (!n7.ContainsKey(kv.Key)) n7[kv.Key] = kv.Value?.DeepClone();
            if (r is not null)
            {
                var md = ToNode(r.OutputMetadata);
                n7["outputMetadata"] = md;
                string? real = FindString(md, "outputPath");
                string? capErr = FindString(md, "captureDenialsError");
                bool truncated = FindBool(md, "deniedResourcesTruncated") ?? false;
                n7["captureError"] = capErr;
                n7["truncated"] = truncated;
                if (real is not null && File.Exists(real) && capErr is null && !truncated)
                {
                    capturedJson = JsonNode.Parse(File.ReadAllText(real));
                    n7["denialsFile"] = real;
                    n7["denials"] = capturedJson?["denials"]?.DeepClone();
                }
            }
        }
        else
        {
            n7["skipped"] = "richiede elevazione: tier non BaseContainer o cattura nativa non disponibile; nessuna cattura eseguita (nessun prompt UAC)";
        }
    }
    catch (Exception ex) { n7["error"] = ex.GetType().Name + ": " + ex.Message; }
    cases.Add(n7);

    // N8: SOLO se N7 ha prodotto negazioni, percorsi minimi in lettura derivati dalle negazioni.
    if (capturedJson?["denials"] is JsonArray arr && arr.Count > 0)
    {
        var extra = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var den in arr)
        {
            var res = (string?)den?["resource"];
            var access = ((string?)den?["accessType"] ?? "").ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(res) || access.Contains("write")) continue;
            if (!Path.IsPathRooted(res)) continue;
            if (res.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
            if (res.TrimEnd('\\').Length <= 3) continue; // mai una radice di unita
            if (File.Exists(res) || Directory.Exists(res)) extra.Add(res);
        }
        var n8ro = n1ro.Concat(extra).ToArray();
        var n8 = new JsonObject { ["derivedReadonlyPaths"] = new JsonArray(extra.Select(x => (JsonNode?)x).ToArray()) };
        await Variant("N8", "N1 + percorsi minimi derivati dalle negazioni di N7", n8ro, BaseEnv(), evalCmd);
        cases.Add(new JsonObject { ["id"] = "N8-paths", ["description"] = "percorsi usati da N8", ["data"] = n8 });
    }
}

listener.Stop();
var final = new JsonObject { ["platform"] = platform, ["summary"] = summary, ["cases"] = cases };
Console.Error.WriteLine("fixture: " + root);
Console.WriteLine(final.ToJsonString());
try { Directory.Delete(root, true); } catch { /* best effort */ }
return 0;

static string? FindNode()
{
    foreach (var dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries))
    {
        try { var p = Path.Combine(dir.Trim('"'), "node.exe"); if (File.Exists(p)) return p; } catch { }
    }
    var pf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
    return File.Exists(pf) ? pf : null;
}

static string? FindOnPath(string file)
{
    foreach (var dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries))
    {
        try { var p = Path.Combine(dir.Trim('"'), file); if (File.Exists(p)) return p; } catch { }
    }
    return null;
}

static JsonNode? FindProp(JsonNode? n, string name)
{
    if (n is JsonObject o)
    {
        foreach (var kv in o)
        {
            if (string.Equals(kv.Key, name, StringComparison.OrdinalIgnoreCase)) return kv.Value;
            var f = FindProp(kv.Value, name);
            if (f is not null) return f;
        }
    }
    else if (n is JsonArray a)
    {
        foreach (var x in a) { var f = FindProp(x, name); if (f is not null) return f; }
    }
    return null;
}
static string? FindString(JsonNode? n, string name) { var v = FindProp(n, name); return v is JsonValue jv && jv.TryGetValue<string>(out var s) ? s : null; }
static bool? FindBool(JsonNode? n, string name) { var v = FindProp(n, name); return v is JsonValue jv && jv.TryGetValue<bool>(out var b) ? b : null; }
