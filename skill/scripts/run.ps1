# Windows PowerShell 5.1。浏览器只算数据，文件和终端交给本机脚本。
$ErrorActionPreference = 'Stop'
$yearArgs = [string[]]$args
$utf8 = New-Object System.Text.UTF8Encoding($false)
$oldEncoding = [Console]::OutputEncoding

function Find-YearBrowser {
    foreach ($exe in 'msedge.exe', 'chrome.exe') {
        foreach ($hive in 'HKCU:', 'HKLM:', 'HKLM:\SOFTWARE\WOW6432Node') {
            $base = if ($hive.EndsWith(':')) { "$hive\SOFTWARE" } else { $hive }
            $app = Get-Item -LiteralPath "$base\Microsoft\Windows\CurrentVersion\App Paths\$exe" -ErrorAction SilentlyContinue
            if ($app) {
                $path = ([string]$app.GetValue('')).Trim('"')
                if ([IO.File]::Exists($path)) { return $path }
            }
        }
        $vendor = if ($exe -eq 'msedge.exe') { 'Microsoft\Edge' } else { 'Google\Chrome' }
        foreach ($base in $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramW6432, $env:LOCALAPPDATA) {
            if ($base -and [IO.File]::Exists("$base\$vendor\Application\$exe")) { return "$base\$vendor\Application\$exe" }
        }
    }
}

# 5.1 的文件命令受旧版 MAX_PATH 限制。用系统宽字符接口，保留 UNC 和长路径。
$source = @'
using System;
using System.IO;
using System.Text;
using System.Net;
using System.Net.Sockets;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.ComponentModel;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;

public class YearHost : IDisposable {
    const string K = "kernel32.dll";
    const uint Dir = 16, Link = 1024, Missing = 0xffffffff;
    const int Block = 4 << 20;
    [StructLayout(LayoutKind.Sequential)]
    struct Info {
        public uint attr, c0,c1,a0,a1,t0,t1, volume,hi,lo,links,id1,id2;
    }
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Entry {
        public uint attr, c0,c1,a0,a1,t0,t1,hi,lo,r0,r1;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] public string name;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=14)] public string shortName;
    }
    [DllImport(K, CharSet=CharSet.Unicode, SetLastError=true)] static extern uint GetFileAttributes(string p);
    [DllImport(K, CharSet=CharSet.Unicode, SetLastError=true)] static extern SafeFileHandle CreateFile(string p,uint access,uint share,IntPtr sa,uint how,uint flags,IntPtr template);
    [DllImport(K, SetLastError=true)] static extern bool GetFileInformationByHandle(SafeFileHandle h,out Info info);
    [DllImport(K, CharSet=CharSet.Unicode, SetLastError=true)] static extern uint GetFinalPathNameByHandle(SafeFileHandle h,StringBuilder b,uint len,uint flags);
    [DllImport(K, CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr FindFirstFile(string p,out Entry e);
    [DllImport(K, CharSet=CharSet.Unicode, SetLastError=true)] static extern bool FindNextFile(IntPtr h,out Entry e);
    [DllImport(K)] static extern bool FindClose(IntPtr h);
    [DllImport(K, CharSet=CharSet.Unicode, SetLastError=true)] static extern bool CreateDirectory(string p,IntPtr sa);
    [DllImport(K, CharSet=CharSet.Unicode, SetLastError=true)] static extern bool RemoveDirectory(string p);
    [DllImport(K, CharSet=CharSet.Unicode, SetLastError=true)] static extern bool DeleteFile(string p);
    [DllImport(K, CharSet=CharSet.Unicode, SetLastError=true)] static extern bool MoveFileEx(string a,string b,uint flags);
    [DllImport(K, SetLastError=true)] static extern bool GlobalMemoryStatusEx([In, Out] ulong[] data);

    class Failure : IOException {
        public string code;
        public Failure(string c,string msg) : base(msg) { code = c; }
    }
    static Failure Denied() { return new Failure("EACCES","这个位置不允许写入或打开"); }
    static string Code(int n) {
        switch (n) {
            case 2: case 3: case 15: case 53: case 67: return "ENOENT";
            case 5: case 19: case 32: case 33: case 65: case 1314: return "EACCES";
            case 80: case 183: case 145: return "EEXIST";
            case 267: return "ENOTDIR";
            case 39: case 112: case 1295: case 1816: return "ENOSPC";
            default: return "EIO";
        }
    }
    static Failure Last() {
        int n = Marshal.GetLastWin32Error();
        return new Failure(Code(n), new Win32Exception(n).Message);
    }
    static bool Same(string a,string b) { return String.Equals(a,b,StringComparison.OrdinalIgnoreCase); }
    static bool Inside(string p,string root) {
        return Same(p,root) || p.StartsWith(root.TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase);
    }
    static string Plain(string p) {
        if (p.StartsWith(@"\\?\UNC\",StringComparison.OrdinalIgnoreCase)) return @"\\"+p.Substring(8);
        return p.StartsWith(@"\\?\",StringComparison.Ordinal) ? p.Substring(4) : p;
    }
    static string Wide(string p) { return p.StartsWith(@"\\") ? @"\\?\UNC\"+p.Substring(2) : @"\\?\"+p; }
    static string Root(string p) {
        if (!p.StartsWith(@"\\")) return p.Substring(0,3);
        int i=p.IndexOf('\\',2);
        if (i<3 || i==p.Length-1 || p[i+1]=='\\') throw Denied();
        int j=p.IndexOf('\\',i+1);
        return j<0 ? p : p.Substring(0,j);
    }
    static string Parent(string p) {
        string r=Root(p);
        return p.Length<=r.Length ? null : p.Substring(0,Math.Max(r.Length,p.LastIndexOf('\\')));
    }
    static string Join(string p,string name) { return p.TrimEnd('\\')+"\\"+name; }
    string cwd,home,tmp,scripts;
    string Full(string input) {
        if (String.IsNullOrEmpty(input)) throw new Failure("ENOENT","路径是空的");
        string p=Plain(input.Replace('/','\\'));
        if (p.StartsWith(@"\\.\") || p.IndexOfAny(new char[]{'\0','*','?','"','<','>','|'})>=0) throw Denied();
        if (!p.StartsWith(@"\\")) {
            if (p.StartsWith(@"\")) p=Join(Root(cwd),p.TrimStart('\\'));
            else if (p.Length<2 || p[1]!=':') p=Join(cwd,p);
            else {
                if (!Char.IsLetter(p[0])) throw Denied();
                if (p.Length==2 || p[2]!='\\') p=Join(Same(cwd.Substring(0,2),p.Substring(0,2)) ? cwd : p.Substring(0,2),p.Substring(2));
            }
        }
        if (p.IndexOf(':',p.StartsWith(@"\\") ? 0 : 2)>=0) throw Denied();
        string root=Root(p), result=root;
        foreach (string part in p.Substring(root.Length).Split('\\')) {
            if (part=="" || part==".") continue;
            if (part=="..") result=Parent(result) ?? root;
            else result=Join(result,part);
        }
        return result;
    }
    static uint Attr(string p) {
        uint a=GetFileAttributes(Wide(p));
        if (a==Missing) {
            Failure e=Last();
            if (e.code!="ENOENT") throw e;
        }
        return a;
    }
    static SafeFileHandle Handle(string p,uint access,uint how,bool follow) {
        SafeFileHandle h=CreateFile(Wide(p),access==0x40000000 ? access|0x80u : access,access==0x40000000 ? 1u : 7u,IntPtr.Zero,how,
            0x02000000u | (follow ? 0u : 0x00200000u),IntPtr.Zero);
        if (h.IsInvalid) throw Last();
        return h;
    }
    static Info Details(SafeFileHandle h) {
        Info i;
        if (!GetFileInformationByHandle(h,out i)) throw Last();
        return i;
    }
    static string Real(string p) {
        using (var h=Handle(p,0,3,true)) {
            var b=new StringBuilder(32768);
            uint n=GetFinalPathNameByHandle(h,b,(uint)b.Capacity,0);
            if (n==0 || n>=b.Capacity) throw Last();
            return Plain(b.ToString());
        }
    }
    static string Kind(uint a) { return (a&Link)!=0 ? "link" : (a&Dir)!=0 ? "dir" : "file"; }
    static object Stat(string p,bool follow) {
        try {
            using (var h=Handle(p,0,3,follow)) {
                Info i=Details(h);
                return new { size=((long)i.hi<<32)+i.lo, mtimeMs=((((long)i.t1<<32)+i.t0)-116444736000000000L)/10000.0,
                    type=Kind(i.attr), mode=(i.attr&Dir)!=0 ? 511 : 438, uid=(object)null };
            }
        } catch (Failure e) { if (e.code=="ENOENT") return null; throw; }
    }
    static IEnumerable<Entry> Entries(string p) {
        uint a=Attr(p);
        if (a==Missing) throw new Failure("ENOENT","找不到文件夹");
        if ((a&Dir)==0) throw new Failure("ENOTDIR","这里不是文件夹");
        Entry e;
        IntPtr h=FindFirstFile(Wide(Join(p,"*")),out e);
        if (h==new IntPtr(-1)) {
            if (Marshal.GetLastWin32Error()==2) yield break;
            throw Last();
        }
        try {
            do { if (e.name!="." && e.name!="..") yield return e; } while (FindNextFile(h,out e));
            if (Marshal.GetLastWin32Error()!=18) throw Last();
        } finally { FindClose(h); }
    }

    // 不给整个 TEMP 或输出目录的上级写权限。临时目录要由本次调用新建。
    readonly List<string> roots=new List<string>(), outputs=new List<string>(), stages=new List<string>();
    void Allow(string path,bool output) {
        string p=Full(path);
        if (Parent(p)==null) return;
        roots.Add(p);
        if (output) outputs.Add(p);
    }
    string Option(string value) {
        if (value=="~" || value.StartsWith(@"~\") || value.StartsWith("~/")) value=home+value.Substring(1);
        return Full(value);
    }
    void Locations(string[] args) {
        string work=null, dest=null;
        for (int i=1;i<args.Length;i++) {
            string[] kv=args[i].Split(new char[]{'='},2);
            if (kv[0]!="--work" && kv[0]!="--out") continue;
            string value=kv.Length>1 ? kv[1] : ++i<args.Length ? args[i] : "";
            if (value.Length==0 || value.StartsWith("--")) continue;
            if (kv[0]=="--work") work=value; else dest=value;
        }
        if (args.Length==0) return;
        if (args[0]=="scan") {
            if (work!=null) Allow(Option(work),false);
            else { Allow(Join(home,@".cache\year-2026"),false); Allow(Join(cwd,"year-2026"),false); }
        }
        if (args[0]=="build") {
            Allow(dest==null ? Join(home,"2026-ai-report") : Option(dest),true);
            Allow(Join(home,@".cache\2026-ai-report"),true);
            Allow(Join(cwd,"2026-ai-report"),true);
        }
    }
    static void CheckLinks(string p,string root) {
        // 能写的文件夹里面不许穿过链接，删除链接本身除外。文件夹外面的不管：有人把用户目录用链接挪到了 D 盘
        for (string x=p;x!=null && Inside(x,root);x=Parent(x)) {
            uint a=Attr(x);
            if (a!=Missing && (a&Link)!=0) throw Denied();
        }
    }
    void Guard(string p,bool creating,bool leafLink) {
        foreach (string r in roots) if (Inside(p,r) || (creating && Inside(r,p))) {
            CheckLinks(leafLink ? Parent(p) : p,r);
            return;
        }
        throw Denied();
    }
    static void Make(string p) {
        var missing=new Stack<string>();
        for (string x=p;x!=null;x=Parent(x)) {
            uint a=Attr(x);
            if (a!=Missing) {
                if ((a&Dir)==0) throw new Failure("ENOTDIR","路径中有文件占用了文件夹的位置");
                break;
            }
            missing.Push(x);
        }
        while (missing.Count!=0) {
            string x=missing.Pop();
            if (!CreateDirectory(Wide(x),IntPtr.Zero)) {
                Failure e=Last();
                if (e.code!="EEXIST" || (Attr(x)&(Link|Dir))!=Dir) throw e;
            }
        }
    }
    string Temp(string prefix) {
        bool fallback=Same(prefix,Join(tmp,"year-2026-"));
        bool valid=fallback;
        foreach (string d in outputs) {
            string parent=Parent(d);
            if (Same(prefix,Join(parent,"."+d.Substring(d.LastIndexOf('\\')+1)+"-"))) valid=true;
        }
        if (!valid) throw Denied();
        string p=prefix+Guid.NewGuid().ToString("N");
        if (!CreateDirectory(Wide(p),IntPtr.Zero)) throw Last();
        roots.Add(p);
        if (fallback) outputs.Add(Join(p,"2026-ai-report")); else stages.Add(p);
        return p;
    }
    void Rename(string a,string b) {
        Guard(a,false,true);
        // build 把旧网页搬到本次临时目录旁，失败时还要能搬回来。
        bool backup=outputs.Exists(x=>Same(x,a)) && stages.Exists(x=>Same(x+"-old",b));
        if (backup) { if (Attr(b)!=Missing) throw new Failure("EEXIST","备份已存在"); }
        else Guard(b,false,true);
        if (!MoveFileEx(Wide(a),Wide(b),backup ? 0u : 1u)) throw Last();
        if (backup) roots.Add(b);
    }
    static void Remove(string p) {
        uint a=Attr(p);
        if (a==Missing) return;
        if ((a&Dir)!=0) {
            if ((a&Link)==0) foreach (Entry e in Entries(p)) Remove(Join(p,e.name));
            if (!RemoveDirectory(Wide(p))) throw Last();
        } else if (!DeleteFile(Wide(p))) throw Last();
    }
    static FileStream FileAt(string p,string flag) {
        bool read=flag=="r";
        if (!read && flag!="w" && flag!="wx" && flag!="a") throw Denied();
        uint attr=Attr(p);
        if (attr!=Missing && flag=="wx") throw new Failure("EEXIST","文件已经存在");
        if (attr!=Missing && (attr&Dir)!=0) throw new Failure("EISDIR","这里是文件夹");
        var h=Handle(p,read ? 0x80000000u : 0x40000000u,read ? 3u : flag=="wx" ? 1u : 4u,read);
        try {
            // 打开后先检查硬链接，再截断，免得改到目录外的同一个文件。
            if (!read) {
                Info i=Details(h);
                if (i.links>1 || (i.attr&Link)!=0) throw Denied();
            }
            var f=new FileStream(h,read ? FileAccess.Read : FileAccess.Write,65536,false);
            if (flag=="w") f.SetLength(0);
            if (flag=="a") f.Seek(0,SeekOrigin.End);
            return f;
        } catch { h.Dispose(); throw; }
    }
    readonly byte[] block=new byte[Block];
    static int Fill(Stream s,byte[] bytes,int at,int n) {
        int total=0;
        while (total<n) {
            int got=s.Read(bytes,at+total,n-total);
            if (got==0) break;
            total+=got;
        }
        return total;
    }
    readonly JavaScriptSerializer json=new JavaScriptSerializer { MaxJsonLength=16*1024*1024 };
    readonly object init;
    readonly Func<string,bool> open;
    public YearHost(string user,string temp,string current,string dir,string[] args,Func<string,bool> opener) {
        // scan 用真实脚本路径判断是否直接执行。系统临时目录有时是 8.3 短名。
        cwd=Plain(current); home=Full(user); tmp=Real(Full(temp)); scripts=Real(Full(dir)); open=opener;
        Locations(args);
        ulong[] mem=new ulong[8]; mem[0]=64;
        if (!GlobalMemoryStatusEx(mem)) throw Last();
        init=new { platform="win32", home, tmp, cwd, scripts, args, cpus=Environment.ProcessorCount,
            totalmem=mem[1], freemem=mem[2], uid=(object)null };
        using (var f=FileAt(Join(scripts,"win.html"),"r")) {
            page=new byte[checked((int)f.Length)];
            if (Fill(f,page,0,page.Length)!=page.Length) throw new IOException("没有读完 win.html");
        }
    }
    int? exitCode;
    object Dispatch(string op,object[] args,byte[] body,int offset,out int count) {
        count=-1;
        if (op=="init") return init;
        if (op=="memory") {
            Limits info;
            if (!QueryInformationJobObject(job,9,out info,Marshal.SizeOf(typeof(Limits)),IntPtr.Zero)) throw Last();
            return info.peakJob.ToUInt64() >> 20;
        }
        if (op=="exit") { exitCode=Convert.ToInt32(args[0]); return null; }
        string arg=(string)args[0];
        if (op=="env") return Environment.GetEnvironmentVariable(arg);
        if (op=="print") { Console.Write(arg); Console.Out.Flush(); return null; }
        string p=Full(arg);
        switch (op) {
            case "stat": return Stat(p,args.Length>1 && Convert.ToBoolean(args[1]));
            case "real": return Real(p);
            case "list":
                var list=new List<object>();
                foreach (Entry e in Entries(p)) list.Add(new { name=e.name,type=Kind(e.attr) });
                return list;
            case "read":
                long start=Convert.ToInt64(args[1]);
                int length=Convert.ToInt32(args[2]);
                if (length<0 || length>Block || start<0) throw Denied();
                using (var f=FileAt(p,"r")) { f.Seek(start,SeekOrigin.Begin); count=Fill(f,block,0,length); }
                return null;
            case "write":
                Guard(p,false,false);
                string flag=(string)args[2];
                if (flag=="r") throw Denied();
                using (var f=FileAt(p,flag)) f.Write(body,offset,body.Length-offset);
                break;
            case "mkdir": Guard(p,true,false); Make(p); break;
            case "mkdtemp": return Temp(p);
            case "rename": Rename(p,Full((string)args[1])); break;
            case "remove": Guard(p,false,true); Remove(p); break;
            case "copy":
                string dest=Full((string)args[1]);
                Guard(dest,false,false);
                using (var src=FileAt(p,"r")) using (var dst=FileAt(dest,"w")) src.CopyTo(dst);
                break;
            case "open":
                if (!p.EndsWith(".html",StringComparison.OrdinalIgnoreCase)) return false;
                try { Guard(p,false,false); return open(p.Length>=260 ? Wide(p) : p); }
                catch { return false; }
            default: throw Denied();
        }
        return null;
    }

    // 页面不含口令。浏览器从地址片段取口令，每次操作都要重新核对。
    readonly byte[] page;
    string host,key;
    readonly TcpListener listener=new TcpListener(IPAddress.Loopback,0);
    readonly List<TcpClient> clients=new List<TcpClient>();
    readonly Stopwatch idle=new Stopwatch();
    const string Policy="Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'\r\n";
    static void Reply(Stream stream,string status,string mime,byte[] data,int n) {
        byte[] header=Encoding.ASCII.GetBytes("HTTP/1.1 "+status+"\r\nContent-Type: "+mime+
            "\r\nContent-Length: "+n+"\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\n"+Policy+"\r\n");
        stream.Write(header,0,header.Length);
        if (n>0) stream.Write(data,0,n);
    }
    static string Header(Dictionary<string,string> headers,string name) {
        string s; return headers.TryGetValue(name,out s) ? s : "";
    }
    readonly byte[] buf=new byte[16384];
    bool Request(NetworkStream stream) {
        int used=0,end=0;
        Stopwatch clock=Stopwatch.StartNew();
        while (end==0) {
            if (clock.ElapsedMilliseconds>10000 || used==buf.Length) return false;
            int got=stream.Read(buf,used,buf.Length-used);
            if (got==0) return false;
            int first=Math.Max(3,used);
            used+=got;
            for (int j=first;j<used;j++) if (buf[j-3]==13 && buf[j-2]==10 && buf[j-1]==13 && buf[j]==10) { end=j+1; break; }
        }
        string[] lines=Encoding.ASCII.GetString(buf,0,end-4).Split(new string[]{"\r\n"},StringSplitOptions.None);
        var headers=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        for (int i=1;i<lines.Length;i++) {
            int cut=lines[i].IndexOf(':');
            if (cut<1) return false;
            string name=lines[i].Substring(0,cut);
            if (headers.ContainsKey(name)) return false;
            headers.Add(name,lines[i].Substring(cut+1).Trim());
        }
        string site=Header(headers,"Sec-Fetch-Site");
        if (Header(headers,"Host")!=host || headers.ContainsKey("Transfer-Encoding")) return false;
        if (lines[0]=="GET / HTTP/1.1" && site=="none" && used==end && !headers.ContainsKey("Content-Length")) {
            Reply(stream,"200 OK","text/html; charset=utf-8",page,page.Length);
            return true;
        }
        string[] request=lines[0].Split(' ');
        int length;
        if (request.Length!=3 || request[0]!="POST" || request[2]!="HTTP/1.1" || !request[1].StartsWith("/") ||
            site!="same-origin" || Header(headers,"Origin")!="http://"+host || Header(headers,"X-Year-Key")!=key ||
            !Int32.TryParse(Header(headers,"Content-Length"),out length) || length<3 || length>Block+1024*1024 || used-end>length) return false;
        byte[] body=new byte[length];
        Buffer.BlockCopy(buf,end,body,0,used-end);
        if (Fill(stream,body,used-end,length-(used-end))!=length-(used-end)) return false;
        int split=Array.IndexOf(body,(byte)10);
        if (split<0) return false;
        int count=-1;
        byte[] data;
        string status="200 OK";
        try {
            object[] args=json.Deserialize<object[]>(Encoding.UTF8.GetString(body,0,split));
            object value=Dispatch(request[1].Substring(1),args,body,split+1,out count);
            data=count<0 ? Encoding.UTF8.GetBytes(json.Serialize(value)) : block;
        } catch (Exception e) {
            count=-1;
            status="400 Bad Request";
            string code=e is Failure ? ((Failure)e).code : Code(e.HResult&65535);
            data=Encoding.UTF8.GetBytes(json.Serialize(new { code, message=e.Message }));
        }
        idle.Restart();
        Reply(stream,status,count<0 ? "application/json; charset=utf-8" : "application/octet-stream",data,count<0 ? data.Length : count);
        return true;
    }

    // 先把暂停的浏览器放进独立作业，再启动。退出时只关这棵进程树。
    [StructLayout(LayoutKind.Sequential)]
    struct Startup {
        public int size;
        public IntPtr reserved,desktop,title;
        public int x,y,w,h,cols,rows,fill,flags;
        public short show,cb;
        public IntPtr bytes,input,output,error;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Proc { public IntPtr process,thread; public uint pid,tid; }
    [StructLayout(LayoutKind.Sequential)]
    struct Limits {
        public long processTime,jobTime;
        public uint flags;
        public UIntPtr min,max;
        public uint active;
        public UIntPtr affinity;
        public uint priority,scheduling;
        public ulong r,w,other,rb,wb,ob;
        public UIntPtr processMemory,jobMemory,peakProcess,peakJob;
    }
    [DllImport(K,CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr sa,string name);
    [DllImport(K,SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int type,ref Limits limits,int size);
    [DllImport(K,SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job,int type,out Limits limits,int size,IntPtr used);
    [DllImport(K,CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcess(string app,StringBuilder command,IntPtr pa,IntPtr ta,bool inherit,uint flags,IntPtr env,string cwd,ref Startup si,out Proc pi);
    [DllImport(K,SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr proc);
    [DllImport(K,SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
    [DllImport(K)] static extern bool TerminateProcess(IntPtr proc,uint code);
    [DllImport(K)] static extern uint WaitForSingleObject(IntPtr proc,uint ms);
    [DllImport(K)] static extern bool CloseHandle(IntPtr handle);
    IntPtr job,process;
    string profile;
    void Launch(string browser) {
        job=CreateJobObject(IntPtr.Zero,null);
        if (job==IntPtr.Zero) throw Last();
        var limits=new Limits { flags=0x2000 }; // 关闭作业句柄时退出
        if (!SetInformationJobObject(job,9,ref limits,Marshal.SizeOf(typeof(Limits)))) throw Last();
        string path=Join(tmp,"year-browser-"+Guid.NewGuid().ToString("N"));
        if (!CreateDirectory(Wide(path),IntPtr.Zero)) throw Last();
        profile=path;
        var cmd=new StringBuilder("\""+browser+"\" --headless --user-data-dir=\""+profile+
            "\" --do-not-de-elevate --no-first-run --no-default-browser-check --disable-background-networking --disable-component-update"+
            " --disable-sync --disable-extensions --no-proxy-server --host-resolver-rules=\"MAP * ~NOTFOUND, EXCLUDE 127.0.0.1\" http://"+host+"/#"+key);
        var si=new Startup { size=Marshal.SizeOf(typeof(Startup)) };
        Proc pi;
        if (!CreateProcess(browser,cmd,IntPtr.Zero,IntPtr.Zero,false,4,IntPtr.Zero,null,ref si,out pi)) throw Last();
        process=pi.process;
        try {
            if (!AssignProcessToJobObject(job,process) || ResumeThread(pi.thread)==Missing) {
                Failure e=Last(); TerminateProcess(process,1); throw e;
            }
        } finally { CloseHandle(pi.thread); }
    }
    public int Run(string browser) {
        var random=new byte[32];
        using (var rng=System.Security.Cryptography.RandomNumberGenerator.Create()) rng.GetBytes(random);
        key=BitConverter.ToString(random).Replace("-","").ToLowerInvariant();
        Socket socket=listener.Server;
        socket.ExclusiveAddressUse=true;
        listener.Start();
        host="127.0.0.1:"+((IPEndPoint)listener.LocalEndpoint).Port;
        Launch(browser);
        idle.Start();
        // Chrome 会预建空连接。只读已经有数据的连接，复用连接跑大量小文件。
        while (!exitCode.HasValue) {
            if (WaitForSingleObject(process,0)!=258) throw new IOException("浏览器提前退出了。请检查 Edge 或 Chrome 能否正常打开");
            if (idle.Elapsed.TotalSeconds>180) throw new IOException("浏览器已连续 3 分钟没有响应。请关闭占内存的程序后重试");
            if (listener.Pending()) {
                TcpClient c=listener.AcceptTcpClient();
                c.NoDelay=true; c.ReceiveTimeout=5000; c.SendTimeout=15000;
                if (clients.Count>=16) { clients[0].Close(); clients.RemoveAt(0); }
                clients.Add(c);
            }
            var ready=new List<Socket>();
            ready.Add(socket);
            foreach (var c in clients) ready.Add(c.Client);
            Socket.Select(ready,null,null,200000);
            for (int i=clients.Count-1;i>=0 && !exitCode.HasValue;i--) {
                TcpClient c=clients[i];
                if (!ready.Contains(c.Client)) continue;
                bool keep=false;
                try { keep=Request(c.GetStream()); }
                catch (IOException) { }
                catch (SocketException) { }
                if (!keep) { c.Close(); clients.RemoveAt(i); }
            }
        }
        return exitCode.Value;
    }
    public void Dispose() {
        listener.Stop();
        foreach (var c in clients) c.Close();
        if (job!=IntPtr.Zero) CloseHandle(job);
        if (process!=IntPtr.Zero) { WaitForSingleObject(process,5000); CloseHandle(process); }
        if (profile!=null) for (int i=0;i<30;i++) {
            try { Remove(profile); break; }
            catch (IOException) {
                if (i==29) Console.Error.WriteLine("浏览器临时目录没删干净，可手动删除 "+profile);
                else System.Threading.Thread.Sleep(100);
            }
        }
    }
}
'@

$result = 1
$server = $null
try {
    [Console]::OutputEncoding = $utf8
    $browser = Find-YearBrowser
    if (-not $browser) { throw '没找到 Microsoft Edge 或 Google Chrome。请在装有其中一个浏览器的电脑上运行。' }
    Add-Type -TypeDefinition $source -Language CSharp -ReferencedAssemblies 'System.dll','System.Core.dll','System.Web.Extensions.dll'
    $opener = [Func[string,bool]] {
        param([string]$file)
        try {
            Start-Process -FilePath $file -ErrorAction Stop
            return $true
        } catch { return $false }
    }
    $server = [YearHost]::new($env:USERPROFILE, [IO.Path]::GetTempPath(), $PWD.ProviderPath, $PSScriptRoot, $yearArgs, $opener)
    $result = $server.Run($browser)
} catch {
    [Console]::Error.WriteLine('运行失败：' + $_.Exception.GetBaseException().Message)
} finally {
    if ($null -ne $server) { $server.Dispose() }
    [Console]::OutputEncoding = $oldEncoding
}
exit $result
