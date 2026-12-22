using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Linq;

class Files
{
    readonly string root;
    readonly bool create, desktop;
    const int Limit = 256 * 1024;
    static readonly Encoding Utf8 = new UTF8Encoding(false, true);

    public Files() { desktop = true; }

    public Files(string path, bool writable, bool full = false)
    {
        if (!Directory.Exists(path)) throw new IOException("Folder unavailable.");
        root = new DirectoryInfo(path).FullName.TrimEnd('\\') + "\\";
        create = writable;
        desktop = full;
        Check(root);
    }

    static void Check(string path)
    {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Links are not supported.");
    }

    string Resolve(string input, bool newFile)
    {
        Check(root);
        if (!newFile && (input == "." || input == "")) return root;
        string path = root;
        string[] parts = input.Split('/', '\\');
        for (int i = 0; i < parts.Length; i++)
        {
            string part = parts[i];
            if (part.Length == 0 || part.Trim() != part || part.EndsWith(".") ||
                part.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
                System.Text.RegularExpressions.Regex.IsMatch(part, @"^(CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³]) *(\.|$)",
                    System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant))
                throw new IOException("Invalid relative path.");
            path = Path.GetFullPath(Path.Combine(path, part));
            if (!path.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new IOException();
            if (!newFile || i < parts.Length - 1) Check(path);
        }
        return path;
    }

    public object[] Tools()
    {
        if (root == null) return new object[]{Desktop.Tool()};
        var tools = new List<object>();
        var path = new { type = "string", description = "Relative path inside the shared folder. Use . for its root." };
        var str = new { type = "string" };
        tools.Add(new { name = "list_files", description = "List up to 200 entries in a folder.",
            inputSchema = new { type = "object", properties = new { path } } });
        tools.Add(new { name = "read_text", description = "Read a UTF-8 file up to 256 KiB.",
            inputSchema = new { type = "object", properties = new { path }, required = new[]{"path"} } });
        tools.Add(new { name = "find_files", description = "Find names containing a substring, up to 100 matches in 5000 entries.",
            inputSchema = new { type = "object", properties = new { query = str }, required = new[]{"query"} } });
        if (create) tools.Add(new { name = "create_note", description = "Create a new .txt or .md file in an existing folder. Never overwrite.",
            inputSchema = new { type = "object", properties = new { path, text = str }, required = new[]{"path","text"} } });
        if (desktop) tools.Add(Desktop.Tool());
        return tools.ToArray();
    }

    public string Run(string name, Dictionary<string,object> args)
    {
        if (desktop && name == "run_powershell") return Desktop.Run((string)args["purpose"], (string)args["command"]);
        if (root == null) throw new ArgumentException();
        if (name == "read_text")
        {
            using (var f = File.OpenRead(Resolve((string)args["path"], false)))
            {
                var bytes = new BinaryReader(f).ReadBytes(Limit + 1);
                if (bytes.Length > Limit || bytes.Contains((byte)0)) throw new IOException();
                return Utf8.GetString(bytes).TrimStart('\uFEFF');
            }
        }
        if (create && name == "create_note")
        {
            string target = Resolve((string)args["path"], true);
            string ext = Path.GetExtension(target).ToLowerInvariant();
            if (ext != ".txt" && ext != ".md") throw new IOException();
            var bytes = Utf8.GetBytes((string)args["text"]);
            if (bytes.Length > Limit) throw new IOException();
            using (var f = new FileStream(target, FileMode.CreateNew, FileAccess.Write))
                f.Write(bytes, 0, bytes.Length);
            return "Created.";
        }
        bool search = name == "find_files";
        if (!search && name != "list_files") throw new ArgumentException();
        string query = search ? (string)args["query"] : "";
        var queue = new Queue<string>();
        queue.Enqueue(Resolve(!search && args.ContainsKey("path") ? (string)args["path"] : ".", false));
        var lines = new List<string>();
        int seen = 0;
        while (queue.Count > 0)
        {
            var dir = queue.Dequeue();
            Check(dir);
            foreach (string entry in Directory.EnumerateFileSystemEntries(dir))
            {
                if (++seen > 5000 || lines.Count >= (search ? 100 : 200))
                    return String.Join("\n", lines) + "\n[truncated]";
                var attr = File.GetAttributes(entry);
                if ((attr & FileAttributes.ReparsePoint) != 0) continue;
                bool folder = (attr & FileAttributes.Directory) != 0;
                if (search && folder) queue.Enqueue(entry);
                if (Path.GetFileName(entry).IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0)
                    lines.Add(entry.Substring(root.Length).Replace('\\','/') + (folder ? "/" : ""));
            }
        }
        return lines.Count == 0 ? "[empty]" : String.Join("\n", lines);
    }
}
