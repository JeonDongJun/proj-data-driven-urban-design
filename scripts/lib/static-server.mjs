import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8"
};

export function createStaticServer({ publicDir, scenarioPath, runtimeConfig = {} }) {
  const resolvedPublicDir = path.resolve(publicDir);
  const resolvedScenarioPath = path.resolve(scenarioPath);

  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === "/scenario.json") {
      serveFile(response, resolvedScenarioPath);
      return;
    }

    const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
    const filePath = path.resolve(resolvedPublicDir, relativePath);

    if (!filePath.startsWith(resolvedPublicDir)) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }

    serveFile(response, filePath, runtimeConfig);
  });

  return server;
}

export async function startStaticServer({
  publicDir,
  scenarioPath,
  host,
  port,
  runtimeConfig = {}
}) {
  let server = createStaticServer({ publicDir, scenarioPath, runtimeConfig });

  try {
    const baseUrl = await listen(server, host, port);
    return { server, baseUrl, port };
  } catch (error) {
    server.close();

    if (error.code !== "EADDRINUSE") {
      throw error;
    }

    server = createStaticServer({ publicDir, scenarioPath, runtimeConfig });
    const baseUrl = await listen(server, host, 0);
    return { server, baseUrl, port: 0 };
  }
}

export function listen(server, host, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      const address = server.address();
      resolve(`http://${address.address}:${address.port}`);
    });
  });
}

function serveFile(response, filePath, runtimeConfig = {}) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  const extension = path.extname(filePath);
  response.writeHead(200, {
    "content-type": MIME_TYPES[extension] || "application/octet-stream",
    "cache-control": "no-store"
  });

  if (path.basename(filePath) === "index.html") {
    const runtimeJson = JSON.stringify({
      apiKey: runtimeConfig.vworldApiKey || "",
      domain: runtimeConfig.vworldDomain || ""
    });
    const html = fs
      .readFileSync(filePath, "utf8")
      .replace('{"apiKey":"","domain":""}', runtimeJson);
    response.end(html);
    return;
  }

  fs.createReadStream(filePath).pipe(response);
}

export function localFileUrl(filePath) {
  return pathToFileURL(path.resolve(filePath)).toString();
}
