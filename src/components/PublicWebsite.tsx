import { FormEvent, useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  Bot,
  Check,
  ChevronDown,
  Code2,
  Crown,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  Menu,
  MessageSquare,
  Moon,
  Paperclip,
  Plus,
  Settings,
  Snowflake,
  Sun,
  Terminal,
  Volume2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { PricingConfig, PricingCurrency } from "../types";
import { LEGAL_PAGES, LegalModal, SUPPORT_EMAIL, type LegalPageId } from "./LegalModal";

interface PublicWebsiteProps {
  aiOnline: boolean;
  isAuthenticated?: boolean;
  theme: "charcoal" | "light";
  snowEnabled: boolean;
  onToggleTheme: () => void;
  onToggleSnow: () => void;
  onOpenAuth: (mode: "login" | "register") => void;
  onOpenWorkspace?: () => void;
}

type SiteLang = "en" | "ar" | "fr";
type WindowView = "chat" | "code" | "settings";

const DISCORD_URL = "https://discord.gg/GsEdXbnPG";

const FALLBACK_PRICING: PricingConfig = {
  currency: "USD",
  price_monthly: 0,
  price_yearly: 0,
  payment_link: "",
  game_studio_price_monthly: 0,
  game_studio_payment_link: "",
  billing_note: "",
  plans: {
    free: {
      label: "OTen Standard",
      messages: 999999,
      images: 999999,
      tokens: 9999999,
      maxPromptChars: 32000,
      maxDocChars: 200000,
      historyLimit: 100,
    },
    pro: {
      label: "OTen Pro",
      messages: 999999,
      images: 999999,
      tokens: 9999999,
      maxPromptChars: 64000,
      maxDocChars: 400000,
      historyLimit: 250,
    },
  },
};

function formatCurrency(amount: number, currency: PricingCurrency): string {
  const clean = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  if (currency === "USD") return `$${clean}`;
  if (currency === "EUR") return `€${clean}`;
  return `${clean} MAD`;
}

const SITE_COPY: Record<
  SiteLang,
  {
    dir: "ltr" | "rtl";
    nav: {
      capabilities: string;
      browser: string;
      plans: string;
      faq: string;
      signIn: string;
      createAccount: string;
    };
    hero: {
      kicker: string;
      headline: string;
      sideSummary: string;
      primaryCta: string;
      signInCta: string;
    };
    below: {
      statement: string;
      statementSub: string;
      capTitle: string;
      capSubtitle: string;
      platformTitle: string;
      platformSubtitle: string;
      plansTitle: string;
      plansSubtitle: string;
      faqTitle: string;
      faqSubtitle: string;
      supportTitle: string;
      supportSubtitle: string;
      contactBtn: string;
    };
    capabilities: Array<{ num: string; title: string; desc: string; detail: string }>;
    faq: Array<{ q: string; a: string }>;
    footerNote: string;
  }
> = {
  en: {
    dir: "ltr",
    nav: {
      capabilities: "Capabilities",
      browser: "Web Workspace",
      plans: "Pricing",
      faq: "FAQ",
      signIn: "Sign in",
      createAccount: "Create Account",
    },
    hero: {
      kicker: "OTen Platform · Browser AI Workspace",
      headline: "The New OTen: Multilingual AI Workspace for Everyone",
      sideSummary:
        "Chat in Arabic, French, or English, inspect code, and analyze documents—right in your browser.",
      primaryCta: "Start in Browser",
      signInCta: "Sign in",
    },
    below: {
      statement: "Build Your Way with OTen",
      statementSub: "Create a free account in seconds and start working directly from your web browser.",
      capTitle: "Everything inside one focused workspace",
      capSubtitle: "Designed for daily chatting, coding, and document inspection.",
      platformTitle: "Run directly in your browser",
      platformSubtitle: "Start right away on Chrome, Edge, Firefox, or Safari with instant account access.",
      plansTitle: "Simple plans with unlimited standard access",
      plansSubtitle: "OTen Standard is active and unlimited for everyone. OTen Pro is marked Is Coming until launch.",
      faqTitle: "Frequently asked questions",
      faqSubtitle: "Clear answers about accounts, browser usage, and your privacy.",
      supportTitle: "Need help or want to reach the developer?",
      supportSubtitle:
        "Send a message directly through our support form or email us anytime without creating an account.",
      contactBtn: "Open Support Form",
    },
    capabilities: [
      {
        num: "01",
        title: "Multilingual chat & voice",
        desc: "Switch naturally between Arabic (full RTL), English, French, Spanish, and Russian with voice dictation and spoken audio responses.",
        detail: "العربية · English · Français · Español · Русский",
      },
      {
        num: "02",
        title: "Code inspection & interactive Mermaid diagrams",
        desc: "Review code, catch security gaps, and convert architecture prompts into flowcharts, sequence diagrams, and schema graphs.",
        detail: "Live Diagrams · Code Analysis · Copy & Export",
      },
      {
        num: "03",
        title: "PDF, codebase & image understanding",
        desc: "Upload PDFs, source files, logs, or screenshots into isolated per-account storage to summarize, extract, and troubleshoot.",
        detail: "Account-Isolated Uploads · PDF & Code Parsing",
      },
    ],
    faq: [
      {
        q: "Can I create an account and use OTen directly from my browser?",
        a: "Yes. Click Start in Browser or Create Account using Google, GitHub, Discord, or email verification. Once signed in, the full workspace runs straight in your browser.",
      },
      {
        q: "Which languages does OTen support?",
        a: "OTen supports Arabic with full RTL alignment, French, English, Spanish, and Russian.",
      },
      {
        q: "How is my data kept private?",
        a: "Every user's conversations and uploaded files are isolated per account, server API secrets never reach the browser, and Settings gives you 24-hour temporary upload and instant deletion controls.",
      },
    ],
    footerNote: "Private AI workspace for your browser.",
  },
  ar: {
    dir: "rtl",
    nav: {
      capabilities: "المميزات",
      browser: "مساحة المتصفح",
      plans: "الخطط",
      faq: "الأسئلة",
      signIn: "تسجيل الدخول",
      createAccount: "إنشاء حساب",
    },
    hero: {
      kicker: "منصة OTen · مساحة عمل بالمتصفح",
      headline: "OTen الجديد: مساحة الذكاء الاصطناعي للجميع",
      sideSummary: "تحدث بالعربية، الفرنسية أو الإنجليزية، وراجع الكود والملفات مباشرة من المتصفح.",
      primaryCta: "ابدأ من المتصفح",
      signInCta: "تسجيل الدخول",
    },
    below: {
      statement: "صمّم وأنجز بطريقتك مع OTen",
      statementSub: "أنشئ حساباً مجانياً في ثوانٍ واشتغل مباشرة من متصفحك.",
      capTitle: "كل أدواتك في مساحة عمل واحدة واضحة",
      capSubtitle: "مصمم للدردشة اليومية، البرمجة، وقراءة الوثائق والملفات.",
      platformTitle: "اشتغل من المتصفح الآن",
      platformSubtitle: "ابدأ مباشرة من Chrome أو Edge أو Safari أو الهاتف بكل سهولة.",
      plansTitle: "خطط بسيطة مع وصول قياسي غير محدود",
      plansSubtitle: "باقة OTen Standard مجانية ومفتوحة للجميع حالياً، وباقة OTen Pro قيد التحضير.",
      faqTitle: "الأسئلة الشائعة",
      faqSubtitle: "أجوبة واضحة حول الحسابات، العمل على المتصفح، والخصوصية.",
      supportTitle: "عندك سؤال أو تحتاج مساعدة؟",
      supportSubtitle: "تواصل معنا عبر نموذج الدعم مباشرة أو عبر البريد الرسمي في أي وقت.",
      contactBtn: "فتح نموذج الدعم",
    },
    capabilities: [
      {
        num: "01",
        title: "دردشة متعددة اللغات مع الصوت",
        desc: "تواصل بالعربية الفصحى مع دعم RTL، الإنجليزية، الفرنسية، الإسبانية والروسية مع الميكروفون والقراءة الصوتية.",
        detail: "العربية · English · Français · Español · Русский",
      },
      {
        num: "02",
        title: "فحص الكود ومخططات Mermaid التفاعلية",
        desc: "افحص الشيفرة البرمجية، راجع الثغرات الأمنية، وحوّل الأفكار إلى مخططات تدفق وهندسة أنظمة واضحة.",
        detail: "مخططات حية · تحليل الكود · نسخ وتصدير",
      },
      {
        num: "03",
        title: "فهم ملفات PDF، مشاريع الكود والصور",
        desc: "ارفع ملفات PDF أو الكود أو لقطات الشاشة داخل مساحة معزولة لحسابك لاستخراج الملخصات والإجابات فوراً.",
        detail: "ملفات معزولة · قراءة PDF والكود",
      },
    ],
    faq: [
      {
        q: "هل يمكنني إنشاء حساب واستخدام OTen مباشرة من المتصفح؟",
        a: "نعم، اضغط على ابدأ من المتصفح أو إنشاء حساب باستخدام Google أو GitHub أو Discord أو البريد الإلكتروني، وستدخل مباشرة للعمل من المتصفح.",
      },
      {
        q: "ما هي اللغات التي يدعمها OTen؟",
        a: "يدعم OTen العربية الفصحى مع دعم RTL والفرنسية والإنجليزية والإسبانية والروسية.",
      },
      {
        q: "كيف تتم حماية خصوصية ملفاتي ومحادثاتي؟",
        a: "بيانات كل حساب معزولة تماماً، ولا يتم كشف أي مفاتيح خادم في المتصفح، مع خيارات حذف فوري في الإعدادات.",
      },
    ],
    footerNote: "مساحة ذكاء اصطناعي خاصة للمتصفح.",
  },
  fr: {
    dir: "ltr",
    nav: {
      capabilities: "Capacités",
      browser: "Espace Web",
      plans: "Tarifs",
      faq: "FAQ",
      signIn: "Connexion",
      createAccount: "Créer un compte",
    },
    hero: {
      kicker: "Plateforme OTen · Espace IA Web",
      headline: "Le Nouvel OTen : L'espace IA multilingue pour tous",
      sideSummary:
        "Échangez en arabe, français ou anglais, auditez du code et analysez vos documents directement depuis le navigateur.",
      primaryCta: "Ouvrir dans le navigateur",
      signInCta: "Connexion",
    },
    below: {
      statement: "Construisez à votre façon avec OTen",
      statementSub: "Créez un compte gratuit en quelques secondes et travaillez directement depuis votre navigateur.",
      capTitle: "Tous vos outils dans un espace clair",
      capSubtitle: "Conçu pour le chat quotidien, le développement et l'analyse de documents.",
      platformTitle: "Utilisez OTen directement dans le navigateur",
      platformSubtitle: "Démarrez immédiatement sur Chrome, Edge, Firefox ou Safari.",
      plansTitle: "Offre claire avec accès Standard illimité",
      plansSubtitle: "OTen Standard est actif gratuitement pour tous. OTen Pro arrive prochainement.",
      faqTitle: "Questions fréquentes",
      faqSubtitle: "Réponses sur les comptes, l'usage navigateur et la confidentialité.",
      supportTitle: "Besoin d'aide ou d'un retour ?",
      supportSubtitle: "Contactez notre équipe via le formulaire de support sans quitter la page.",
      contactBtn: "Ouvrir le support",
    },
    capabilities: [
      {
        num: "01",
        title: "Chat multilingue & voix",
        desc: "Passez naturellement de l'arabe (RTL) au français, anglais, espagnol et russe avec dictée vocale et synthèse audio.",
        detail: "Arabe · Français · English · Español · Русский",
      },
      {
        num: "02",
        title: "Inspection de code & diagrammes Mermaid",
        desc: "Analysez vos fichiers sources, vérifiez la sécurité et générez des diagrammes d'architecture et de séquence.",
        detail: "Diagrammes interactifs · Analyse · Export",
      },
      {
        num: "03",
        title: "Documents PDF, dépôts & vision",
        desc: "Importez des PDF, extraits de code ou captures d'écran dans un espace isolé pour extraire des synthèses fiables.",
        detail: "Stockage isolé · Lecture PDF & Code",
      },
    ],
    faq: [
      {
        q: "Puis-je créer un compte et travailler directement dans le navigateur ?",
        a: "Oui. Cliquez sur Ouvrir dans le navigateur ou Créer un compte avec Google, GitHub, Discord ou email pour accéder à tout l'espace OTen.",
      },
      {
        q: "Quelles langues sont prises en charge par OTen ?",
        a: "OTen prend en charge l'arabe (RTL), le français, l'anglais, l'espagnol et le russe.",
      },
      {
        q: "Comment mes données sont-elles protégées ?",
        a: "Chaque compte est isolé, aucune clé API serveur n'est exposée au navigateur et vous contrôlez la suppression totale.",
      },
    ],
    footerNote: "Espace IA privé pour votre navigateur.",
  },
};

const SAVED_WORKSPACE_DEMOS = [
  {
    id: "api-security",
    folder: "Cloud Workspaces",
    title: "API Security Audit",
    prompt: "Review this Express route and explain how to secure the OAuth callback.",
    reply: [
      "Three essentials to secure an Express OAuth callback:",
      "1. Generate a random state with a PKCE verifier tied to the session.",
      "2. Validate state with timingSafeEqual before exchanging the code.",
      "3. Store session tokens safely in HttpOnly cookies.",
    ],
  },
  {
    id: "web-portal",
    folder: "oten-web",
    title: "Browser Auth & Cloud Sync",
    prompt: "Verify Firebase ID token refresh and session cleanup on logout.",
    reply: [
      "Session cleanup & sync checklist verified:",
      "1. Refresh Firebase ID token on startup to keep your browser session active.",
      "2. Clear session tokens automatically on 401 or manual logout.",
      "3. Restore latest conversation snapshots cleanly in your browser.",
    ],
  },
  {
    id: "docs-summary",
    folder: "docs",
    title: "PDF & Code Summary",
    prompt: "Summarize this uploaded architecture PDF and list the key endpoints.",
    reply: [
      "Ready inside your workspace:",
      "• Extracts routes, auth requirements, and schema highlights.",
      "• Highlights potential edge cases and security improvements.",
      "• Click Start in Browser above to upload your own files.",
    ],
  },
];

export function PublicWebsite({
  aiOnline,
  isAuthenticated = false,
  snowEnabled,
  onToggleTheme,
  onToggleSnow,
  onOpenAuth,
  onOpenWorkspace,
}: PublicWebsiteProps) {
  const [siteLang, setSiteLang] = useState<SiteLang>("en");
  const [siteDark, setSiteDark] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [windowView, setWindowView] = useState<WindowView>("chat");
  const [selectedDemoIdx, setSelectedDemoIdx] = useState<number | null>(null);
  const [composerText, setComposerText] = useState("");
  const [composerSentPrompt, setComposerSentPrompt] = useState<string | null>(null);
  const [previewVoiceOn, setPreviewVoiceOn] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);
  const [pricing, setPricing] = useState<PricingConfig>(FALLBACK_PRICING);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalPageId>("contact");

  const copy = SITE_COPY[siteLang];

  // Scoped crisp light-first editorial palette matching the reference layout,
  // with working Settings/Footer Dark switch.
  const pageBg = siteDark ? "bg-[#090d0b] text-[#f3f5f4]" : "bg-[#ffffff] text-[#111827]";
  const surfaceBg = siteDark ? "bg-[#111714]" : "bg-[#f7f8f7]";
  const cardBg = siteDark ? "bg-[#141c18]" : "bg-[#ffffff]";
  const borderCol = siteDark ? "border-white/12" : "border-[#e5e7eb]";
  const borderStrong = siteDark ? "border-white/24" : "border-[#d1d5db]";
  const textMain = siteDark ? "text-[#f8fafc]" : "text-[#111827]";
  const textDim = siteDark ? "text-[#a1aba6]" : "text-[#4b5563]";
  const textFaint = siteDark ? "text-[#78857e]" : "text-[#6b7280]";
  const primaryBtn = siteDark
    ? "bg-[#22c55e] text-[#052e16] hover:bg-[#4ade80]"
    : "bg-[#144d36] text-[#ffffff] hover:bg-[#0f3d2b]";

  useEffect(() => {
    let active = true;
    void api
      .getPricing()
      .then((res) => {
        if (active && res.pricing) setPricing(res.pricing);
      })
      .catch(() => {
        // Keep fallback pricing
      });
    return () => {
      active = false;
    };
  }, []);

  const scrollToSection = (id: string) => {
    setMobileNavOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const openLegal = (page: LegalPageId) => {
    setLegalPage(page);
    setLegalOpen(true);
  };

  const handleToggleWebsiteTheme = () => {
    setSiteDark((prev) => !prev);
    onToggleTheme();
  };

  const handleComposerSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = composerText.trim();
    if (!cleaned) {
      setSelectedDemoIdx(0);
      setWindowView("chat");
      return;
    }
    setComposerSentPrompt(cleaned);
    setComposerText("");
    setSelectedDemoIdx(null);
    setWindowView("chat");
  };

  const activeDemo = selectedDemoIdx !== null ? SAVED_WORKSPACE_DEMOS[selectedDemoIdx] : null;

  return (
    <div dir={copy.dir} className={`min-h-screen flex flex-col transition-colors duration-200 ${pageBg}`}>
      {/* Strict 3-Zone Top Header */}
      <header
        className={`sticky top-0 z-40 h-16 shrink-0 border-b backdrop-blur-md ${borderCol} ${
          siteDark ? "bg-[#090d0b]/92" : "bg-white/92"
        }`}
      >
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Lockup */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none"
          >
            <img
              src="/assets/oten-logo-transparent.png"
              alt="OTen"
              className={`w-7 h-7 object-contain shrink-0 ${siteDark ? "" : "brightness-0"}`}
            />
            <span className={`font-display text-lg font-bold tracking-tight whitespace-nowrap ${textMain}`}>OTen</span>
          </a>

          {/* Zone 2: Single-line Navigation */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
            <button
              type="button"
              onClick={() => scrollToSection("capabilities")}
              className={`text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${textDim} hover:opacity-100`}
            >
              {copy.nav.capabilities}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("browser")}
              className={`text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${textDim} hover:opacity-100`}
            >
              {copy.nav.browser}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("plans")}
              className={`text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${textDim} hover:opacity-100`}
            >
              {copy.nav.plans}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("faq")}
              className={`text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${textDim} hover:opacity-100`}
            >
              {copy.nav.faq}
            </button>
            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className={`text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${textMain} hover:opacity-75`}
              >
                {copy.nav.signIn}
              </button>
            )}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => (isAuthenticated && onOpenWorkspace ? onOpenWorkspace() : onOpenAuth("register"))}
              className={`h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${primaryBtn}`}
            >
              <span>{isAuthenticated && onOpenWorkspace ? "Open Workspace" : copy.nav.createAccount}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle menu"
              className={`md:hidden w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${borderCol} ${surfaceBg} ${textMain}`}
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className={`md:hidden border-b px-4 py-3 space-y-1 ${borderCol} ${cardBg}`}>
            {[
              { label: copy.nav.capabilities, target: "capabilities" },
              { label: copy.nav.browser, target: "browser" },
              { label: copy.nav.plans, target: "plans" },
              { label: copy.nav.faq, target: "faq" },
            ].map((item) => (
              <button
                key={item.target}
                type="button"
                onClick={() => scrollToSection(item.target)}
                className={`w-full text-start px-3 py-2.5 rounded-lg text-xs font-medium ${textDim}`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                onOpenAuth("login");
              }}
              className={`w-full text-start px-3 py-2.5 rounded-lg text-xs font-semibold ${textMain}`}
            >
              {copy.nav.signIn}
            </button>
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* Hero Proposition + Centerpiece Botanical Stage */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16 sm:pb-20 space-y-8">
          {/* Editorial Top Row */}
          <div className="space-y-5">
            <div className={`flex flex-wrap items-center justify-between gap-3 text-xs font-mono ${textFaint}`}>
              <span>{copy.hero.kicker}</span>
              <div className="flex items-center gap-3">
                {(["en", "ar", "fr"] as const).map((langCode) => (
                  <button
                    key={langCode}
                    type="button"
                    onClick={() => setSiteLang(langCode)}
                    className={`cursor-pointer ${
                      siteLang === langCode ? `${textMain} font-semibold underline underline-offset-4` : "hover:opacity-80"
                    }`}
                  >
                    {langCode === "en" ? "EN" : langCode === "ar" ? "العربية" : "FR"}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid lg:grid-cols-12 gap-6 items-end">
              <div className="lg:col-span-7 space-y-5">
                <h1
                  className={`font-display font-bold tracking-tight leading-[1.08] [text-wrap:balance] ${textMain}`}
                  style={{ fontSize: "clamp(2.2rem, 4.1vw, 3.6rem)" }}
                >
                  {copy.hero.headline}
                </h1>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => (isAuthenticated && onOpenWorkspace ? onOpenWorkspace() : onOpenAuth("register"))}
                    className={`h-11 px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${primaryBtn}`}
                  >
                    <span>{isAuthenticated && onOpenWorkspace ? "Open Workspace" : copy.hero.primaryCta}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                  {!isAuthenticated && (
                    <button
                      type="button"
                      onClick={() => onOpenAuth("login")}
                      className={`h-11 px-3 rounded-xl text-sm font-medium whitespace-nowrap cursor-pointer ${textDim} hover:underline underline-offset-4`}
                    >
                      {copy.hero.signInCta}
                    </button>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 lg:text-end">
                <p className={`text-xs sm:text-sm leading-relaxed max-w-md lg:ms-auto ${textDim}`}>
                  {copy.hero.sideSummary}
                </p>
              </div>
            </div>
          </div>

          {/* Showcase Stage (Inspired by clean green architectural hero stage) */}
          <div className="relative rounded-2xl overflow-hidden bg-gradient-to-br from-[#5ac14b] via-[#45ab41] to-[#2e8b38] p-4 sm:p-8 lg:p-12 shadow-xl">
            {/* Subtle Botanical / Orbital Vector Ribbon */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none opacity-25"
              viewBox="0 0 1200 640"
              fill="none"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M-60 520 C 260 180, 620 620, 1260 140"
                stroke="#0a3b18"
                strokeWidth="22"
                strokeLinecap="round"
              />
              <path
                d="M120 -40 C 340 280, 740 160, 1180 560"
                stroke="#0a3b18"
                strokeWidth="16"
                strokeLinecap="round"
              />
              <circle cx="110" cy="340" r="24" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="1.5" />
              <circle cx="1090" cy="240" r="28" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="1.5" />
            </svg>

            {/* Floating Interactive OTen App Window */}
            <div
              className={`relative z-10 mx-auto max-w-5xl rounded-2xl border shadow-[0_28px_70px_-18px_rgba(0,0,0,0.45)] overflow-hidden ${
                siteDark ? "bg-[#0e1411] border-white/15 text-[#f3f5f4]" : "bg-white border-black/10 text-[#111827]"
              }`}
            >
              {/* App Window Chrome */}
              <div
                className={`h-11 px-4 border-b flex items-center justify-between gap-3 ${
                  siteDark ? "border-white/10 bg-[#121916]" : "border-[#e5e7eb] bg-[#f9fafb]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]/85" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]/85" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#22c55e]/85" />
                  </div>
                  <span className={`text-xs font-medium truncate ${textDim}`}>
                    OTen — {windowView === "settings" ? "Settings" : windowView === "code" ? "Code & Diagrams" : "Workspace"}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setWindowView((v) => (v === "settings" ? "chat" : "settings"))}
                    className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                      windowView === "settings"
                        ? primaryBtn + " border-transparent"
                        : `${borderCol} ${cardBg} ${textDim}`
                    }`}
                  >
                    <Settings className="w-3 h-3" />
                    <span>Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth("register")}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${primaryBtn}`}
                  >
                    <span className="hidden sm:inline">Open Full App</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Window Body: Sidebar + Main Canvas */}
              <div className="grid md:grid-cols-12 min-h-[430px]">
                {/* Left Sidebar inside App Window */}
                <aside
                  className={`md:col-span-4 border-b md:border-b-0 md:border-e p-3.5 flex flex-col justify-between gap-4 ${
                    siteDark ? "border-white/10 bg-[#121916]" : "border-[#e5e7eb] bg-[#f4f6f4]"
                  }`}
                >
                  <div className="space-y-3">
                    {/* Quick Action Buttons inside OTen Window */}
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setWindowView("chat");
                          setSelectedDemoIdx(null);
                          setComposerSentPrompt(null);
                        }}
                        className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                          windowView === "chat" && selectedDemoIdx === null && !composerSentPrompt
                            ? siteDark
                              ? "bg-white/10 text-white"
                              : "bg-white text-[#111827] shadow-xs"
                            : `${textDim} hover:opacity-100`
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>New Chat</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setWindowView("code")}
                        className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                          windowView === "code"
                            ? siteDark
                              ? "bg-white/10 text-white"
                              : "bg-white text-[#111827] shadow-xs"
                            : `${textDim} hover:opacity-100`
                        }`}
                      >
                        <Code2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Code &amp; Diagrams</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setWindowView("settings")}
                        className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                          windowView === "settings"
                            ? siteDark
                              ? "bg-white/10 text-white"
                              : "bg-white text-[#111827] shadow-xs"
                            : `${textDim} hover:opacity-100`
                        }`}
                      >
                        <Settings className="w-3.5 h-3.5 shrink-0" />
                        <span>OTen Settings</span>
                      </button>
                    </div>

                    {/* Saved Workspace Samples */}
                    <div className={`pt-3 border-t space-y-1.5 ${borderCol}`}>
                      <div className={`px-2.5 text-[11px] font-medium ${textFaint}`}>Workspaces</div>
                      {SAVED_WORKSPACE_DEMOS.map((demo, idx) => (
                        <button
                          key={demo.id}
                          type="button"
                          onClick={() => {
                            setWindowView("chat");
                            setComposerSentPrompt(null);
                            setSelectedDemoIdx(idx);
                          }}
                          className={`w-full text-start px-2.5 py-1.5 rounded-lg text-xs truncate cursor-pointer ${
                            windowView === "chat" && selectedDemoIdx === idx
                              ? siteDark
                                ? "bg-white/10 text-white font-semibold"
                                : "bg-white text-[#111827] font-semibold shadow-xs"
                              : `${textDim} hover:opacity-100`
                          }`}
                        >
                          {demo.title}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Working Auth Shortcut inside Sidebar Footer */}
                  <div className={`pt-3 border-t flex items-center justify-between gap-2 ${borderCol}`}>
                    <span className={`text-[11px] truncate ${textFaint}`}>
                      {aiOnline ? "OTen Cloud Ready" : "Browser Preview"}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenAuth("login")}
                      className={`text-[11px] font-semibold cursor-pointer ${textMain} hover:underline`}
                    >
                      Sign in
                    </button>
                  </div>
                </aside>

                {/* Main Center Pane inside App Window */}
                <div className="md:col-span-8 p-5 sm:p-6 flex flex-col justify-between gap-5">
                  {windowView === "chat" && (
                    <>
                      {!activeDemo && !composerSentPrompt ? (
                        <div className="flex-1 flex flex-col items-center justify-center text-center py-6 space-y-5">
                          <img
                            src="/assets/oten-logo-transparent.png"
                            alt="OTen"
                            className={`w-12 h-12 object-contain ${siteDark ? "" : "brightness-0"}`}
                          />
                          <div className="space-y-1.5 max-w-md">
                            <h2 className={`font-display text-xl font-bold ${textMain}`}>Beyond Chatting</h2>
                            <p className={`text-xs sm:text-sm ${textDim}`}>
                              What can <strong className={textMain}>OTen</strong> help you build today?
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-2 max-w-lg">
                            {SAVED_WORKSPACE_DEMOS.map((demo, idx) => (
                              <button
                                key={demo.id}
                                type="button"
                                onClick={() => setSelectedDemoIdx(idx)}
                                className={`h-8 px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${borderCol} ${surfaceBg} ${textMain} hover:border-[#144d36]`}
                              >
                                {demo.title}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="flex-1 space-y-3 overflow-y-auto">
                          <div className={`rounded-xl border p-3.5 text-xs sm:text-sm ${borderCol} ${surfaceBg}`}>
                            <div className={`text-[11px] font-mono mb-1 ${textFaint}`}>You</div>
                            <div dir="auto" className={textMain}>
                              {composerSentPrompt ?? activeDemo?.prompt}
                            </div>
                          </div>

                          <div className={`rounded-xl border p-4 space-y-2 text-xs sm:text-sm ${borderStrong} ${cardBg}`}>
                            <div className={`flex items-center justify-between text-[11px] font-mono ${textMain}`}>
                              <span className="inline-flex items-center gap-1.5 font-semibold">
                                <Bot className="w-3.5 h-3.5" />
                                <span>OTen AI</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => onOpenAuth("register")}
                                className="text-[11px] font-semibold underline underline-offset-4 cursor-pointer"
                              >
                                Continue in Live Chat →
                              </button>
                            </div>
                            <div dir="auto" className={`space-y-1.5 leading-relaxed ${textMain}`}>
                              {composerSentPrompt ? (
                                <>
                                  <p>
                                    Your prompt is ready! Create a free OTen account or sign in to stream live responses
                                    with file inspection, voice, and cloud sync directly in your browser.
                                  </p>
                                </>
                              ) : (
                                activeDemo?.reply.map((line) => <p key={line}>{line}</p>)
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Working Composer Bar */}
                      <form
                        onSubmit={handleComposerSubmit}
                        className={`rounded-xl border p-3 space-y-2.5 ${borderStrong} ${cardBg}`}
                      >
                        <input
                          type="text"
                          value={composerText}
                          onChange={(e) => setComposerText(e.target.value)}
                          placeholder="Try asking OTen anything in Arabic, French, or English..."
                          className={`w-full text-xs sm:text-sm bg-transparent focus:outline-none ${textMain}`}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenAuth("register")}
                              title="Sign in to upload files"
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer ${borderCol} ${surfaceBg} ${textDim}`}
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setWindowView("settings")}
                              className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${borderCol} ${surfaceBg} ${textDim}`}
                            >
                              <span>OTen Standard · Auto</span>
                            </button>
                          </div>

                          <button
                            type="submit"
                            aria-label="Preview prompt"
                            className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${primaryBtn}`}
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                        </div>
                      </form>
                    </>
                  )}

                  {windowView === "code" && (
                    <div className="flex-1 flex flex-col justify-between gap-4">
                      <div className="grid sm:grid-cols-2 gap-3.5">
                        <div className={`rounded-xl border p-4 space-y-2 ${borderCol} ${surfaceBg}`}>
                          <div className={`flex items-center justify-between text-[11px] font-mono ${textDim}`}>
                            <span>oauth-pkce.ts</span>
                            <span>TypeScript</span>
                          </div>
                          <pre className={`text-[11px] font-mono leading-relaxed overflow-x-auto ${textMain}`}>
{`const verifier = generatePkce();
const url = buildOAuthUrl(provider, {
  redirectUri: "oten://auth/callback",
  codeChallenge: sha256(verifier),
});`}
                          </pre>
                        </div>

                        <div className={`rounded-xl border p-4 space-y-2.5 ${borderCol} ${surfaceBg}`}>
                          <div className={`flex items-center justify-between text-[11px] font-mono ${textDim}`}>
                            <span>architecture.mmd</span>
                            <span>Mermaid Flow</span>
                          </div>
                          <div className="space-y-2 text-[11px] font-mono">
                            <div className={`rounded-lg border px-3 py-1.5 ${borderCol} ${cardBg} ${textMain}`}>
                              Web Browser Client
                            </div>
                            <div className={`text-center ${textFaint}`}>↓ Verified OAuth / Email</div>
                            <div className={`rounded-lg border px-3 py-1.5 ${borderStrong} ${cardBg} ${textMain}`}>
                              OTen API + Streaming AI
                            </div>
                            <div className={`text-center ${textFaint}`}>↓ Encrypted Snapshot</div>
                            <div className={`rounded-lg border px-3 py-1.5 ${borderCol} ${cardBg} ${textDim}`}>
                              Cloud Workspace Sync
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className={`pt-3 border-t flex items-center justify-between gap-2 ${borderCol}`}>
                        <span className={`text-xs ${textFaint}`}>Inspect repositories and render diagrams live.</span>
                        <button
                          type="button"
                          onClick={() => onOpenAuth("register")}
                          className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${primaryBtn}`}
                        >
                          <span>Try in Workspace</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {windowView === "settings" && (
                    <div className="flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-4">
                        <div>
                          <h3 className={`font-display text-sm font-bold ${textMain}`}>OTen Quick Settings</h3>
                          <p className={`text-xs ${textFaint}`}>
                            Adjust display language, appearance, snow effect, or jump to your account preferences.
                          </p>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-3">
                          {/* Language Switch */}
                          <div className={`rounded-xl border p-3.5 space-y-2 ${borderCol} ${surfaceBg}`}>
                            <div className={`text-xs font-semibold flex items-center gap-1.5 ${textMain}`}>
                              <Globe className="w-3.5 h-3.5" />
                              <span>Interface Language</span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(["en", "ar", "fr"] as const).map((code) => (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() => setSiteLang(code)}
                                  className={`h-8 rounded-lg border text-xs font-medium cursor-pointer ${
                                    siteLang === code
                                      ? `${primaryBtn} border-transparent`
                                      : `${borderCol} ${cardBg} ${textDim}`
                                  }`}
                                >
                                  {code === "en" ? "EN" : code === "ar" ? "العربية" : "FR"}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Appearance Switch */}
                          <div className={`rounded-xl border p-3.5 space-y-2 ${borderCol} ${surfaceBg}`}>
                            <div className={`text-xs font-semibold flex items-center gap-1.5 ${textMain}`}>
                              {siteDark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                              <span>Appearance</span>
                            </div>
                            <button
                              type="button"
                              onClick={handleToggleWebsiteTheme}
                              className={`w-full h-8 px-3 rounded-lg border text-xs font-medium flex items-center justify-between cursor-pointer ${borderCol} ${cardBg} ${textMain}`}
                            >
                              <span>{siteDark ? "Dark Studio" : "Crisp Light"}</span>
                              <span className="font-mono text-[11px]">Switch</span>
                            </button>
                          </div>

                          {/* Active Snow Switch */}
                          <div className={`rounded-xl border p-3.5 space-y-2 ${borderCol} ${surfaceBg}`}>
                            <div className={`text-xs font-semibold flex items-center gap-1.5 ${textMain}`}>
                              <Snowflake className="w-3.5 h-3.5" />
                              <span>Ambient Snow</span>
                            </div>
                            <button
                              type="button"
                              onClick={onToggleSnow}
                              aria-pressed={snowEnabled}
                              className={`w-full h-8 px-3 rounded-lg border text-xs font-medium flex items-center justify-between cursor-pointer ${
                                snowEnabled ? `${primaryBtn} border-transparent` : `${borderCol} ${cardBg} ${textDim}`
                              }`}
                            >
                              <span>{snowEnabled ? "Enabled" : "Off"}</span>
                              <span className="font-mono text-[11px]">Toggle</span>
                            </button>
                          </div>

                          {/* Voice Preview Switch */}
                          <div className={`rounded-xl border p-3.5 space-y-2 ${borderCol} ${surfaceBg}`}>
                            <div className={`text-xs font-semibold flex items-center gap-1.5 ${textMain}`}>
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>Voice &amp; Privacy</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setPreviewVoiceOn((v) => !v)}
                              aria-pressed={previewVoiceOn}
                              className={`w-full h-8 px-3 rounded-lg border text-xs font-medium flex items-center justify-between cursor-pointer ${
                                previewVoiceOn ? `${primaryBtn} border-transparent` : `${borderCol} ${cardBg} ${textDim}`
                              }`}
                            >
                              <span>{previewVoiceOn ? "Voice Readout On" : "Voice Readout Off"}</span>
                              <span className="font-mono text-[11px]">Toggle</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2 ${borderCol}`}>
                        <button
                          type="button"
                          onClick={() => openLegal("privacy")}
                          className={`text-xs underline underline-offset-4 cursor-pointer ${textDim}`}
                        >
                          Privacy &amp; Data Controls
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAuth("register")}
                          className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${primaryBtn}`}
                        >
                          <span>Create Account for Full Settings</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Centered Editorial Transition ("Build Your Way with OTen") */}
        <section className={`border-y ${borderCol} ${surfaceBg}`}>
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 text-center space-y-3">
            <h2 className={`font-display text-2xl sm:text-4xl font-bold tracking-tight ${textMain}`}>
              {copy.below.statement}
            </h2>
            <p className={`text-sm sm:text-base max-w-2xl mx-auto ${textDim}`}>{copy.below.statementSub}</p>
          </div>
        </section>

        {/* Asymmetric Capabilities Bento */}
        <section id="capabilities" className={`border-b ${borderCol}`}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
            <div className="max-w-2xl space-y-2.5">
              <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                {copy.below.capTitle}
              </h2>
              <p className={`text-sm leading-relaxed ${textDim}`}>{copy.below.capSubtitle}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {copy.capabilities.map((cap, idx) => {
                const icons = [Globe, Code2, FileText];
                const Icon = icons[idx] ?? Terminal;
                return (
                  <article
                    key={cap.num}
                    className={`rounded-2xl border p-6 flex flex-col justify-between gap-5 ${borderCol} ${cardBg}`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className={`font-mono text-xs ${textFaint}`}>{cap.num}</span>
                        <Icon className={`w-4 h-4 shrink-0 ${textDim}`} />
                      </div>
                      <h3 className={`font-display text-lg font-semibold tracking-tight ${textMain}`}>{cap.title}</h3>
                      <p className={`text-xs sm:text-sm leading-relaxed ${textDim}`}>{cap.desc}</p>
                    </div>
                    <div className={`pt-3 border-t text-[11px] font-mono ${borderCol} ${textFaint}`}>{cap.detail}</div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Web Browser Access */}
        <section id="browser" className={`border-b ${borderCol} ${surfaceBg}`}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
            <div className="max-w-2xl space-y-2.5">
              <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                {copy.below.platformTitle}
              </h2>
              <p className={`text-sm leading-relaxed ${textDim}`}>{copy.below.platformSubtitle}</p>
            </div>

            <div className="max-w-3xl">
              <div className={`rounded-2xl border p-6 sm:p-7 flex flex-col justify-between gap-6 ${borderStrong} ${cardBg}`}>
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className={`inline-flex items-center gap-2 font-display text-lg font-bold ${textMain}`}>
                      <Globe className="w-5 h-5" />
                      <span>Web Browser</span>
                    </div>
                    <span className={`text-[11px] font-mono ${textFaint}`}>Instant Access</span>
                  </div>

                  <p className={`text-xs sm:text-sm leading-relaxed ${textDim}`}>
                    Create an account and work straight from Chrome, Edge, Firefox, or mobile Safari with zero setup.
                  </p>

                  <ul className={`space-y-2.5 text-xs ${textDim}`}>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${textMain}`} />
                      <span>Google, GitHub, Discord &amp; 6-digit verified email sign-up</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${textMain}`} />
                      <span>Live streaming chat, voice input &amp; file analysis</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${textMain}`} />
                      <span>Cloud snapshot sync across your browser sessions</span>
                    </li>
                  </ul>
                </div>

                <div className={`flex flex-wrap items-center gap-3 pt-4 border-t ${borderCol}`}>
                  <button
                    type="button"
                    onClick={() => onOpenAuth("register")}
                    className={`h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${primaryBtn}`}
                  >
                    <span>Start in Browser</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Plans */}
        <section id="plans" className={`border-b ${borderCol}`}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
            <div className="max-w-2xl space-y-2.5">
              <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                {copy.below.plansTitle}
              </h2>
              <p className={`text-sm leading-relaxed ${textDim}`}>{copy.below.plansSubtitle}</p>
            </div>

            <div className="grid md:grid-cols-2 gap-6 items-stretch max-w-5xl">
              {/* Standard */}
              <div className={`rounded-2xl border-2 p-6 sm:p-7 flex flex-col justify-between gap-6 ${borderStrong} ${cardBg}`}>
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`font-display text-xl font-bold ${textMain}`}>OTen Standard</h3>
                    <span className={`text-xs font-mono font-semibold uppercase tracking-wider ${textMain}`}>
                      Active
                    </span>
                  </div>
                  <div className={`flex items-baseline gap-2 border-b pb-4 ${borderCol}`}>
                    <span className={`text-3xl font-bold font-mono tabular-nums ${textMain}`}>
                      {formatCurrency(0, pricing.currency)}
                    </span>
                    <span className={`text-xs ${textDim}`}>/ forever</span>
                  </div>
                  <ul className={`space-y-2.5 text-xs sm:text-sm ${textDim}`}>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${textMain}`} />
                      <span>Unlimited chat, tokens, photos, and PDF / code file uploads</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${textMain}`} />
                      <span>Full Browser Workspace access</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${textMain}`} />
                      <span>Arabic, French, English, Spanish &amp; Russian</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenAuth("register")}
                  className={`w-full h-11 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${primaryBtn}`}
                >
                  <span>Start Free · Create Account</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Pro — Is Coming */}
              <div className={`rounded-2xl border p-6 sm:p-7 flex flex-col justify-between gap-6 ${borderCol} ${surfaceBg}`}>
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`font-display text-xl font-bold inline-flex items-center gap-2 ${textMain}`}>
                      <Crown className="w-4 h-4" />
                      <span>OTen Pro</span>
                    </h3>
                    <span className={`text-xs font-mono uppercase tracking-wider ${textFaint}`}>Is Coming</span>
                  </div>
                  <div className={`border-b pb-4 ${borderCol}`}>
                    <div className={`text-2xl font-bold font-display ${textMain}`}>Is Coming</div>
                    <p className={`text-xs mt-1 ${textFaint}`}>
                      Unavailable until release while OTen Standard remains open for everyone
                    </p>
                  </div>
                  <ul className={`space-y-2.5 text-xs sm:text-sm ${textDim}`}>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${textMain}`} />
                      <span>Deep OSINT &amp; multi-source /deep research reports</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${textMain}`} />
                      <span>Source Code Inspector with downloadable .zip exports</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${textMain}`} />
                      <span>Private long-term memory across conversations</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  disabled
                  className={`w-full h-11 rounded-xl border text-xs font-semibold cursor-not-allowed ${borderCol} ${cardBg} ${textFaint}`}
                >
                  OTen Pro · Is Coming
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ & Direct Support */}
        <section id="faq">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 grid lg:grid-cols-12 gap-10">
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-2.5">
                <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                  {copy.below.faqTitle}
                </h2>
                <p className={`text-sm leading-relaxed ${textDim}`}>{copy.below.faqSubtitle}</p>
              </div>

              <div className={`rounded-2xl border p-5 space-y-3 ${borderCol} ${surfaceBg}`}>
                <div className={`font-display text-base font-semibold ${textMain}`}>{copy.below.supportTitle}</div>
                <p className={`text-xs leading-relaxed ${textDim}`}>{copy.below.supportSubtitle}</p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => openLegal("contact")}
                    className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${primaryBtn}`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{copy.below.contactBtn}</span>
                  </button>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className={`text-xs font-mono underline underline-offset-4 ${textDim}`}
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
              {copy.faq.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.q} className={`rounded-2xl border overflow-hidden ${borderCol} ${cardBg}`}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                      aria-expanded={isOpen}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-start cursor-pointer"
                    >
                      <span className={`font-display text-sm font-semibold ${textMain}`}>{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 transition-transform ${textDim} ${isOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                    {isOpen && (
                      <div className={`px-5 pb-4 pt-3 text-xs sm:text-sm leading-relaxed border-t ${borderCol} ${textDim}`}>
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className={`border-t ${borderCol} ${surfaceBg}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/assets/oten-logo-transparent.png"
                alt="OTen"
                className={`w-7 h-7 object-contain ${siteDark ? "" : "brightness-0"}`}
              />
              <div>
                <div className={`font-display text-sm font-bold ${textMain}`}>OTen</div>
                <div className={`text-xs ${textFaint}`}>{copy.footerNote}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleWebsiteTheme}
                className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${borderCol} ${cardBg} ${textDim}`}
              >
                {siteDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{siteDark ? "Light" : "Dark"}</span>
              </button>
              <button
                type="button"
                onClick={onToggleSnow}
                aria-pressed={snowEnabled}
                className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  snowEnabled ? `${primaryBtn} border-transparent` : `${borderCol} ${cardBg} ${textDim}`
                }`}
              >
                <Snowflake className="w-3.5 h-3.5" />
                <span>Snow</span>
              </button>
              <a
                href={DISCORD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 ${borderCol} ${cardBg} ${textDim}`}
              >
                <span>Discord</span>
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
            </div>
          </div>

          <div className={`pt-4 border-t flex flex-wrap items-center justify-between gap-4 text-xs ${borderCol} ${textFaint}`}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {LEGAL_PAGES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openLegal(item.id)}
                  className="hover:opacity-100 cursor-pointer"
                >
                  {item.shortLabel}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" onClick={() => onOpenAuth("login")} className="hover:opacity-100 cursor-pointer">
                {copy.nav.signIn}
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("register")}
                className={`font-semibold hover:underline cursor-pointer ${textMain}`}
              >
                {copy.nav.createAccount}
              </button>
            </div>
          </div>
        </div>
      </footer>

      <LegalModal open={legalOpen} initialPage={legalPage} onClose={() => setLegalOpen(false)} />
    </div>
  );
}
