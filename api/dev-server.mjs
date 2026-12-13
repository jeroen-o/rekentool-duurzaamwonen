// Lokaal draaien of hosten op Node 18+ zonder extra pakketten:  node dev-server.mjs  (poort via PORT, standaard 8787)
import http from "node:http";
import worker from "./src/worker.js";

const PORT = Number(process.env.PORT || 8787);
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const request = new Request(`http://${req.headers.host || "localhost"}${req.url}`, {
    method: req.method, headers: req.headers, body: ["GET","HEAD"].includes(req.method) ? undefined : body
  });
  const response = await worker.fetch(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, () => console.log(`API draait op http://localhost:${PORT}`));
