import { OTEX_PRO_WEB_CRAFT_CORE } from "./otexWebCraftCore.ts";

export interface OtexMediaImage {
  id: string;
  url: string;
  thumbnail_url: string;
  alt: string;
  width: number;
  height: number;
  source: string;
  photographer?: string;
  license?: string;
  query: string;
  orientation: "landscape" | "portrait" | "square";
}

export type OtexVisualStyle =
  | "auto"
  | "editorial"
  | "luxury-dark"
  | "bento-saas"
  | "minimal-light"
  | "bold-glass"
  | "warm-craft";

export type OtexMotionLevel = "off" | "subtle" | "kinetic" | "cinematic";

export type OtexAccentPreset =
  | "auto"
  | "emerald"
  | "sapphire"
  | "teal"
  | "amber"
  | "crimson"
  | "monochrome";

export type OtexFontPreset =
  | "auto"
  | "editorial-serif"
  | "modern-geometric"
  | "luxury-classic"
  | "bold-display";

export interface OtexDesignOptions {
  style?: OtexVisualStyle;
  motion?: OtexMotionLevel;
  accent?: OtexAccentPreset;
  fonts?: OtexFontPreset;
  include_images?: boolean;
  dark_mode_toggle?: boolean;
  multilingual?: boolean;
  interactive_forms?: boolean;
  filters_search?: boolean;
  charts_metrics?: boolean;
}

const VALID_STYLES = new Set<OtexVisualStyle>([
  "auto",
  "editorial",
  "luxury-dark",
  "bento-saas",
  "minimal-light",
  "bold-glass",
  "warm-craft",
]);
const VALID_MOTIONS = new Set<OtexMotionLevel>(["off", "subtle", "kinetic", "cinematic"]);
const VALID_ACCENTS = new Set<OtexAccentPreset>([
  "auto",
  "emerald",
  "sapphire",
  "teal",
  "amber",
  "crimson",
  "monochrome",
]);
const VALID_FONTS = new Set<OtexFontPreset>([
  "auto",
  "editorial-serif",
  "modern-geometric",
  "luxury-classic",
  "bold-display",
]);

export function normalizeOtexDesignOptions(raw: unknown): Required<OtexDesignOptions> {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const style = String(obj.style || "auto").toLowerCase() as OtexVisualStyle;
  const motion = String(obj.motion || "cinematic").toLowerCase() as OtexMotionLevel;
  const accent = String(obj.accent || "auto").toLowerCase() as OtexAccentPreset;
  const fonts = String(obj.fonts || "auto").toLowerCase() as OtexFontPreset;

  return {
    style: VALID_STYLES.has(style) ? style : "auto",
    motion: VALID_MOTIONS.has(motion) ? motion : "cinematic",
    accent: VALID_ACCENTS.has(accent) ? accent : "auto",
    fonts: VALID_FONTS.has(fonts) ? fonts : "auto",
    include_images: obj.include_images !== false,
    dark_mode_toggle: Boolean(obj.dark_mode_toggle),
    multilingual: Boolean(obj.multilingual),
    interactive_forms: obj.interactive_forms !== false,
    filters_search: Boolean(obj.filters_search),
    charts_metrics: Boolean(obj.charts_metrics),
  };
}

const DOMAIN_QUERY_MAP: Array<{ pattern: RegExp; queries: string[] }> = [
  {
    pattern: /\b(doctor|doctour|douctour|docteur|doktor|tbib|medecin|clinic|clinique|hospital|health|medical|cardio|dentist|dentaire|pharmacy)\b|(?:médecin|طبيب|عيادة|صحة|طب|مستشفى)/i,
    queries: [
      "modern doctor clinic consultation",
      "bright medical clinic interior",
      "doctor stethoscope patient care",
      "modern healthcare laboratory equipment",
    ],
  },
  {
    pattern: /\b(restaurant|cafe|coffee|bistro|bakery|pizza|food|menu|chef|cuisine)\b|(?:مطعم|مقهى|قهوة|طبخ|حلويات)/i,
    queries: [
      "coffee shop barista latte",
      "fine dining restaurant interior",
      "artisan gourmet food plating",
      "modern cafe aesthetic interior",
    ],
  },
  {
    pattern: /\b(gym|fitness|workout|sport|yoga|coach|crossfit|training)\b|(?:رياضة|جيم|لياقة)/i,
    queries: [
      "modern gym fitness training",
      "athlete workout dark lighting",
      "yoga wellness studio interior",
    ],
  },
  {
    pattern: /\b(real\s*estate|immobilier|architecture|villa|house|apartment|interior|hotel|riad)\b|(?:عقار|هندسة|فندق|فيلا)/i,
    queries: [
      "modern luxury architecture interior",
      "minimalist living room daylight",
      "contemporary house exterior pool",
    ],
  },
  {
    pattern: /\b(shop|store|ecommerce|e-commerce|boutique|fashion|clothing|watch|jewelry|perfume|product)\b|(?:متجر|ملابس|موضة|عطور|ساعات)/i,
    queries: [
      "minimalist fashion studio editorial",
      "luxury watch product photography",
      "modern boutique store interior",
    ],
  },
  {
    pattern: /\b(travel|tour|trip|flight|agency|morocco|marrakech|beach|vacation)\b|(?:سفر|سياحة|رحلات|المغرب)/i,
    queries: [
      "luxury travel landscape sunset",
      "morocco architecture riad courtyard",
      "tropical beach aerial view",
    ],
  },
  {
    pattern: /\b(school|academy|course|education|learning|university|teacher)\b|(?:مدرسة|تعليم|دروس|أكاديمية)/i,
    queries: [
      "modern university library workspace",
      "students studying laptop classroom",
      "minimalist desk notebook coffee",
    ],
  },
  {
    pattern: /\b(barber|salon|spa|beauty|skincare|cosmetic|hair)\b|(?:صالون|حلاقة|تجميل|عناية)/i,
    queries: [
      "minimalist skincare spa aesthetic",
      "modern beauty salon interior",
      "luxury cosmetics bottle photography",
    ],
  },
  {
    pattern: /\b(car|auto|garage|motor|dealership|vehicle|ev)\b|(?:سيارة|سيارات|كراج)/i,
    queries: [
      "sports car studio lighting",
      "modern luxury car dashboard",
      "electric vehicle minimalist road",
    ],
  },
  {
    pattern: /\b(game|gaming|esports|arcade|streamer|twitch|console|vr|3d)\b|(?:العاب|ألعاب|جيمنج)/i,
    queries: [
      "gaming setup neon dark desk",
      "esports arena dramatic lighting",
      "modern pc gaming monitor studio",
    ],
  },
  {
    pattern: /\b(ai|cyber|security|hacker|network|cloud|data|analytics|fintech|crypto|bank|finance|investing|trading)\b|(?:أمن|ذكاء|بنك|تمويل|استثمار)/i,
    queries: [
      "modern dark server room lighting",
      "minimalist fintech laptop workspace",
      "abstract glass architecture blue light",
    ],
  },
  {
    pattern: /\b(music|dj|podcast|studio|audio|video|film|cinema|photo|photography|camera)\b|(?:موسيقى|تصوير|فيديو|كاميرا|بودكاست)/i,
    queries: [
      "recording studio microphone moody lighting",
      "cinema camera lens dark studio",
      "creative photographer workspace",
    ],
  },
  {
    pattern: /\b(law|lawyer|legal|avocat|cabinet|consulting|accountant|audit|corporate)\b|(?:محامي|محاماة|استشارة|قانون)/i,
    queries: [
      "modern law office architecture interior",
      "minimalist executive boardroom daylight",
      "luxury corporate glass building",
    ],
  },
  {
    pattern: /\b(event|wedding|festival|party|concert|dj|catering)\b|(?:حفل|زفاف|مناسبات)/i,
    queries: [
      "luxury evening event lighting interior",
      "editorial wedding table decor aesthetic",
      "concert stage moody lighting",
    ],
  },
  {
    pattern: /\b(construction|engineering|industrial|logistics|shipping|delivery|solar|energy)\b|(?:بناء|هندسة|توصيل|شحن|طاقة)/i,
    queries: [
      "modern architectural concrete building",
      "minimalist engineering blueprint desk",
      "modern solar panels aerial view",
    ],
  },
  {
    pattern: /\b(portfolio|designer|agency|studio|creative|developer|freelance|saas|startup|dashboard|analytics|tech|software|موقع|وكالة|تصميم|شركة|برمجة)\b/i,
    queries: [
      "minimalist creative studio workspace",
      "modern laptop desk design",
      "abstract modern architecture glass",
    ],
  },
];

export function deriveImageQueriesFromPrompt(prompt: string, maxQueries = 4): string[] {
  const clean = String(prompt || "").trim();
  const out: string[] = [];
  const seen = new Set<string>();

  for (const entry of DOMAIN_QUERY_MAP) {
    if (entry.pattern.test(clean)) {
      for (const q of entry.queries) {
        if (!seen.has(q) && out.length < maxQueries) {
          seen.add(q);
          out.push(q);
        }
      }
      if (out.length >= maxQueries) return out;
    }
  }

  // Fallback: extract clean English words if no domain matched
  const words = clean
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 3 &&
        !/^(?:the|and|for|with|that|this|from|build|creat|create|make|website|site|web|app|page|pages|lia|liya|dyal|dyali|bghit|9ad|sayeb|wadir|dir|code|in|gardii|gradii|nta|maxi|ana|please|modern|nice|best|full|pro)$/i.test(
          w
        )
    )
    .slice(0, 4);

  if (words.length > 0 && out.length < maxQueries) {
    const q = words.join(" ");
    if (!seen.has(q)) {
      seen.add(q);
      out.push(q);
    }
  }

  if (out.length === 0) {
    out.push("minimalist modern architecture interior", "creative design workspace desk");
  }
  return out.slice(0, maxQueries);
}

export function isSafeMediaUrl(raw: unknown): boolean {
  const str = String(raw || "").trim();
  if (!str) return false;
  try {
    const parsed = new URL(str);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

const BAD_TITLE_RE =
  /\b(pdf|diagram|chart|map|flag|logo|icon|coat\s+of\s+arms|stamp|newspaper|scan|document|manuscript|poster|memorial|grave|cemetery|plaque|screenshot|wiki)\b/i;

const PREFERRED_SOURCE_SCORE: Record<string, number> = {
  stocksnap: 40,
  pexels: 38,
  unsplash: 38,
  rawpixel: 28,
  wordpress: 18,
  wikimedia: 10,
};

interface OpenverseRawResult {
  id?: string;
  title?: string;
  url?: string;
  thumbnail?: string;
  width?: number;
  height?: number;
  source?: string;
  creator?: string;
  license?: string;
  filetype?: string;
}

export function filterAndNormalizeOpenverseResults(
  rawResults: OpenverseRawResult[],
  query: string,
  limit = 6
): OtexMediaImage[] {
  const seen = new Set<string>();
  const scored: Array<{ img: OtexMediaImage; score: number }> = [];

  for (const r of Array.isArray(rawResults) ? rawResults : []) {
    const url = String(r?.url || "").trim();
    const thumb = String(r?.thumbnail || url).trim();
    if (!isSafeMediaUrl(url)) continue;
    if (seen.has(url)) continue;
    if (/\.(svg|pdf|gif|tif|tiff|bmp)(?:\?|$)/i.test(url)) continue;
    if (r?.filetype && /^(svg|pdf|gif|tif|tiff|bmp)$/i.test(r.filetype)) continue;

    const width = Number(r?.width || 0);
    const height = Number(r?.height || 0);
    if (width > 0 && height > 0) {
      if (width < 640 || height < 400) continue;
      const ratio = width / height;
      if (ratio > 2.6 || ratio < 0.55) continue;
    }

    const title = String(r?.title || query).trim();
    if (BAD_TITLE_RE.test(title)) continue;

    seen.add(url);
    const source = String(r?.source || "openverse").toLowerCase();
    const ratio = width > 0 && height > 0 ? width / height : 1.5;
    const orientation: OtexMediaImage["orientation"] =
      ratio > 1.15 ? "landscape" : ratio < 0.85 ? "portrait" : "square";

    let score = PREFERRED_SOURCE_SCORE[source] ?? 12;
    if (orientation === "landscape") score += 10;
    if (width >= 1200) score += 8;
    if (url.includes("stocksnap.io") || url.includes("images.pexels.com") || url.includes("images.unsplash.com")) {
      score += 12;
    }
    // Prefer clean short descriptive titles over camera filenames like DSC_0192.JPG
    if (!/^(?:dsc|img|p\d{5}|image|photo)[_-]?\d/i.test(title)) score += 6;

    scored.push({
      score,
      img: {
        id: String(r?.id || `${source}-${scored.length}`),
        url,
        thumbnail_url: isSafeMediaUrl(thumb) ? thumb : url,
        alt: title.slice(0, 120) || query,
        width: width || 1280,
        height: height || 853,
        source,
        photographer: r?.creator ? String(r.creator).slice(0, 60) : undefined,
        license: r?.license ? String(r.license).slice(0, 24) : undefined,
        query,
        orientation,
      },
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, limit))
    .map((x) => x.img);
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 4500): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function searchOtexStockImages(
  query: string,
  options?: { limit?: number; orientation?: "landscape" | "portrait" | "any"; timeoutMs?: number }
): Promise<OtexMediaImage[]> {
  const cleanQuery = String(query || "").trim().slice(0, 120);
  if (!cleanQuery) return [];
  const limit = Math.max(1, Math.min(12, options?.limit ?? 6));
  const timeoutMs = options?.timeoutMs ?? 4500;

  // Optional Pexels API if configured on the server
  const pexelsKey = process.env.PEXELS_API_KEY?.trim();
  if (pexelsKey) {
    try {
      const orientParam =
        options?.orientation === "portrait"
          ? "&orientation=portrait"
          : options?.orientation === "any"
            ? ""
            : "&orientation=landscape";
      const resp = await fetchWithTimeout(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(cleanQuery)}&per_page=${limit}${orientParam}`,
        { headers: { Authorization: pexelsKey } },
        timeoutMs
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          photos?: Array<{
            id: number;
            width: number;
            height: number;
            photographer?: string;
            alt?: string;
            src?: { large2x?: string; large?: string; medium?: string };
          }>;
        };
        const mapped: OtexMediaImage[] = [];
        for (const p of json.photos || []) {
          const url = p.src?.large2x || p.src?.large || "";
          if (!isSafeMediaUrl(url)) continue;
          const ratio = p.width && p.height ? p.width / p.height : 1.5;
          mapped.push({
            id: `pexels-${p.id}`,
            url,
            thumbnail_url: p.src?.medium || url,
            alt: (p.alt || cleanQuery).slice(0, 120),
            width: p.width || 1280,
            height: p.height || 853,
            source: "pexels",
            photographer: p.photographer,
            license: "pexels",
            query: cleanQuery,
            orientation: ratio > 1.15 ? "landscape" : ratio < 0.85 ? "portrait" : "square",
          });
        }
        if (mapped.length > 0) return mapped.slice(0, limit);
      }
    } catch {
      // Fall through to keyless Openverse resolver
    }
  }

  // Keyless Openverse high-res search — prioritize StockSnap commercial photography first
  const aspectParam =
    options?.orientation === "portrait"
      ? "&aspect_ratio=tall"
      : options?.orientation === "any"
        ? ""
        : "&aspect_ratio=wide";

  const tryOpenverse = async (q: string, extraParams: string): Promise<OtexMediaImage[]> => {
    const url =
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}` +
      `&page_size=${Math.min(20, limit * 3)}&extension=jpg&size=large&mature=false&filter_dead=true${aspectParam}${extraParams}`;
    const resp = await fetchWithTimeout(
      url,
      { headers: { "User-Agent": "OTenCodeStudio/1.0 (+https://oten.app)" } },
      timeoutMs
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as { results?: OpenverseRawResult[] };
    return filterAndNormalizeOpenverseResults(data.results || [], q, limit);
  };

  try {
    const stockSnapFirst = await tryOpenverse(cleanQuery, "&source=stocksnap,rawpixel");
    if (stockSnapFirst.length >= Math.min(2, limit)) {
      return stockSnapFirst.slice(0, limit);
    }
    const broader = await tryOpenverse(cleanQuery, "");
    const merged: OtexMediaImage[] = [];
    const seen = new Set<string>();
    for (const img of [...stockSnapFirst, ...broader]) {
      if (seen.has(img.url)) continue;
      seen.add(img.url);
      merged.push(img);
      if (merged.length >= limit) break;
    }
    if (merged.length > 0) return merged;

    // Secondary fallback: broaden 3+ word queries to first 2 keywords so niche prompts still get crisp photos
    const tokens = cleanQuery.split(/\s+/).filter((t) => t.length >= 3);
    if (tokens.length >= 3) {
      const shortQuery = tokens.slice(0, 2).join(" ");
      return await tryOpenverse(shortQuery, "");
    }
    return [];
  } catch {
    return [];
  }
}

export async function gatherProjectMediaImages(params: {
  prompt: string;
  queries?: string[];
  maxTotal?: number;
  searchFn?: typeof searchOtexStockImages;
}): Promise<OtexMediaImage[]> {
  const search = params.searchFn ?? searchOtexStockImages;
  const maxTotal = Math.max(1, Math.min(8, params.maxTotal ?? 6));
  const cleanCustom = (Array.isArray(params.queries) ? params.queries : [])
    .map((q) => String(q || "").trim())
    .filter((q) => q.length >= 2)
    .slice(0, 4);
  const queries = cleanCustom.length > 0 ? cleanCustom : deriveImageQueriesFromPrompt(params.prompt, 4);

  const batches = await Promise.all(
    queries.map((q) => search(q, { limit: 3, orientation: "landscape" }).catch(() => [] as OtexMediaImage[]))
  );

  const out: OtexMediaImage[] = [];
  const seen = new Set<string>();

  // Interleave results so every query gets represented first
  const maxRound = Math.max(0, ...batches.map((b) => b.length));
  for (let round = 0; round < maxRound && out.length < maxTotal; round++) {
    for (const b of batches) {
      const candidate = b[round];
      if (!candidate || seen.has(candidate.url)) continue;
      seen.add(candidate.url);
      out.push(candidate);
      if (out.length >= maxTotal) break;
    }
  }
  return out;
}

const STYLE_DIRECTIVES: Record<OtexVisualStyle, string> = {
  auto: "Choose the most authentic high-craft visual direction for the domain (modern editorial, crisp contrast, generous whitespace, 60-30-10 color balance, never generic purple AI gradients).",
  editorial: "Visual Style: Modern Editorial — crisp warm/cool off-white canvas, razor-sharp hairline dividers, bold editorial typography, dramatic full-bleed photography with balanced 2-column splits, zero card clutter.",
  "luxury-dark": "Visual Style: Luxury Dark — deep obsidian/charcoal canvas (#090A0C / #111318), subtle specular hairlines, luminous high-contrast imagery, refined metallic/accent highlights, calm ultra-premium spacing.",
  "bento-saas": "Visual Style: Bento SaaS — clean architectural grid with harmonious Bento feature tiles, crisp single-elevation surfaces, tabular numeric metrics, smooth interactive tabs and preview widgets.",
  "minimal-light": "Visual Style: Minimalist Light — pure gallery-grade whitespace, refined hairline borders, restrained monochrome neutrals with one surgical accent color, ultra-legible typography.",
  "bold-glass": "Visual Style: Bold Glass — layered frosted-glass translucent panels (backdrop-filter: blur(18px)), subtle animated mesh lighting behind surfaces, crisp borders, high-contrast legible text.",
  "warm-craft": "Visual Style: Warm Craft — tactile organic palette (stone, linen, espresso or deep forest neutrals), editorial photography, generous rounded warmth, human storytelling rhythm.",
};

const MOTION_DIRECTIVES: Record<OtexMotionLevel, string> = {
  off: "Motion Level: OFF — clean instant state transitions only, zero entrance animations.",
  subtle: "Motion Level: SUBTLE — crisp 180ms cubic-bezier(0.16,1,0.3,1) hover transitions, gentle hero fade-in, sticky header elevation on scroll, smooth scrolling, and subtle image zoom on hover. Strictly animate transform/opacity only and respect prefers-reduced-motion.",
  kinetic: "Motion Level: KINETIC — rich modern web motion! Include: (1) smooth staggered IntersectionObserver scroll-reveal entrances (`[data-reveal]`), (2) smooth hero entrance choreography with floating accent depth, (3) interactive hover lift + subtle image scale on cards, (4) animated number counters when visible, (5) sticky glass header that shrinks/elevates smoothly on scroll, (6) smooth scroll progress bar at top, and (7) smooth modal/tab/filter transitions. Strictly compositor-only (transform, opacity) and respect prefers-reduced-motion.",
  cinematic: "Motion Level: CINEMATIC — award-winning interactive motion studio feel! Include EVERYTHING in Kinetic PLUS: (1) subtle scroll-linked parallax hero media using requestAnimationFrame + translate3d, (2) interactive mouse-tracking spotlight glow on featured cards (CSS custom properties --mx/--my), (3) gentle 3D perspective tilt on hover for showcase cards, (4) magnetic primary CTA micro-movement, (5) smooth animated gradient aurora/mesh ambient backdrop (GPU-only transform), (6) seamless accordion/drawer/tab transitions, and (7) polished loading skeleton-to-reveal choreography. Strictly compositor-only (transform, opacity) and always include `@media (prefers-reduced-motion: reduce)` fallback so content is always readable.",
};

const ACCENT_DIRECTIVES: Record<OtexAccentPreset, string> = {
  auto: "Accent Palette: Select one refined, domain-appropriate high-contrast accent color (10% budget) paired with sophisticated <5% saturated neutrals.",
  emerald: "Accent Palette: Emerald (#059669 / #10B981) with crisp neutral surfaces.",
  sapphire: "Accent Palette: Sapphire Blue (#2563EB / #3B82F6) with cool architectural neutrals.",
  teal: "Accent Palette: Deep Teal (#0D9488 / #14B8A6) with clean crisp clinical/modern neutrals.",
  amber: "Accent Palette: Warm Amber Gold (#D97706 / #F59E0B) with deep charcoal or warm stone neutrals.",
  crimson: "Accent Palette: Editorial Crimson (#DC2626 / #E11D48) with stark monochrome neutrals.",
  monochrome: "Accent Palette: Pure Monochrome — high-contrast ink black & gallery white with hairline gray borders.",
};

const FONT_DIRECTIVES: Record<OtexFontPreset, string> = {
  auto: "Typography: Load 2 distinctive Google Fonts via `<link>` (1 expressive display font like Plus Jakarta Sans, Outfit, Fraunces, Playfair Display, Cormorant Garamond, or Bricolage Grotesque + 1 clean readable body font like DM Sans or Manrope). Avoid Inter/Roboto as lazy defaults.",
  "editorial-serif": "Typography: Load `Playfair Display` (display/headings) + `Plus Jakarta Sans` (body/UI) from Google Fonts.",
  "modern-geometric": "Typography: Load `Outfit` (display/headings) + `DM Sans` (body/UI) from Google Fonts.",
  "luxury-classic": "Typography: Load `Cormorant Garamond` (display/headings) + `Manrope` (body/UI) from Google Fonts.",
  "bold-display": "Typography: Load `Bricolage Grotesque` (display/headings) + `Plus Jakarta Sans` (body/UI) from Google Fonts.",
};

export function buildDesignMotionBlueprint(
  options: Required<OtexDesignOptions>,
  mediaImages: OtexMediaImage[] = []
): string {
  const features: string[] = [];
  if (options.interactive_forms) {
    features.push(
      "Interactive Forms & Booking: include a polished working modal/drawer/section form with real client-side validation, error states, toast notifications, and localStorage submission history."
    );
  }
  if (options.dark_mode_toggle) {
    features.push(
      "Dark / Light Theme Toggle: include a working theme toggle persisted in localStorage using CSS variables (`:root` and `[data-theme=\"dark\"]`) with crisp WCAG AA contrast in both themes."
    );
  }
  if (options.multilingual) {
    features.push(
      "Multilingual Switcher (EN / FR / AR with RTL): include a clean language switcher that translates key UI headings, navigation, CTAs, and toggles `dir=\"rtl\"` seamlessly for Arabic."
    );
  }
  if (options.filters_search) {
    features.push(
      "Live Filters & Search: include real client-side category filter buttons, instant search input, and animated filtering transitions with empty-state handling."
    );
  }
  if (options.charts_metrics) {
    features.push(
      "Animated Data Visuals & Metrics: include crisp inline SVG or Canvas charts (with hover tooltips or dynamic tab switching) plus animated tabular-num counters."
    );
  }

  const lines: string[] = [
    OTEX_PRO_WEB_CRAFT_CORE,
    "",
    "=== ACTIVE DESIGN & MOTION CONFIGURATION ===",
    STYLE_DIRECTIVES[options.style],
    MOTION_DIRECTIVES[options.motion],
    ACCENT_DIRECTIVES[options.accent],
    FONT_DIRECTIVES[options.fonts],
    "Layout & Craft Standards:",
    "- Clean 3-zone top navbar (1-line brand wordmark · 4-5 single-line nav links · 1 primary CTA) with working responsive mobile menu drawer.",
    "- Zero-pill clutter: render static metadata (dates, tags, read times) as quiet unboxed text with `·` separators.",
    "- Rich, complete sections (Hero with focal visual, Key metrics/trust strip, Interactive Services/Showcase Bento grid, Process/About editorial split, Testimonials with realistic names/roles, FAQ accordion, Strong CTA, Clean Footer).",
    "- Zero dead buttons: every button, link, modal trigger, carousel/tab, accordion, and form must actually work in JS.",
    "- Ensure `text-wrap: balance` on display headings, `tabular-nums` on numbers, WCAG AA contrast, visible focus rings, and zero horizontal overflow on mobile (390px) & desktop (1440px).",
    "- Include a clean CSS scroll-reveal safety fallback so even if JS is slow, content becomes visible cleanly.",
  ];

  if (features.length > 0) {
    lines.push("Required Interactive Features:");
    for (const f of features) lines.push(`- ${f}`);
  }

  if (mediaImages.length > 0) {
    lines.push("VERIFIED HIGH-RESOLUTION REAL IMAGES (use these exact HTTPS URLs inside `<img>` tags, do NOT invent fake URLs):");
    mediaImages.forEach((img, idx) => {
      lines.push(
        `${idx + 1}. ${img.url} (${img.width}x${img.height}, ${img.orientation}, alt="${img.alt.replace(/"/g, "'")}")`
      );
    });
    lines.push(
      "Image Rules: Always set `referrerpolicy=\"no-referrer\"`, `alt`, `object-fit: cover`, and an `onerror` graceful CSS gradient fallback so zero broken image frames can ever appear. Apply a contrast gradient scrim whenever placing text over a photo. Combine these real photos with bespoke multi-layer `assets/*.svg` art visuals (hero mockups, editorial overlays, architectural accents) for a genuinely high-craft look."
    );
  } else if (options.include_images) {
    lines.push(
      "Image Rules: No external stock URLs were retrieved for this prompt. Do NOT invent broken `unsplash.com` / `picsum.photos` / `placeholder.com` URLs. Instead, generate rich, multi-layered bespoke `assets/*.svg` artworks (with atmospheric gradients, blurred lighting orbs, glass UI cards, crisp geometric architecture, and fine dot/grid textures) and mount them via `<img src=\"assets/...\" alt=\"...\" />` or inline crisp vectors plus animated mesh lighting backdrops."
    );
  }

  return lines.join("\n");
}
