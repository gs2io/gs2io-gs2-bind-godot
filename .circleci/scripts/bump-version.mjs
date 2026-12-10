import { readFile, writeFile } from "node:fs/promises";

import { nextReleaseVersion } from "./release-version.mjs";

const manifestUrl = new URL("../../package.json", import.meta.url);
const pluginCfgUrl = new URL("../../plugin.cfg", import.meta.url);

const manifestContent = await readFile(manifestUrl, "utf8");
const pluginCfgContent = await readFile(pluginCfgUrl, "utf8");
const manifest = JSON.parse(manifestContent);

const currentVersion = manifest.version;
const nextVersion = nextReleaseVersion(currentVersion);
const pkgToken = `"version": "${currentVersion}"`;
const cfgToken = `version="${currentVersion}"`;

if (manifestContent.split(pkgToken).length - 1 !== 1) {
  throw new Error("Expected exactly one version token in package.json.");
}
if (pluginCfgContent.split(cfgToken).length - 1 !== 1) {
  throw new Error("Expected exactly one version token in plugin.cfg.");
}

if (!process.argv.includes("--dry-run")) {
  await writeFile(manifestUrl, manifestContent.replace(pkgToken, `"version": "${nextVersion}"`), "utf8");
  await writeFile(pluginCfgUrl, pluginCfgContent.replace(cfgToken, `version="${nextVersion}"`), "utf8");
}

console.log(`${currentVersion} -> ${nextVersion}`);
