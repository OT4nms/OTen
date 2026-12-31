export type PluginProvider = "canva" | "gmail" | "drive" | "github" | "spotify";

export interface PluginActionCard {
  provider: PluginProvider;
  kind: "connect" | "reconnect" | "unconfigured" | "result";
  title: string;
  description: string;
  action_label?: string;
  url?: string;
  retry_prompt?: string;
  missing_scope?: boolean;
  meta?: Record<string, unknown>;
}

export const CANVA_FULL_SCOPES = [
  "design:meta:read",
  "design:content:read",
  "design:content:write",
  "folder:read",
  "folder:write",
  "asset:read",
  "asset:write",
  "brandtemplate:meta:read",
  "brandtemplate:content:read",
  "profile:read",
].join(" ");

export const CANVA_REQUIRED_WRITE_SCOPES = ["design:content:write"] as const;

export function hasRequiredCanvaWriteScopes(scopeRaw: string | null | undefined): boolean {
  const scopes = new Set(
    String(scopeRaw || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
  );
  return CANVA_REQUIRED_WRITE_SCOPES.every((reqScope) => scopes.has(reqScope));
}

export function hasCanvaBrandTemplateScope(scopeRaw: string | null | undefined): boolean {
  const scopes = new Set(
    String(scopeRaw || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
  );
  return scopes.has("brandtemplate:meta:read");
}

export function hasCanvaFolderReadScope(scopeRaw: string | null | undefined): boolean {
  const scopes = new Set(
    String(scopeRaw || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
  );
  return scopes.has("folder:read");
}

export function hasCanvaFolderWriteScope(scopeRaw: string | null | undefined): boolean {
  const scopes = new Set(
    String(scopeRaw || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
  );
  return scopes.has("folder:write");
}

export interface CanvaPresetDef {
  id: string;
  label: string;
  kind: "preset" | "custom";
  presetName?: "doc" | "whiteboard" | "presentation";
  width?: number;
  height?: number;
}

export const CANVA_DESIGN_PRESETS: Record<string, CanvaPresetDef> = {
  presentation: { id: "presentation", label: "Presentation", kind: "preset", presetName: "presentation" },
  doc: { id: "doc", label: "Document", kind: "preset", presetName: "doc" },
  whiteboard: { id: "whiteboard", label: "Whiteboard", kind: "preset", presetName: "whiteboard" },
  instagram_post: { id: "instagram_post", label: "Instagram Post (1080×1080)", kind: "custom", width: 1080, height: 1080 },
  instagram_story: { id: "instagram_story", label: "Instagram Story / Reel (1080×1920)", kind: "custom", width: 1080, height: 1920 },
  youtube_thumbnail: { id: "youtube_thumbnail", label: "YouTube Thumbnail (1280×720)", kind: "custom", width: 1280, height: 720 },
  poster: { id: "poster", label: "Poster (1240×1754)", kind: "custom", width: 1240, height: 1754 },
  flyer: { id: "flyer", label: "Flyer (1240×1754)", kind: "custom", width: 1240, height: 1754 },
  banner: { id: "banner", label: "Banner (1920×640)", kind: "custom", width: 1920, height: 640 },
  facebook_post: { id: "facebook_post", label: "Facebook Post (1200×630)", kind: "custom", width: 1200, height: 630 },
  logo: { id: "logo", label: "Logo (500×500)", kind: "custom", width: 500, height: 500 },
  custom: { id: "custom", label: "Custom (1080×1080)", kind: "custom", width: 1080, height: 1080 },
};

export function resolveCanvaDesignType(
  presetInput?: string,
  widthInput?: number,
  heightInput?: number
): { designType: Record<string, unknown>; label: string; width?: number; height?: number } {
  const norm = String(presetInput || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const w = Number(widthInput);
  const h = Number(heightInput);
  if (Number.isFinite(w) && Number.isFinite(h) && w >= 40 && h >= 40 && w <= 8000 && h <= 8000) {
    const width = Math.round(w);
    const height = Math.round(h);
    return {
      designType: { type: "custom", width, height },
      label: `Custom (${width}×${height})`,
      width,
      height,
    };
  }
  const preset = CANVA_DESIGN_PRESETS[norm] || CANVA_DESIGN_PRESETS.instagram_post;
  if (preset.kind === "preset" && preset.presetName) {
    return {
      designType: { type: "preset", name: preset.presetName },
      label: preset.label,
    };
  }
  const width = preset.width || 1080;
  const height = preset.height || 1080;
  return {
    designType: { type: "custom", width, height },
    label: preset.label,
    width,
    height,
  };
}

const SECRET_FILE_RE =
  /(^|\/)(\.env(\..+)?|firebase-applet-config\.json|google-services\.json|GoogleService-Info\.plist|.*service-account.*\.json|.*firebase-adminsdk.*\.json|id_rsa|id_ed25519|.*\.(pem|key|p12|pfx|jks|keystore|db|sqlite|sqlite3))$/i;

export function isSecretFilePath(rawPath: string): boolean {
  const norm = String(rawPath || "").replace(/\\/g, "/").trim().replace(/^\/+/, "");
  return SECRET_FILE_RE.test(norm);
}

export function isSafeGithubFilePath(rawPath: string): boolean {
  const trimmed = String(rawPath || "").replace(/\\/g, "/").trim();
  if (!trimmed || trimmed.length > 260) return false;
  if (trimmed.startsWith("/") || trimmed.endsWith("/")) return false;
  if (trimmed.includes("..") || trimmed.includes("//") || trimmed.includes("\0")) return false;
  if (/[\r\n]/.test(trimmed)) return false;
  const parts = trimmed.split("/");
  if (parts.some((p) => !p || p === "." || p === ".." || p === ".git")) return false;
  if (isSecretFilePath(trimmed)) return false;
  return true;
}

export interface DetectedPluginIntent {
  providers: PluginProvider[];
  primary: PluginProvider;
  wantsCreate: boolean;
  wantsList: boolean;
  wantsTemplate: boolean;
  wantsFolder: boolean;
  wantsMove: boolean;
  wantsSend: boolean;
  wantsPush: boolean;
}

const CANVA_RE =
  /\b(canva|kanva)\b|كانفا|كانڤا/i;
const CANVA_ACTION_RE =
  /\b(template|templates|templant|templents|design|designs|folder|folders|dossier|poster|flyer|presentation|thumbnail|banner|story|reel|carousel|instagram|slides?|deck|autofill|brand\s*template)\b|(تمبلت|تيمبليت|قالب|قوالب|تصميم|ديزاين|مجلد|ملف|دوسي|بوستر|عرض|بريزنتيشن|انستغرام|ستوري|غلاف|بانر)/i;
const GMAIL_RE =
  /\b(gmail|e-?mail|mail|imail|jmail|sift\s*mail|sifat\s*email)\b|(جيميل|جميل|ايميل|إيميل|الإيميل|بريد|رسالة\s*بريد)/i;
const DRIVE_RE =
  /\b(google\s*drive|gdrive|drive\s+files?|my\s+drive|f\s*drive)\b|(غوغل\s*درايف|جوجل\s*درايف|درايف)/i;
const GITHUB_RE =
  /\b(github|git\s*hub|repo|repos|repository|repositories|pull\s*request|commits?|branches?|push\s+(to\s+|l\s*)?(github|repo))\b|(جيت\s*هاب|غيت\s*هاب|جيتهاب|غيتهاب|ريبو|مستودع)/i;
const SPOTIFY_RE =
  /\b(spotify|recently\s+played|last\s+track|listening\s+history)\b|(سبوتيفاي|سبوتفاي)/i;

const CREATE_VERBS_RE =
  /\b(create|creat|make|build|design|generate|new|add|9ad|9add|sayeb|sawb|dir|idir|bghit|bghitk|creer|créer|fais|faire)\b|(قاد|صاوب|صمم|اعمل|دير|اصنع|أنشئ|انشئ|بغيت|سوي|جديد)/i;
const LIST_VERBS_RE =
  /\b(list|show|get|fetch|read|view|find|open|check|chouf|xof|3tini|jib|warrini|wrini|my\s+|mes\s+)\b|(شوف|عطيني|اعطيني|وريني|جيب|لائحة|قائمة|ديالي)/i;
const TEMPLATE_RE =
  /\b(template|templates|templant|templents|brand\s*template|autofill)\b|(تمبلت|تيمبليت|قالب|قوالب)/i;
const FOLDER_RE =
  /\b(folder|folders|dossier|dossiers|directory)\b|(مجلد|مجلدات|دوسي)/i;
const MOVE_RE =
  /\b(move|put\s+in|rename|7ot\s+f|hat\s+f|déplacer|deplacer)\b|(حط\s*ف|نقل|انقل|بدل\s*السمية)/i;
const SEND_RE =
  /\b(send|sift|sifat|sifet|envoyer|envoie|mail\s+to)\b|(صيفط|سيفط|أرسل|ارسل|ابعث|بعث)/i;
const PUSH_RE =
  /\b(push|upload|commit|publish|tnxro|ncher|naxr|export\s+to\s+github|hat\s+f\s*github|7ot\s+f\s*github|d7el\s+f\s*github|b3at\s+l\s*github)\b|(بوش|ارفع|حط\s*ف|نشر|انشر|تنشر|رفع\s*على)/i;

// Avoid triggering Drive intent on "hard drive", "test drive", "drive a car"
const FALSE_DRIVE_RE = /\b(hard\s+drive|usb\s+drive|flash\s+drive|test\s+drive|drive\s+a\s+car|drive\s+mode)\b/i;

export function detectPluginIntent(rawMessage: string): DetectedPluginIntent | null {
  const msg = String(rawMessage || "").trim();
  if (!msg) return null;

  const providers: PluginProvider[] = [];
  if (CANVA_RE.test(msg)) providers.push("canva");
  if (GMAIL_RE.test(msg)) providers.push("gmail");
  if (DRIVE_RE.test(msg) && !FALSE_DRIVE_RE.test(msg)) providers.push("drive");
  if (GITHUB_RE.test(msg)) providers.push("github");
  if (SPOTIFY_RE.test(msg)) providers.push("spotify");

  if (providers.length === 0) return null;

  // Exclude casual questions like "what is Canva?" or "explain GitHub"
  const isPureDefinition =
    /^(what\s+is|who\s+is|explain|define|how\s+does|difference\s+between|achno\s+howa|xno\s+hwa|شنو\s+هو|ما\s+هو|ما\s+هي|شرح)\s+(canva|gmail|github|spotify|google\s+drive)\b/i.test(
      msg
    ) && !CREATE_VERBS_RE.test(msg) && !LIST_VERBS_RE.test(msg) && !SEND_RE.test(msg) && !PUSH_RE.test(msg);

  if (isPureDefinition && !CANVA_ACTION_RE.test(msg)) {
    return null;
  }

  return {
    providers,
    primary: providers[0],
    wantsCreate: CREATE_VERBS_RE.test(msg),
    wantsList: LIST_VERBS_RE.test(msg),
    wantsTemplate: TEMPLATE_RE.test(msg),
    wantsFolder: FOLDER_RE.test(msg),
    wantsMove: MOVE_RE.test(msg),
    wantsSend: SEND_RE.test(msg),
    wantsPush: PUSH_RE.test(msg),
  };
}

const PROVIDER_DISPLAY: Record<PluginProvider, string> = {
  canva: "Canva",
  gmail: "Gmail",
  drive: "Google Drive",
  github: "GitHub",
  spotify: "Spotify",
};

const PROVIDER_ACCESS_DESC_EN: Record<PluginProvider, string> = {
  canva: "Connect Canva to create designs, browse your designs, and use Brand Templates directly.",
  gmail: "Connect Gmail to send real emails directly from OTen and OTEX Code.",
  drive: "Connect Google Drive to search and view your Drive files.",
  github: "Connect GitHub to inspect repos, create repositories/issues, and push project files.",
  spotify: "Connect Spotify to view your recently played tracks.",
};

const PROVIDER_ACCESS_DESC_DR: Record<PluginProvider, string> = {
  canva: "ربط حساب Canva باش نقدر نقاد ليك التصاميم والقوالب (Templates) ديريكت من هنا.",
  gmail: "ربط Gmail باش نقدر نصيفط ليك الإيميلات ديريكت من OTen و OTEX Code.",
  drive: "ربط Google Drive باش نشوف ونقلب ليك فالملفات ديالك.",
  github: "ربط GitHub باش نخدم على الـ Repos، نقاد مشاريع، ونرفع الكود ديريكت.",
  spotify: "ربط Spotify باش نشوف آخر الأغاني لي سمعتي.",
};

export function buildMissingPluginCard(params: {
  provider: PluginProvider;
  configured: boolean;
  connected: boolean;
  missingScope?: boolean;
  expired?: boolean;
  retryPrompt?: string;
  isDarija?: boolean;
}): PluginActionCard {
  const name = PROVIDER_DISPLAY[params.provider];
  const dr = Boolean(params.isDarija);

  if (!params.configured && params.provider !== "gmail" && params.provider !== "drive") {
    return {
      provider: params.provider,
      kind: "unconfigured",
      title: dr ? `${name} ما مفعلش فالسيرفر بعد` : `${name} OAuth is not configured yet`,
      description: dr
        ? `مفاتيح ${name} (CLIENT_ID / CLIENT_SECRET) مازال ما مضافينش فإعدادات السيرفر. فتح صفحة Plugins باش تشوف التفاصيل.`
        : `Server OAuth credentials for ${name} are not set yet. Open Plugins to review setup details.`,
      action_label: "Open Plugins",
      retry_prompt: params.retryPrompt,
    };
  }

  if (params.missingScope) {
    return {
      provider: params.provider,
      kind: "reconnect",
      title: dr ? `خاصك تعاود تربط ${name} بصلاحيات جديدة` : `Update ${name} permissions`,
      description: dr
        ? `${name} مربوط ولكن ناقصاه صلاحية الإنشاء والتعديل (Write Access). ضغط باش تعطي الأكسيس ونكمل ليك.`
        : `${name} is connected without write/template permissions. Reconnect once to grant full access.`,
      action_label: dr ? `تحديث صلاحيات ${name}` : `Grant ${name} Access`,
      retry_prompt: params.retryPrompt,
      missing_scope: true,
    };
  }

  if (params.expired) {
    return {
      provider: params.provider,
      kind: "reconnect",
      title: dr ? `انتهت صلاحية الربط مع ${name}` : `Reconnect ${name}`,
      description: dr
        ? `الجلسة ديال ${name} سالات. ضغط هنا باش تجدد الربط وتكمل المهمة.`
        : `Your ${name} access expired. Reconnect once to continue this task.`,
      action_label: dr ? `إعادة ربط ${name}` : `Reconnect ${name}`,
      retry_prompt: params.retryPrompt,
    };
  }

  return {
    provider: params.provider,
    kind: "connect",
    title: dr ? `ربط ${name} باش نكمل` : `Connect ${name} to continue`,
    description: dr ? PROVIDER_ACCESS_DESC_DR[params.provider] : PROVIDER_ACCESS_DESC_EN[params.provider],
    action_label: dr ? `ربط ${name}` : `Connect ${name}`,
    retry_prompt: params.retryPrompt,
  };
}

export function parseCanvaPresetFromMessage(msg: string): string {
  if (/\b(presentation|slides?|deck|ppt|powerpoint)\b|عرض|بريزنتيشن/i.test(msg)) return "presentation";
  if (/\b(whiteboard|canvas|board)\b|سبورة/i.test(msg)) return "whiteboard";
  if (/\b(doc|document|cv|resume|report)\b|مستند|تقرير|سيرة/i.test(msg)) return "doc";
  if (/\b(story|reel|tiktok|vertical|9:16)\b|ستوري|ريل/i.test(msg)) return "instagram_story";
  if (/\b(youtube|thumbnail|yt)\b|يوتيوب|ثامبنيل/i.test(msg)) return "youtube_thumbnail";
  if (/\b(poster|flyer|a4|brochure)\b|بوستر|ملصق|فلاير/i.test(msg)) return "poster";
  if (/\b(banner|header|cover)\b|بانر|غلاف/i.test(msg)) return "banner";
  if (/\b(logo|icon)\b|لوغو|شعار/i.test(msg)) return "logo";
  if (/\b(facebook|fb|og)\b|فيسبوك|فايسبوك/i.test(msg)) return "facebook_post";
  return "instagram_post";
}

export function parseCanvaDesignTitle(msg: string): string {
  const quoted = msg.match(/["'«»“”]([^"'«»“”]{2,80})["'«»“”]/);
  if (quoted?.[1]) return quoted[1].trim();
  const titled = msg.match(/\b(?:titled|called|name[d]?|smiytou?|smito|title)\s+([^\n.,;]{2,60})/i);
  if (titled?.[1]) return titled[1].trim();
  const cleaned = msg
    .replace(/\b(canva|kanva|create|make|design|build|template|templant|new|me|a|an|the|in|on|f|for|l|9ad|sayeb|sawb|dir|bghit)\b/gi, " ")
    .replace(/(كانفا|قاد|صاوب|صمم|دير|بغيت|ف|ل|ديال|تمبلت|قالب|تصميم)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length >= 2 && cleaned.length <= 70) return cleaned;
  return "OTen Design";
}

export function parseGithubRepoNameFromMessage(msg: string, fallback = "oten-project"): string {
  const quoted = msg.match(/["'«»“”]([a-zA-Z0-9._-]{2,64})["'«»“”]/);
  if (quoted?.[1]) return quoted[1];
  const explicit = msg.match(/\b(?:repo|repository)\s+(?:named|called|is|:)?\s*([a-zA-Z0-9._-]{2,64})/i);
  if (explicit?.[1] && !/^(to|on|in|f|l|for|and|with|my|new)$/i.test(explicit[1])) {
    return explicit[1];
  }
  const slug = fallback
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return slug || "oten-project";
}

export function parseCanvaFolderName(msg: string): string {
  const quoted = msg.match(/["'«»“”]([^"'«»“”]{1,80})["'«»“”]/);
  if (quoted?.[1]) return quoted[1].trim();
  const named = msg.match(/\b(?:folder|dossier)\s+(?:named|called|smiyto|smiytou|name|is|:)?\s*([^\n.,;]{1,60})/i);
  if (named?.[1]) {
    const candidate = named[1]
      .replace(/\b(in|on|f|into|inside|canva|kanva)\b.*$/i, "")
      .trim();
    if (candidate.length >= 1) return candidate.slice(0, 80);
  }
  const arNamed = msg.match(/(?:مجلد|دوسي)\s+(?:سميتو|باسم|اسم)?\s*([^\n.,;]{1,60})/);
  if (arNamed?.[1]) {
    const candidate = arNamed[1].replace(/(ف|في)\s*كانفا.*$/i, "").trim();
    if (candidate.length >= 1) return candidate.slice(0, 80);
  }
  return "OTen Studio";
}

export const BUILT_WITH_OTEN_BADGE_MD =
  "![Built with OTen](https://img.shields.io/badge/Built%20with-OTen%20Studio-0a0a0a?style=for-the-badge&logo=sparkles&logoColor=white)";

export const BUILT_WITH_OTEN_FOOTER_MD =
  "\n\n---\n\n<div align=\"center\">\n  <sub>Built with <strong>OTen Studio</strong> · Powered by <strong>OTEX Code</strong></sub>\n</div>\n";

export function injectBuiltWithOtenReadme(existingContent: string | null | undefined, projectName: string, description = ""): string {
  const base = String(existingContent || "").trim();
  if (!base) {
    const safeName = String(projectName || "OTen Project").trim();
    const safeDesc = String(description || "Project built and published with OTen Studio & OTEX Code.").trim();
    return `# ${safeName}\n\n${BUILT_WITH_OTEN_BADGE_MD}\n\n${safeDesc}\n${BUILT_WITH_OTEN_FOOTER_MD}`;
  }
  if (/built[\s%20_-]+with[\s%20_-]+oten/i.test(base)) {
    return base.endsWith("\n") ? base : `${base}\n`;
  }
  const lines = base.split(/\r?\n/);
  if (lines[0]?.startsWith("# ")) {
    const rest = lines.slice(1).join("\n").replace(/^\s+/, "");
    return `${lines[0]}\n\n${BUILT_WITH_OTEN_BADGE_MD}\n\n${rest}${BUILT_WITH_OTEN_FOOTER_MD}`;
  }
  return `${BUILT_WITH_OTEN_BADGE_MD}\n\n${base}${BUILT_WITH_OTEN_FOOTER_MD}`;
}

export function appendBuiltWithOtenDescription(description: string | undefined): string {
  const clean = String(description || "").trim();
  if (/built with oten/i.test(clean)) return clean.slice(0, 300);
  if (!clean) return "Built with OTen Studio";
  return `${clean} — Built with OTen Studio`.slice(0, 300);
}

