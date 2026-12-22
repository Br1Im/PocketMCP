using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Linq;

[assembly: System.Reflection.AssemblyVersion("1.2.0.0")]
class App : Form
{
    static string home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PocketMCP");
    static string exe = Path.Combine(home,"PocketMCP.exe");
    TextBox folder = new TextBox();
    CheckBox full = new CheckBox();
    CheckBox write = new CheckBox();
    Label status;
    Color ink = Color.FromArgb(240,245,255);
    Color teal = Color.FromArgb(66,239,222);

    Label Caption(string text, int y, int h, float size, bool bold)
    {
        var label = new Label { Text = text, Bounds = new Rectangle(30,y,660,h),
            Font = new Font("Segoe UI",size,bold ? FontStyle.Bold : FontStyle.Regular) };
        Controls.Add(label);
        return label;
    }

    void ActionButton(string text, int x, int y, int w, EventHandler click)
    {
        var b = new Button { Text = text, Bounds = new Rectangle(x,y,w,42),
            BackColor = x == 369 ? Color.FromArgb(255,151,205) : teal, ForeColor = Color.FromArgb(10,19,43), Font = new Font("Segoe UI",10,FontStyle.Bold), FlatStyle = FlatStyle.Flat, Cursor = Cursors.Hand };
        b.FlatAppearance.BorderSize = 0;
        b.Click += click;
        Controls.Add(b);
    }

    App()
    {
        Text = "Pocket MCP   /   Windows   •   1.2";
        Font = new Font("Segoe UI",10);
        ForeColor = ink;
        BackColor = Color.FromArgb(12,17,39);
        ClientSize = new Size(720,658);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScroll = true;
        var banner = new PictureBox { Bounds = new Rectangle(0,0,720,240),
            SizeMode = PictureBoxSizeMode.Zoom, AccessibleName = "Pocket MCP" };
        using (var stream = typeof(App).Assembly.GetManifestResourceStream("anime.png"))
        using (var art = Image.FromStream(stream)) banner.Image = new Bitmap(art);
        banner.Disposed += delegate { banner.Image.Dispose(); };
        Controls.Add(banner);
        Caption("01    Доступ к файлам",258,33,14,true);

        folder.ReadOnly = true;
        folder.BackColor = Color.FromArgb(32,42,72);
        folder.ForeColor = ink;

        var pathBox = new Panel { Bounds = new Rectangle(30,300,490,42), BackColor = folder.BackColor };
        Controls.Add(pathBox);
        folder.BorderStyle = BorderStyle.None;
        folder.SetBounds(12,11,466,24);
        folder.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),"PocketMCP");
        pathBox.Controls.Add(folder);
        ActionButton("Выбрать папку",532,300,158,delegate {
            using (var d = new FolderBrowserDialog { Description = "ИИ сможет читать файлы во всех подпапках." })
                if (d.ShowDialog() == DialogResult.OK) folder.Text = d.SelectedPath;
        });
        Caption("ИИ сможет читать файлы во всех подпапках. Выберите папку без паролей и ключей.",351,28,10,false).ForeColor = Color.FromArgb(193,204,229);
        write.Text = "Разрешить создание заметок .txt и .md";
        write.SetBounds(31,381,654,30);
        Controls.Add(write);
        full.Text = "Весь ПК через PowerShell   •   каждую команду нужно подтвердить";
        full.SetBounds(31,412,654,30);
        Controls.Add(full);
        Caption("02    Подключение",458,34,14,true);
        ActionButton("Codex  /  PowerShell",30,502,321,delegate { Copy("codex"); });
        ActionButton("Claude Desktop  /  JSON",369,502,321,delegate { Copy("json"); });
        status = Caption("Выберите клиент. Pocket MCP установится в LocalAppData и скопирует настройки в буфер обмена.",560,52,10,false);
        status.ForeColor = Color.FromArgb(193,204,229);
        Caption("Облачный ИИ может получить содержимое прочитанных файлов.",612,35,10,false).ForeColor = teal;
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
