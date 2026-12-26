export type SlashShortcutGroup = "osint" | "prompt";

export type SlashShortcutId =
  | "deep"
  | "whois"
  | "dns"
  | "ip"
  | "fetch"
  | "search"
  | "recon"
  | "analyze"
  | "summary"
  | "code"
  | "explain"
  | "translate"
  | "plan"
  | "compare"
  | "clear"
  | "help";

export interface SlashShortcutDef {
  id: SlashShortcutId;
  command: string;
  aliases: string[];
  group: SlashShortcutGroup;
  title: string;
  description: string;
  argHint: string;
  example: string;
  requiresArg: boolean;
  allowEmptyWithDocs?: boolean;
  allowEmptyWithHistory?: boolean;
  targetKind?: "domain" | "ip" | "url" | "target" | "text";
  proOnly?: boolean;
  clientAction?: "analyze_image" | "clear_chat";
  minOutputTokens?: number;
  serverDirective: string;
}

export const SLASH_SHORTCUTS: SlashShortcutDef[] = [
  // OSINT & Research Shortcuts
  {
    id: "deep",
    command: "/deep",
    aliases: ["depp", "research", "deepresearch", "ba7t", "report"],
    group: "osint",
    title: "Deep Research",
    description: "Multi-source web research, reads top pages & writes a cited report",
    argHint: "topic or question",
    example: "/deep WebAuthn passkeys security",
    requiresArg: true,
    targetKind: "text",
    proOnly: true,
    minOutputTokens: 4096,
    serverDirective:
      "SHORTCUT MODE (/deep — DEEP MULTI-SOURCE RESEARCH): Synthesize the verified multi-source search results and fetched webpage contents into a comprehensive, Perplexity-grade research report strictly grounded in the retrieved facts. Do NOT invent URLs or unsupported claims. Structure clearly with:\n1. **Executive Summary** (crisp high-signal synthesis)\n2. **Key Findings & Verified Facts** (with inline clickable `[Source Title](https://...)` citations)\n3. **Deep Analysis & Technical / Context Breakdown** (organized subsections or comparison table)\n4. **Cross-Source Check & Limitations** (note where sources agree, differ, or leave gaps)\n5. **Key Takeaways / Next Steps**\n6. **Verified Sources** (bulleted list of exact clickable blue links copied verbatim from tool outputs).",
  },
  {
    id: "whois",
    command: "/whois",
    aliases: ["rdap", "domain", "who"],
    group: "osint",
    title: "Domain Intel",
    description: "RDAP/WHOIS registration info, registrar, dates & security headers",
    argHint: "example.com",
    example: "/whois cloudflare.com",
    requiresArg: true,
    targetKind: "domain",
    proOnly: true,
    serverDirective:
      "SHORTCUT MODE (/whois): Present a crisp, structured Domain Intelligence report covering Registrar, Status, Registration/Expiration dates, Nameservers, HTTPS & Security Headers (missing vs present), and clickable source links.",
  },
  {
    id: "dns",
    command: "/dns",
    aliases: ["records", "mx", "ns", "txt", "spf", "dmarc"],
    group: "osint",
    title: "DNS Lookup",
    description: "Check A, AAAA, MX, NS, TXT, SPF & DMARC records",
    argHint: "example.com",
    example: "/dns github.com",
    requiresArg: true,
    targetKind: "domain",
    proOnly: true,
    serverDirective:
      "SHORTCUT MODE (/dns): Present a clean, well-grouped DNS report with tables or bullet lists for A, AAAA, MX, NS, TXT, SPF, and DMARC records, plus a brief mail/security posture note and clickable links.",
  },
  {
    id: "ip",
    command: "/ip",
    aliases: ["geo", "asn", "ipinfo", "ipintel"],
    group: "osint",
    title: "IP Intelligence",
    description: "Public IP geolocation, ASN, ISP, hosting org & reverse DNS",
    argHint: "1.1.1.1",
    example: "/ip 1.1.1.1",
    requiresArg: true,
    targetKind: "ip",
    proOnly: true,
    serverDirective:
      "SHORTCUT MODE (/ip): Present a structured public IP intelligence summary covering IP, Reverse DNS (PTR), Country/Region/City, ASN, ISP/Organization, Connection Type/Flags, and clickable verification links.",
  },
  {
    id: "fetch",
    command: "/fetch",
    aliases: ["page", "readurl", "scrape", "inspect"],
    group: "osint",
    title: "Inspect Page",
    description: "Safely fetch and summarize a public webpage & its links",
    argHint: "https://example.com",
    example: "/fetch https://example.com",
    requiresArg: true,
    targetKind: "url",
    proOnly: true,
    serverDirective:
      "SHORTCUT MODE (/fetch): Summarize the fetched public webpage clearly with Page Title, Key Facts/Content, Security/Status details, and a clickable blue link to the final URL.",
  },
  {
    id: "search",
    command: "/search",
    aliases: ["web", "find", "links", "leins", "google", "lookup"],
    group: "osint",
    title: "Web Search",
    description: "Search public sources and return verified clickable links",
    argHint: "topic or query",
    example: "/search OWASP Top 10",
    requiresArg: true,
    targetKind: "text",
    proOnly: true,
    serverDirective:
      "SHORTCUT MODE (/search): Synthesize the live public search results clearly and include real clickable Markdown links `[Title](https://...)` for every key source found.",
  },
  {
    id: "recon",
    command: "/recon",
    aliases: ["osint", "audit", "dossier", "investigate"],
    group: "osint",
    title: "Full Recon",
    description: "Combined DNS + WHOIS/RDAP + HTTP headers + web intel dossier",
    argHint: "example.com",
    example: "/recon cloudflare.com",
    requiresArg: true,
    targetKind: "target",
    proOnly: true,
    serverDirective:
      "SHORTCUT MODE (/recon): Deliver a complete, organized public OSINT dossier combining Infrastructure & DNS, Domain Registration/RDAP, Security Headers, Public Web Context, Key Risks/Observations, and clickable source links.",
  },
  {
    id: "analyze",
    command: "/analyze",
    aliases: ["img", "image", "exif", "photo", "scan"],
    group: "osint",
    title: "Image Analysis",
    description: "Analyze an image for location clues, items, text, people & metadata",
    argHint: "attach or pick image",
    example: "/analyze",
    requiresArg: false,
    allowEmptyWithDocs: true,
    proOnly: true,
    clientAction: "analyze_image",
    serverDirective:
      "SHORTCUT MODE (/analyze): Perform a thorough visual and metadata analysis covering Scene Overview, Location Clues, Objects/Items/Brands, Visible Text (OCR), People (privacy-safe — no private identification/doxxing), Technical/EXIF Metadata, and Verification Tips.",
  },

  // Prompt Shortcuts
  {
    id: "summary",
    command: "/summary",
    aliases: ["summry", "summery", "sum", "tldr", "summarize", "resume", "resumer"],
    group: "prompt",
    title: "Summary",
    description: "Structured TL;DR, key takeaways & action items from text, file or chat",
    argHint: "paste text (or leave empty for file/chat)",
    example: "/summary paste notes here",
    requiresArg: true,
    allowEmptyWithDocs: true,
    allowEmptyWithHistory: true,
    targetKind: "text",
    serverDirective:
      "SHORTCUT MODE (/summary): Produce a sharp, scannable summary formatted strictly with:\n1. **TL;DR** (1–2 crisp sentences)\n2. **Key Takeaways** (bullet points, no fluff)\n3. **Action Items / Next Steps** (if applicable). Match the user's language.",
  },
  {
    id: "code",
    command: "/code",
    aliases: ["dev", "script", "fix", "debug", "build", "program"],
    group: "prompt",
    title: "Code",
    description: "Clean, complete, copy-ready code with explanation & edge cases",
    argHint: "what to build or fix",
    example: "/code Python script to check SSL expiry",
    requiresArg: true,
    allowEmptyWithDocs: true,
    targetKind: "text",
    minOutputTokens: 2048,
    serverDirective:
      "SHORTCUT MODE (/code): Act as a senior software engineer. Output:\n1. Complete, clean, ready-to-run code inside properly labeled fenced code blocks (no placeholders or truncated TODOs).\n2. Brief **How it works** explanation.\n3. Important **Edge cases / Usage** notes.",
  },
  {
    id: "explain",
    command: "/explain",
    aliases: ["eli5", "charh", "why", "learn", "understand"],
    group: "prompt",
    title: "Explain",
    description: "Clear step-by-step explanation from core concept to real example",
    argHint: "topic, concept or code",
    example: "/explain how DNSSEC works",
    requiresArg: true,
    allowEmptyWithDocs: true,
    targetKind: "text",
    serverDirective:
      "SHORTCUT MODE (/explain): Explain clearly in layers: (1) Simple core idea in plain language, (2) Step-by-step breakdown, (3) Concrete real-world example, and (4) Common misconception or quick tip.",
  },
  {
    id: "translate",
    command: "/translate",
    aliases: ["tr", "trad", "tarjem", "trans"],
    group: "prompt",
    title: "Translate",
    description: "Natural, accurate translation preserving meaning and tone",
    argHint: "to French: your text",
    example: "/translate to English: كيفاش نخدم هادي",
    requiresArg: true,
    allowEmptyWithDocs: true,
    targetKind: "text",
    serverDirective:
      "SHORTCUT MODE (/translate): Deliver the most natural, accurate translation first (preserving tone and intent). Add brief nuance notes only if helpful.",
  },
  {
    id: "plan",
    command: "/plan",
    aliases: ["steps", "roadmap", "khota", "checklist", "todo"],
    group: "prompt",
    title: "Action Plan",
    description: "Phased roadmap with concrete tasks, checklist & quick wins",
    argHint: "goal or project",
    example: "/plan launch a cybersecurity portfolio",
    requiresArg: true,
    allowEmptyWithDocs: true,
    targetKind: "text",
    serverDirective:
      "SHORTCUT MODE (/plan): Produce a practical, phased action plan with clear Milestones/Phases, concrete checklist steps, a **Quick Win (First 30 min)**, and potential risks to watch.",
  },
  {
    id: "compare",
    command: "/compare",
    aliases: ["vs", "diff", "versus", "choice"],
    group: "prompt",
    title: "Compare",
    description: "Side-by-side table, pros/cons & clear recommendation",
    argHint: "Option A vs Option B",
    example: "/compare Cloudflare vs AWS Route 53",
    requiresArg: true,
    allowEmptyWithDocs: true,
    targetKind: "text",
    serverDirective:
      "SHORTCUT MODE (/compare): Present a clean Markdown comparison table covering key criteria, followed by **When to pick each** bullets and a concise **Recommendation**.",
  },
  {
    id: "clear",
    command: "/clear",
    aliases: ["cls", "reset", "clearhistory"],
    group: "prompt",
    title: "Clear Chat",
    description: "Clear all messages in the current conversation",
    argHint: "",
    example: "/clear",
    requiresArg: false,
    proOnly: false,
    clientAction: "clear_chat",
    serverDirective: "",
  },
  {
    id: "help",
    command: "/help",
    aliases: ["shortcuts", "cmds", "commands", "menu"],
    group: "prompt",
    title: "Shortcuts Help",
    description: "Show all available Prompt & OSINT slash shortcuts",
    argHint: "",
    example: "/help",
    requiresArg: false,
    serverDirective: "",
  },
];

const SHORTCUT_LOOKUP = new Map<string, SlashShortcutDef>();
for (const def of SLASH_SHORTCUTS) {
  const base = def.command.slice(1).toLowerCase();
  SHORTCUT_LOOKUP.set(base, def);
  for (const alias of def.aliases) {
    SHORTCUT_LOOKUP.set(alias.toLowerCase(), def);
  }
}

export interface ParsedSlashCommand {
  isSlash: boolean;
  rawCommand: string;
  normalizedCommand: string;
  arg: string;
  shortcut: SlashShortcutDef | null;
  matchedAlias: boolean;
  suggestion: SlashShortcutDef | null;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function suggestSlashShortcut(token: string): SlashShortcutDef | null {
  const clean = token.replace(/^\/+/, "").toLowerCase();
  if (!clean) return null;

  let bestDef: SlashShortcutDef | null = null;
  let bestScore = Infinity;

  for (const def of SLASH_SHORTCUTS) {
    const candidates = [def.command.slice(1), ...def.aliases];
    for (const c of candidates) {
      const lower = c.toLowerCase();
      if (lower.startsWith(clean) && clean.length >= 2) {
        const score = 0.5 + (lower.length - clean.length) * 0.05;
        if (score < bestScore) {
          bestScore = score;
          bestDef = def;
        }
        continue;
      }
      const dist = levenshtein(clean, lower);
      const maxAllowed = clean.length <= 4 ? 2 : 3;
      if (dist <= maxAllowed && dist < bestScore) {
        bestScore = dist;
        bestDef = def;
      }
    }
  }
  return bestDef;
}

export function parseSlashCommand(rawInput: string): ParsedSlashCommand {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed.startsWith("/")) {
    return {
      isSlash: false,
      rawCommand: "",
      normalizedCommand: "",
      arg: trimmed,
      shortcut: null,
      matchedAlias: false,
      suggestion: null,
    };
  }

  // Match leading `/token` followed by optional whitespace + remainder.
  // Reject multi-slash paths like `/etc/passwd` or `//comment` so normal text isn't hijacked.
  const match = trimmed.match(/^\/([a-zA-Z][a-zA-Z0-9_-]{0,24})(?:\s+([\s\S]*))?$/);
  if (!match) {
    return {
      isSlash: false,
      rawCommand: "",
      normalizedCommand: "",
      arg: trimmed,
      shortcut: null,
      matchedAlias: false,
      suggestion: null,
    };
  }

  const rawToken = match[1].toLowerCase();
  const arg = (match[2] || "").trim();
  const found = SHORTCUT_LOOKUP.get(rawToken) || null;
  const matchedAlias = Boolean(found && found.command.slice(1).toLowerCase() !== rawToken);

  return {
    isSlash: true,
    rawCommand: `/${rawToken}`,
    normalizedCommand: found ? found.command : `/${rawToken}`,
    arg,
    shortcut: found,
    matchedAlias,
    suggestion: found ? null : suggestSlashShortcut(rawToken),
  };
}

export function filterSlashShortcuts(query: string): SlashShortcutDef[] {
  const clean = query.replace(/^\/+/, "").trim().toLowerCase();
  if (!clean) return SLASH_SHORTCUTS;
  return SLASH_SHORTCUTS.filter((def) => {
    const cmd = def.command.slice(1).toLowerCase();
    return (
      cmd.startsWith(clean) ||
      cmd.includes(clean) ||
      def.aliases.some((a) => a.toLowerCase().startsWith(clean)) ||
      def.title.toLowerCase().includes(clean)
    );
  });
}

export function buildShortcutsHelpMarkdown(): string {
  const osint = SLASH_SHORTCUTS.filter((s) => s.group === "osint");
  const prompt = SLASH_SHORTCUTS.filter((s) => s.group === "prompt");
  const fmt = (def: SlashShortcutDef) => {
    const argLabel = def.argHint ? ` <${def.argHint}>` : "";
    const aliasText =
      def.aliases.length > 0 ? ` *(also: ${def.aliases.slice(0, 3).map((a) => `/${a}`).join(", ")})*` : "";
    return `- **\`${def.command}${argLabel}\`** — ${def.description}${aliasText}\n  - Example: \`${def.example}\``;
  };
  return [
    "### OTen Prompt & OSINT Shortcuts",
    "",
    "**OSINT Shortcuts**",
    ...osint.map(fmt),
    "",
    "**Prompt Shortcuts**",
    ...prompt.map(fmt),
    "",
    "Type `/` in the message box anytime to browse or autocomplete shortcuts. Typo aliases like `/summry` are recognized automatically.",
  ].join("\n");
}
