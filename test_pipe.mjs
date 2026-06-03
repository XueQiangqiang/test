import net from "node:net";

const pipePath = "\\\\\\\\.\\\\pipe\\\\codex-browser-use-64ad3241-5509-44e9-bd14-c393b8a9d1ae";
console.log("Trying:", pipePath);

const client = net.createConnection(pipePath, () => {
    console.log("Connected");
    const msg = JSON.stringify({type: "ping"});
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32LE(msg.length, 0);
    client.write(Buffer.concat([lenBuf, Buffer.from(msg, "utf8")]));
});

client.on("data", (data) => {
    console.log("Data:", data.toString("utf8").substring(0, 500));
    client.end();
});

client.on("error", (err) => {
    console.log("Error:", err.code, err.message);
});

setTimeout(() => { console.log("Timeout"); process.exit(0); }, 4000);
