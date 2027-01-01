export const OTEX_MAX_IMPORT_FILES = 100;
export const OTEX_MAX_IMPORT_FILE_BYTES = 256 * 1024;
export const OTEX_MAX_IMPORT_TOTAL_BYTES = 4 * 1024 * 1024;
export const OTEX_MAX_IMPORT_DEPTH = 8;

export const OTEX_IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".cache",
  "__pycache__",
  ".venv",
  "venv",
  "coverage",
  "release",
  "target",
  "bin",
  "obj",
  ".ssh",
  ".aws",
  ".kube",
  ".gnupg",
  ".terraform",
  ".parcel-cache",
  ".turbo",
]);

const BINARY_EXT_RE =
  /\.(png|jpe?g|gif|webp|ico|bmp|tiff?|pdf|zip|tar|gz|bz2|xz|7z|rar|exe|dll|so|dylib|apk|ipa|dmg|msi|mp3|mp4|wav|ogg|flac|mov|avi|webm|woff2?|ttf|otf|eot|db|sqlite3?|class|o|a|pyc|pyo|wasm)$/i;

const SAFE_ENV_TEMPLATE_RE = /^\.env\.(?:example|sample|template|dist)$/i;

const SENSITIVE_FILE_RE =
  /^(?:\.env(?:\..+)?|.*\.env|\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.htpasswd|id_rsa(?:\..+)?|id_ed25519(?:\..+)?|id_ecdsa(?:\..+)?|id_dsa(?:\..+)?|credentials\.json|secrets?\.(?:json|ya?ml|toml|ini|cfg|conf|txt|xml)|service-account.*\.json|firebase-adminsdk.*\.json|google-services\.json|googleservice-info\.plist|token\.json|.*\.pem|.*\.key|.*\.p12|.*\.pfx|.*\.jks|.*\.keystore|.*\.ppk|.*\.kdbx|.*\.tfvars|.*\.tfstate(?:\..+)?)$/i;

const SENSITIVE_NAME_HINT_RE =
  /(?:^|[-_.])(secret|secrets|credential|credentials|private[-_]?key|api[-_]?key|auth[-_]?token|access[-_]?token)(?:[-_.]|$)/i;

const CONFIG_EXT_RE = /\.(json|ya?ml|toml|ini|cfg|conf|txt|xml|properties)$/i;

export function hasIgnoredDirSegment(relPath: string): boolean {
  const parts = relPath.replace(/\\/g, "/").split("/").filter(Boolean);
  // Check directory segments (all segments except the final filename, or all if path ends with /)
  const dirParts = relPath.endsWith("/") ? parts : parts.slice(0, -1);
  return dirParts.some((seg) => OTEX_IGNORED_DIRS.has(seg));
}

export function isSensitiveOtexPath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, "/");
  const parts = norm.split("/").filter(Boolean);
  if (parts.some((seg) => OTEX_IGNORED_DIRS.has(seg) && (seg === ".ssh" || seg === ".aws" || seg === ".kube" || seg === ".gnupg" || seg === ".terraform"))) {
    return true;
  }
  const base = parts[parts.length - 1] || "";
  if (!base) return false;
  if (SAFE_ENV_TEMPLATE_RE.test(base)) return false;
  if (SENSITIVE_FILE_RE.test(base)) return true;
  if (CONFIG_EXT_RE.test(base) && SENSITIVE_NAME_HINT_RE.test(base)) return true;
  return false;
}

export function isBinaryOtexPath(relPath: string): boolean {
  return BINARY_EXT_RE.test(relPath);
}

export function sanitizeRelativeImportPath(rawPath: string): string | null {
  const norm = rawPath.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!norm || norm.includes("\0") || /^[a-zA-Z]:/.test(norm)) return null;
  const parts = norm.split("/").filter(Boolean);
  if (parts.length === 0 || parts.some((p) => p === "." || p === "..")) return null;
  return parts.join("/");
}

export interface FolderImportSkippedSummary {
  sensitive: number;
  ignored: number;
  binary: number;
  oversized: number;
  limit: number;
  samples: string[];
}

export interface PendingFolderImport {
  source: "electron" | "web-picker" | "web-input";
  name: string;
  localPath?: string;
  files: Array<{ path: string; content: string; sizeBytes: number }>;
  totalBytes: number;
  skipped: FolderImportSkippedSummary;
}

export function createEmptySkipped(): FolderImportSkippedSummary {
  return { sensitive: 0, ignored: 0, binary: 0, oversized: 0, limit: 0, samples: [] };
}

function recordSkip(
  skipped: FolderImportSkippedSummary,
  kind: keyof Omit<FolderImportSkippedSummary, "samples">,
  label: string
) {
  skipped[kind] += 1;
  if (skipped.samples.length < 18) {
    const tag =
      kind === "sensitive"
        ? "sensitive"
        : kind === "ignored"
          ? "ignored"
          : kind === "binary"
            ? "binary"
            : kind === "oversized"
              ? "too large"
              : "limit";
    skipped.samples.push(`${label} (${tag})`);
  }
}

interface DirectoryPickerHandle {
  name: string;
  entries: () => AsyncIterableIterator<[string, DirectoryPickerEntryHandle]>;
}

type DirectoryPickerEntryHandle =
  | { kind: "directory"; name: string; entries: () => AsyncIterableIterator<[string, DirectoryPickerEntryHandle]> }
  | { kind: "file"; name: string; getFile: () => Promise<File> };

type WindowWithDirPicker = Window & {
  showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<DirectoryPickerHandle>;
};

export function supportsBrowserDirectoryPicker(): boolean {
  return typeof window !== "undefined" && typeof (window as WindowWithDirPicker).showDirectoryPicker === "function";
}

/**
 * Uses the File System Access API (`window.showDirectoryPicker`) when available.
 * Returns:
 * - `{ status: "ok", data }` on successful folder scan (NOT uploaded yet)
 * - `{ status: "canceled" }` if the user canceled the picker
 * - `{ status: "fallback" }` if unsupported or blocked (e.g., inside an iframe), so caller falls back to `<input webkitdirectory>`
 */
export async function pickFolderWithBrowserPicker(): Promise<
  | { status: "ok"; data: PendingFolderImport }
  | { status: "canceled" }
  | { status: "fallback" }
> {
  const win = window as WindowWithDirPicker;
  if (typeof win.showDirectoryPicker !== "function") {
    return { status: "fallback" };
  }

  let rootHandle: DirectoryPickerHandle;
  try {
    rootHandle = await win.showDirectoryPicker({ mode: "read" });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { status: "canceled" };
    }
    // SecurityError / NotAllowedError inside iframes or restricted contexts -> fallback to input[webkitdirectory]
    return { status: "fallback" };
  }

  const rootName = (rootHandle.name || "Imported Project").trim().slice(0, 80);
  const files: PendingFolderImport["files"] = [];
  const skipped = createEmptySkipped();
  const seen = new Set<string>();
  let totalBytes = 0;

  const walk = async (dir: DirectoryPickerHandle, prefix: string, depth: number) => {
    if (depth > OTEX_MAX_IMPORT_DEPTH) return;
    for await (const [entryName, handle] of dir.entries()) {
      const rel = prefix ? `${prefix}/${entryName}` : entryName;
      if (handle.kind === "directory") {
        if (OTEX_IGNORED_DIRS.has(entryName)) {
          recordSkip(skipped, "ignored", `${rel}/`);
          continue;
        }
        await walk(handle as DirectoryPickerHandle, rel, depth + 1);
        continue;
      }

      const cleanPath = sanitizeRelativeImportPath(rel);
      if (!cleanPath || seen.has(cleanPath)) continue;
      if (isSensitiveOtexPath(cleanPath)) {
        recordSkip(skipped, "sensitive", cleanPath);
        continue;
      }
      if (hasIgnoredDirSegment(cleanPath)) {
        recordSkip(skipped, "ignored", cleanPath);
        continue;
      }
      if (isBinaryOtexPath(cleanPath)) {
        recordSkip(skipped, "binary", cleanPath);
        continue;
      }
      if (files.length >= OTEX_MAX_IMPORT_FILES) {
        recordSkip(skipped, "limit", cleanPath);
        continue;
      }

      let file: File;
      try {
        file = await handle.getFile();
      } catch {
        continue;
      }
      if (file.size === 0 || file.size > OTEX_MAX_IMPORT_FILE_BYTES) {
        recordSkip(skipped, "oversized", cleanPath);
        continue;
      }
      if (totalBytes + file.size > OTEX_MAX_IMPORT_TOTAL_BYTES) {
        recordSkip(skipped, "limit", cleanPath);
        continue;
      }

      let content: string;
      try {
        content = await file.text();
      } catch {
        continue;
      }
      if (content.includes("\0")) {
        recordSkip(skipped, "binary", cleanPath);
        continue;
      }

      seen.add(cleanPath);
      files.push({ path: cleanPath, content, sizeBytes: file.size });
      totalBytes += file.size;
    }
  };

  await walk(rootHandle, "", 0);
  files.sort((a, b) => a.path.localeCompare(b.path));

  return {
    status: "ok",
    data: {
      source: "web-picker",
      name: rootName,
      files,
      totalBytes,
      skipped,
    },
  };
}

/**
 * Scans files returned by `<input type="file" webkitdirectory>` without uploading them.
 */
export async function scanBrowserDirectoryInput(fileList: FileList | File[]): Promise<PendingFolderImport> {
  const files: PendingFolderImport["files"] = [];
  const skipped = createEmptySkipped();
  const seen = new Set<string>();
  const loggedIgnoredDirs = new Set<string>();
  let rootName = "Imported Folder";
  let totalBytes = 0;

  for (const file of Array.from(fileList)) {
    const rawRel =
      "webkitRelativePath" in file && file.webkitRelativePath ? file.webkitRelativePath : file.name;
    const normRel = rawRel.replace(/\\/g, "/");
    const slashIdx = normRel.indexOf("/");
    if (slashIdx > 0 && rootName === "Imported Folder") {
      rootName = normRel.slice(0, slashIdx).trim().slice(0, 80) || rootName;
    }
    const stripped = slashIdx >= 0 ? normRel.slice(slashIdx + 1) : normRel;
    const cleanPath = sanitizeRelativeImportPath(stripped);
    if (!cleanPath || seen.has(cleanPath)) continue;

    // Group ignored directories cleanly so skipped samples stay readable
    const dirSegments = cleanPath.split("/").slice(0, -1);
    const firstIgnored = dirSegments.find((seg) => OTEX_IGNORED_DIRS.has(seg));
    if (firstIgnored) {
      const idx = dirSegments.indexOf(firstIgnored);
      const dirKey = dirSegments.slice(0, idx + 1).join("/") + "/";
      if (!loggedIgnoredDirs.has(dirKey)) {
        loggedIgnoredDirs.add(dirKey);
        recordSkip(skipped, "ignored", dirKey);
      } else {
        skipped.ignored += 1;
      }
      continue;
    }

    if (isSensitiveOtexPath(cleanPath)) {
      recordSkip(skipped, "sensitive", cleanPath);
      continue;
    }
    if (isBinaryOtexPath(cleanPath)) {
      recordSkip(skipped, "binary", cleanPath);
      continue;
    }
    if (files.length >= OTEX_MAX_IMPORT_FILES) {
      recordSkip(skipped, "limit", cleanPath);
      continue;
    }
    if (file.size === 0 || file.size > OTEX_MAX_IMPORT_FILE_BYTES) {
      recordSkip(skipped, "oversized", cleanPath);
      continue;
    }
    if (totalBytes + file.size > OTEX_MAX_IMPORT_TOTAL_BYTES) {
      recordSkip(skipped, "limit", cleanPath);
      continue;
    }

    let content: string;
    try {
      content = await file.text();
    } catch {
      continue;
    }
    if (content.includes("\0")) {
      recordSkip(skipped, "binary", cleanPath);
      continue;
    }

    seen.add(cleanPath);
    files.push({ path: cleanPath, content, sizeBytes: file.size });
    totalBytes += file.size;
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  return {
    source: "web-input",
    name: rootName,
    files,
    totalBytes,
    skipped,
  };
}
