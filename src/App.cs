using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Linq;

[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
class App : Form
{
    static string home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PocketMCP");
    static string exe = Path.Combine(home,"PocketMCP.exe");
    TextBox folder = new TextBox();
    CheckBox full = new CheckBox();
    CheckBox write = new CheckBox();
    Label status;
    Color ink = Color.FromArgb(21,36,55);
    Color teal = Color.FromArgb(0,104,96);

    Label Caption(string text, int y, int h, float size, bool bold)
    {
        var label = new Label { Text = text, Bounds = new Rectangle(28,y,530,h),
            Font = new Font("Segoe UI",size,bold ? FontStyle.Bold : FontStyle.Regular) };
        Controls.Add(label);
        return label;
    }

    void ActionButton(string text, int x, int y, int w, EventHandler click)
    {
        var b = new Button { Text = text, Bounds = new Rectangle(x,y,w,42),
            BackColor = teal, ForeColor = Color.White, FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand };
        b.FlatAppearance.BorderSize = 0;
        b.Click += click;
        Controls.Add(b);
    }

    App()
    {
        Text = "Pocket MCP";
        Font = new Font("Segoe UI",10);
        ForeColor = ink;
        BackColor = Color.FromArgb(245,248,250);
        ClientSize = new Size(584,515);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Caption("Pocket MCP",19,48,23,true);
        Caption("Доступ к файлам для ИИ   /   Windows   •   1.0",70,28,11,false).ForeColor = teal;
        Caption("1   Выберите папку без личных данных и ключей",116,28,11,true);
        folder.SetBounds(28,154,398,30);
        folder.ReadOnly = true;
        folder.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),"PocketMCP");
        Controls.Add(folder);
        ActionButton("Выбрать…",436,146,120,delegate {
            using (var d = new FolderBrowserDialog { Description = "ИИ сможет читать файлы во всех подпапках." })
                if (d.ShowDialog() == DialogResult.OK) folder.Text = d.SelectedPath;
        });
        write.Text = "Разрешить создание новых заметок .txt и .md";
        write.SetBounds(28,197,530,32);
        Controls.Add(write);
        full.Text = "Весь ПК через PowerShell • подтверждать каждую команду";
        full.SetBounds(28,230,530,36);
        Controls.Add(full);
        Caption("2   Скопируйте настройки для своего клиента",281,30,11,true);
        ActionButton("Codex  /  PowerShell",28,321,255,delegate { Copy("codex"); });
        ActionButton("Claude Desktop  /  JSON",295,321,261,delegate { Copy("json"); });
        status = Caption("Кнопка установит программу в LocalAppData и скопирует настройки. Для подключения их нужно вставить в клиент.",380,70,10,false);
        Caption("Облачный ИИ может получить содержимое прочитанных файлов.",458,35,9,false).ForeColor = teal;
    }

    static string Quote(string s) { return "'" + s.Replace("'","''") + "'"; }

    public static string Config(string kind, string root, bool writable, bool desktop)
    {
        var args = new List<string>{"--stdio",root};
        if (writable) args.Add("--notes");
        if (desktop) args.Add("--desktop");
        if (kind == "codex") return "codex mcp add pocket-mcp -- " + Quote(exe) + " " +
            String.Join(" ",args.Select(Quote));
        return new JavaScriptSerializer().Serialize(new { mcpServers = new Dictionary<string,object>{
            {"pocket-mcp", new { command = exe, args } } } });
    }

    void Copy(string kind)
    {
        try
        {
            Directory.CreateDirectory(folder.Text);
            new Files(folder.Text,write.Checked);
            Directory.CreateDirectory(home);
            if (!String.Equals(Application.ExecutablePath,exe,StringComparison.OrdinalIgnoreCase))
                File.Copy(Application.ExecutablePath,exe,true);
            Clipboard.SetText(Config(kind,folder.Text,write.Checked,full.Checked));
            status.Text = kind == "codex" ?
                "Команда скопирована. Вставьте её в PowerShell, нажмите Enter и перезапустите Codex. Нужен установленный Codex CLI." :
                "JSON скопирован. Добавьте pocket-mcp в mcpServers файла claude_desktop_config.json и перезапустите Claude Desktop.";
        }
        catch (Exception e) { MessageBox.Show(e.Message,"Pocket MCP"); }
    }

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length == 0)
        {
            Application.EnableVisualStyles();
            Application.Run(new App());
            return 0;
        }
        if (args.Length == 1 && args[0] == "--approval-only") { Server.Serve(new Files()); return 0; }
        if (args.Length < 2 || args[0] != "--stdio") return 2;
        try { Server.Serve(new Files(args[1],args.Skip(2).Contains("--notes"),args.Skip(2).Contains("--desktop"))); }
        catch (Exception) { return 1; }
        return 0;
    }
}
