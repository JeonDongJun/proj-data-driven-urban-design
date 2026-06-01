import process from "node:process";
import { loadScenario, resolveFromRoot } from "./lib/config.mjs";
import { startStaticServer } from "./lib/static-server.mjs";

const host = process.env.CAPTURE_HOST || "127.0.0.1";
const port = Number(process.env.CAPTURE_PORT || 5173);
const vworldApiKey = process.env.VWORLD_API_KEY || "";
const vworldDomain = process.env.VWORLD_DOMAIN || host;

const { scenarioPath } = loadScenario();
const { baseUrl } = await startStaticServer({
  publicDir: resolveFromRoot("public"),
  scenarioPath,
  host,
  port,
  runtimeConfig: {
    vworldApiKey,
    vworldDomain
  }
});
const url = new URL(baseUrl);

console.log(`Preview server: ${url.toString()}`);
console.log("Press Ctrl+C to stop.");
