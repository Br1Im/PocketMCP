using System;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using Map = System.Collections.Generic.Dictionary<string,object>;

class Server
{
    static JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 4194304 };
    static object Error(int code, string message) { return new { code, message }; }

    static object Dispatch(string method, Map p, Files files)
    {
        if (method == "initialize")
        {
            string v = (string)p["protocolVersion"];
            if (!new List<string>{"2024-11-05","2025-03-26","2025-06-18","2025-11-25"}.Contains(v))
                v = "2025-11-25";
            return new { protocolVersion = v, capabilities = new { tools = new {} },
                serverInfo = new { name = "pocket-mcp", version = "1.2.0" } };
        }
        if (method == "ping") return new {};
        if (method == "tools/list") return new { tools = files.Tools() };
        if (method == "tools/call")
        {
            string name = (string)p["name"];
            var args = p.ContainsKey("arguments") ? (Map)p["arguments"] : new Map();
            string text;
            bool failed = false;
            try { text = files.Run(name, args); }
            catch (OperationCanceledException) { failed = true; text = "User declined or approval expired. Do not retry."; }
            catch (Exception)
            {
                failed = true;
                text = "Operation refused. Check permissions, relative path, UTF-8 and size. Notes must be new .md or .txt files.";
            }
            return new { isError = failed, content = new[] { new { type = "text", text } } };
        }
        return null;
    }

    public static void Serve(Files files)
    {
        var utf = new UTF8Encoding(false);
        using (var input = new StreamReader(Console.OpenStandardInput(), utf))
        using (var output = new StreamWriter(Console.OpenStandardOutput(), utf) { AutoFlush = true })
        {
            string line;
            while ((line = input.ReadLine()) != null)
            {
                var response = new Map { {"jsonrpc","2.0"}, {"id",null} };
                try
                {
                    var request = json.Deserialize<Map>(line);
                    if (!request.ContainsKey("id")) continue;
                    response["id"] = request["id"];
                    var result = Dispatch((string)request["method"],
                        request.ContainsKey("params") ? (Map)request["params"] : new Map(), files);
                    if (result == null) response["error"] = Error(-32601, "Method not found");
                    else response["result"] = result;
                }
                catch (Exception) { response["error"] = Error(-32602, "Invalid request or parameters"); }
                output.WriteLine(json.Serialize(response));
            }
        }
    }
}
