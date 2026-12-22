using System;
using System.IO;
using System.Text;
using System.Windows.Forms;
using System.Drawing;
using System.Diagnostics;
using System.Threading.Tasks;

static class Desktop
{
    public static object Tool()
    {
        return new { name = "run_powershell",
            description = "Run a PowerShell command on the user's Windows PC after local approval. Full user permissions. Use absolute paths. Show a short purpose in the user's language. No interactive input. 60 second timeout.",
            inputSchema = new { type = "object", properties = new {
                purpose = new { type = "string" }, command = new { type = "string" }
            }, required = new[]{"purpose","command"} } };
    }

    static bool Approve(string purpose, string command)
    {
        using (var f = new Form { Text = "Pocket MCP   /   Проверка команды", Width = 780, Height = 535,
            StartPosition = FormStartPosition.CenterScreen, Font = new Font("Segoe UI", 11), MinimizeBox = false,
            FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false })
        {
            f.Controls.Add(new Label { Text = "PowerShell получит доступ ко всему, что доступно вам.\r\nПроверьте всю команду, включая строки ниже. Если сомневаетесь, отклоните.",
                Bounds = new Rectangle(18,14,730,56), ForeColor = Color.DarkRed });
            f.Controls.Add(new Label { Text = "Цель со слов ИИ — " + purpose, UseMnemonic = false,
                Bounds = new Rectangle(18,76,725,56) });
            f.Controls.Add(new TextBox { Text = command.Replace("\r\n","\n").Replace("\n","\r\n"),
                Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, WordWrap = true,
                Font = new Font("Consolas",11), Bounds = new Rectangle(18,138,725,280) });
            var no = new Button { Text = "Отклонить", Bounds = new Rectangle(570,435,172,40), DialogResult = DialogResult.Cancel };
            var yes = new Button { Text = "Выполнить один раз", Bounds = new Rectangle(18,435,225,40), DialogResult = DialogResult.OK };
            f.Controls.Add(no);
            f.Controls.Add(yes);
            f.CancelButton = no;
            f.ActiveControl = no;
            using (var timer = new Timer { Interval = 60000 })
            {
                timer.Tick += delegate { f.Close(); };
                timer.Start();
                return f.ShowDialog() == DialogResult.OK;
            }
        }
    }

    public static string Run(string purpose, string command)
    {
        if (String.IsNullOrWhiteSpace(command) || command.Length > 6000 || purpose.Length > 200 ||
            System.Text.RegularExpressions.Regex.IsMatch(command + purpose, @"[\p{Cf}\x00-\x08\x0B-\x0C\x0E-\x1F]|\r(?!\n)"))
            throw new ArgumentException();
        if (!Approve(purpose,command)) throw new OperationCanceledException();
        return Execute(command);
    }

    static string Execute(string command)
    {
        var script = "[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ErrorActionPreference='Stop';\r\n" + command;
        var start = new ProcessStartInfo {
            FileName = Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe"),
            Arguments = "-NoLogo -NoProfile -NonInteractive -Command \"" + commandLine(script) + "\"",
            WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true,
            RedirectStandardError = true, RedirectStandardInput = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        using (var p = Process.Start(start))
        {
            p.StandardInput.Close();
            var stdout = Task.Run(() => Drain(p.StandardOutput));
            var stderr = Task.Run(() => Drain(p.StandardError));
            if (!p.WaitForExit(60000)) { p.Kill(); return "PowerShell timed out. Child processes may still run."; }
            if (!Task.WaitAll(new Task[]{stdout,stderr},2000)) return "Command finished with open streams.";
            return "Exit " + p.ExitCode + "\n" + stdout.Result + "\n" + stderr.Result;
        }
    }

    static string commandLine(string script)
    {
        var result = new StringBuilder();
        int slashes = 0;
        foreach (char c in script)
        {
            if (c == '\\') { slashes++; continue; }
            result.Append('\\', c == '"' ? 2 * slashes + 1 : slashes);
            result.Append(c);
            slashes = 0;
        }
        return result.Append('\\', 2 * slashes).ToString();
    }

    static async Task<string> Drain(StreamReader reader)
    {
        var text = new StringBuilder();
        var buf = new char[2048];
        int n;
        while ((n = await reader.ReadAsync(buf,0,buf.Length).ConfigureAwait(false)) > 0)
            if (text.Length < 64000) text.Append(buf,0,n);
        if (text.Length >= 64000) text.Append("\n[truncated]");
        return text.ToString();
    }
}
