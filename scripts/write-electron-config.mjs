import fs from "node:fs";
import path from "node:path";

const DEFAULT_FALLBACK_BACKEND_URL =
  "https://ais-pre-3lj62ahtz2d7rhpwbg5djr-318798534915.europe-west1.run.app";

function resolveSafeBackendUrl(raw) {
  const candidate = String(raw || "").trim().replace(/\/+$/, "");
  if (!candidate) return DEFAULT_FALLBACK_BACKEND_URL;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === "https:" ||
      (parsed.protocol === "http:" &&
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"))
    ) {
      return parsed.origin;
    }
  } catch {
    // Fall back to default HTTPS backend
  }
  return DEFAULT_FALLBACK_BACKEND_URL;
}

function resolveGithubRepository(raw) {
  const candidate = String(raw || "").trim();
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(candidate) ? candidate : "";
}

const outDir = path.resolve("dist-electron");
fs.mkdirSync(outDir, { recursive: true });

// Ensure compiled CommonJS Electron output runs cleanly inside a "type": "module" repo.
fs.writeFileSync(
  path.join(outDir, "package.json"),
  JSON.stringify({ type: "commonjs" }, null, 2) + "\n",
  "utf8"
);

// Bake runtime-safe public configuration (never secrets!) into dist-electron/.
const runtimeConfig = {
  defaultBackendUrl: resolveSafeBackendUrl(process.env.OTEN_BACKEND_URL),
  githubRepository: resolveGithubRepository(
    process.env.OTEN_GITHUB_REPOSITORY || process.env.GITHUB_REPOSITORY
  ),
  builtAt: new Date().toISOString(),
};

fs.writeFileSync(
  path.join(outDir, "runtime-config.json"),
  JSON.stringify(runtimeConfig, null, 2) + "\n",
  "utf8"
);

console.log(
  `[electron-config] Baked backend=${runtimeConfig.defaultBackendUrl}` +
    (runtimeConfig.githubRepository ? ` repo=${runtimeConfig.githubRepository}` : "")
);
