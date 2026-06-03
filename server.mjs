import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const root = "E:\\stu\\codex_text";
http.createServer((req, res) => {
    const filePath = path.join(root, req.url === "/" ? "/welcome.html" : req.url);
    fs.readFile(filePath, (err, data) => {
        if (err) { res.writeHead(404); res.end("Not found"); return; }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(data);
    });
}).listen(8080, "127.0.0.1", () => console.log("OK"));
