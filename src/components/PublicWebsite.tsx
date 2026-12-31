import { useEffect, useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  Copy,
  ExternalLink,
  FileLock2,
  FolderKanban,
  GitBranch,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Menu,
  Moon,
  ShieldCheck,
  Snowflake,
  Sun,
  Terminal,
  User,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { auth } from "../firebase";
import type { PricingConfig, PricingCurrency, UserPlan } from "../types";
import { LEGAL_PAGES, LegalModal, SUPPORT_EMAIL, type LegalPageId } from "./LegalModal";
import { SessionsHeatmap } from "./SessionsHeatmap";

interface PublicWebsiteProps {
  aiOnline: boolean;
  isAuthenticated?: boolean;
  userName?: string;
  userEmail?: string;
  userPlan?: UserPlan;
  theme: "charcoal" | "light";
  snowEnabled: boolean;
  onToggleTheme: () => void;
  onToggleSnow: () => void;
  onOpenAuth: (mode: "login" | "register") => void;
  onOpenWorkspace?: () => void;
  onLogout?: () => void | Promise<void>;
}

type SiteLang = "en" | "ar" | "fr";
type SitePage = "home" | "product" | "pricing" | "vault" | "faq" | "dashboard";

const DISCORD_URL = "https://discord.gg/NwC38kt4mu";
const VAULT_GITHUB_URL = "https://github.com/OT4nms/oten-private-security-core";
const VAULT_CLONE_URL = "https://github.com/OT4nms/oten-private-security-core.git";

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

function getInitials(name?: string, email?: string): string {
  const source = (name || email || "O").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

interface SiteCopy {
  dir: "ltr" | "rtl";
  nav: {
    product: string;
    pricing: string;
    vault: string;
    faq: string;
    dashboard: string;
    signIn: string;
    createAcc: string;
    openWorkspace: string;
    signOut: string;
  };
  hero: {
    title: string;
    subtitle: string;
    primaryCta: string;
    secondaryCta: string;
    composerPlaceholder: string;
    composerHint: string;
  };
  capabilitiesTitle: string;
  capabilitiesIntro: string;
  capabilities: Array<{ num: string; title: string; detail: string; note: string }>;
  trust: {
    title: string;
    body: string;
    points: Array<{ title: string; detail: string }>;
  };
  productPage: {
    title: string;
    subtitle: string;
    modules: Array<{ num: string; title: string; body: string; list: string[] }>;
  };
  pricing: {
    title: string;
    subtitle: string;
    standardTitle: string;
    standardDesc: string;
    standardActive: string;
    standardFeatures: string[];
    proTitle: string;
    proDesc: string;
    proSoon: string;
    proFeatures: string[];
    ctaStandard: string;
    ctaPro: string;
  };
  faqTitle: string;
  faqSubtitle: string;
  faqs: Array<{ q: string; a: string }>;
  supportHeading: string;
  supportBody: string;
  supportAction: string;
  dashboard: {
    title: string;
    subtitle: string;
    profileTitle: string;
    planLabel: string;
    sessionsTitle: string;
    preferencesTitle: string;
    langLabel: string;
    themeLabel: string;
    snowLabel: string;
    securityTitle: string;
    resetPasswordBtn: string;
    resetSending: string;
    resetSentPrefix: string;
  };
  footer: {
    tagline: string;
    productCol: string;
    communityCol: string;
    legalCol: string;
    copyright: string;
  };
  finalCta: {
    title: string;
    subtitle: string;
    button: string;
  };
}

const COPY: Record<SiteLang, SiteCopy> = {
  en: {
    dir: "ltr",
    nav: {
      product: "Product",
      pricing: "Pricing",
      vault: "Private Vault",
      faq: "FAQ",
      dashboard: "Account",
      signIn: "Sign in",
      createAcc: "Create account",
      openWorkspace: "Open Workspace",
      signOut: "Sign out",
    },
    hero: {
      title: "Private intelligence for everyday work and code.",
      subtitle:
        "OTen AI combines multilingual conversation, OTEX Code engineering, security auditing, and document analysis inside one focused workspace.",
      primaryCta: "Create free account",
      secondaryCta: "Explore product",
      composerPlaceholder: "Ask OTen a question or describe a project...",
      composerHint: "Opens directly in your OTen AI workspace.",
    },
    capabilitiesTitle: "What OTen builds with you",
    capabilitiesIntro:
      "Designed for clarity and speed across languages, repositories, and technical documents.",
    capabilities: [
      {
        num: "01",
        title: "Multilingual Chat & Voice",
        detail: "Converse naturally in English, Arabic, French, Spanish, or Russian with structured formatting and voice input.",
        note: "Web & Desktop",
      },
      {
        num: "02",
        title: "OTEX Code & Security Audits",
        detail: "Generate full project structures, edit specific files in context, and inspect code for vulnerabilities before deployment.",
        note: "Free for everyone",
      },
      {
        num: "03",
        title: "Document & File Analysis",
        detail: "Upload PDFs, source files, and notes to summarize findings, extract structure, and answer grounded questions.",
        note: "Isolated per account",
      },
      {
        num: "04",
        title: "Mermaid Architecture Diagrams",
        detail: "Turn written ideas into flowcharts, sequence diagrams, and system schemas rendered directly inside the conversation.",
        note: "Instant export",
      },
    ],
    trust: {
      title: "Built with privacy and restraint",
      body: "No clutter, no shared workspaces, and no hidden telemetry. Every conversation, file, and session stays bound strictly to your account.",
      points: [
        {
          title: "Persistent secure sessions",
          detail: "Stay signed in cleanly across visits using Google, GitHub, Discord, or verified email authentication.",
        },
        {
          title: "Per-account data isolation",
          detail: "Conversations, uploaded files, and OTEX Code projects are strictly scoped to your authenticated user profile.",
        },
        {
          title: "Consistent Light & Noir themes",
          detail: "Your preferred appearance and language are saved automatically and applied whenever you return.",
        },
        {
          title: "Direct password recovery",
          detail: "Reset access anytime from the sign-in screen or your account settings with an automated verification email.",
        },
      ],
    },
    productPage: {
      title: "The OTen AI platform",
      subtitle: "Four focused instruments engineered to work together without switching tabs or losing context.",
      modules: [
        {
          num: "01",
          title: "OTen Chat Workspace",
          body: "Fast, structured conversation with streaming answers, searchable conversation history, Markdown export, and slash shortcuts.",
          list: ["Multilingual responses (AR, EN, FR, ES, RU)", "Voice input & read-aloud support", "Local Markdown conversation export"],
        },
        {
          num: "02",
          title: "OTEX Code Environment",
          body: "Dedicated engineering mode for creating projects, targeting individual files, applying edits, and reviewing security risks.",
          list: ["Project file tree with targeted file context", "Automated vulnerability & CWE audit reports", "Bundle export for local development"],
        },
        {
          num: "03",
          title: "Document & Visual Intelligence",
          body: "Analyze technical specs, PDFs, and code files side by side with inline Mermaid system diagrams.",
          list: ["Account-scoped file storage", "Automatic architecture diagram rendering", "Clean printable and copyable outputs"],
        },
        {
          num: "04",
          title: "Activity & Sessions Tracking",
          body: "Review daily coding and chat momentum right inside your workspace and account dashboard.",
          list: ["Daily contribution grid across chat and OTEX Code", "Quiet empty-state display that hides when typing", "Private to your signed-in account"],
        },
      ],
    },
    pricing: {
      title: "Everything included, free",
      subtitle: "OTen Standard, OTen Pro, and OTEX Code are completely free and active for every account.",
      standardTitle: "Standard",
      standardDesc: "Everything needed for daily multilingual chat, files, and diagrams.",
      standardActive: "Available now",
      standardFeatures: [
        "Multilingual AI chat & voice input",
        "PDF, code, and document uploads",
        "Mermaid diagrams & Markdown export",
        "Personal Sessions activity tracking",
        "Light & Noir themes saved to your browser",
      ],
      proTitle: "OTen Pro + OTEX Code",
      proDesc: "Full Deep OSINT, OTEX Code workspace, security audits, and long-term memory — free for all users.",
      proSoon: "Free · Active",
      proFeatures: [
        "Full OTEX Code project workspace",
        "Targeted multi-file editing & generation",
        "Automated security & vulnerability audits",
        "Deep OSINT, Image Intelligence & Source Inspector",
        "Private Long-Term Memory across conversations",
      ],
      ctaStandard: "Start with Standard",
      ctaPro: "Start Free with Pro & OTEX Code",
    },
    faqTitle: "Frequently asked questions",
    faqSubtitle: "Clear answers on accounts, privacy, OTEX Code, and how OTen AI runs.",
    faqs: [
      {
        q: "Do I need to install anything to use OTen AI?",
        a: "No. OTen AI runs directly in your modern web browser, and a desktop build is also supported with the same account.",
      },
      {
        q: "Does OTen keep me signed in when I return?",
        a: "Yes. Your authenticated session persists securely across browser refreshes and return visits until you choose to sign out.",
      },
      {
        q: "What if I forget my password?",
        a: "Click Forgot password on the Sign In screen or inside your Account page to receive a password reset link by email.",
      },
      {
        q: "What is OTEX Code?",
        a: "OTEX Code is the engineering workspace inside OTen AI for generating projects, working on selected files, and running structured security audits.",
      },
      {
        q: "How is my data protected?",
        a: "Every user account is isolated. Conversations, files, and activity metrics are scoped exclusively to your account, with instant deletion controls inside Settings.",
      },
      {
        q: "Can I switch between Light and Noir themes?",
        a: "Yes. Use the theme switcher in the navigation bar or inside Account Settings. Your preference is saved automatically.",
      },
    ],
    supportHeading: "Need direct assistance?",
    supportBody: "Reach our support team regarding your account, billing questions, or technical feedback.",
    supportAction: "Contact support",
    dashboard: {
      title: "Account & settings",
      subtitle: "Manage your profile, activity, appearance, and sign-in security.",
      profileTitle: "Profile",
      planLabel: "Current plan",
      sessionsTitle: "Sessions activity",
      preferencesTitle: "Appearance & language",
      langLabel: "Interface language",
      themeLabel: "Theme mode",
      snowLabel: "Ambient snowfall",
      securityTitle: "Session & password",
      resetPasswordBtn: "Send password reset email",
      resetSending: "Sending reset email...",
      resetSentPrefix: "Password reset email sent to",
    },
    footer: {
      tagline: "Focused AI workspace for multilingual conversation, code engineering, and private document analysis.",
      productCol: "Platform",
      communityCol: "Community",
      legalCol: "Legal",
      copyright: "OTen AI. All rights reserved.",
    },
    finalCta: {
      title: "Ready to open your workspace?",
      subtitle: "Create a free account in seconds and start working in Light or Noir mode.",
      button: "Create free account",
    },
  },
  ar: {
    dir: "rtl",
    nav: {
      product: "المنتج",
      pricing: "الأسعار",
      vault: "الخزنة الخاصة",
      faq: "الأسئلة",
      dashboard: "الحساب",
      signIn: "تسجيل الدخول",
      createAcc: "إنشاء حساب",
      openWorkspace: "فتح المساحة",
      signOut: "خروج",
    },
    hero: {
      title: "ذكاء اصطناعي خاص للعمل اليومي والبرمجة.",
      subtitle:
        "يجمع OTen AI بين المحادثة متعددة اللغات وبيئة OTEX Code وفحص الأمان وتحليل الملفات داخل مساحة عمل واحدة هادئة ومنظمة.",
      primaryCta: "أنشئ حساباً مجانياً",
      secondaryCta: "استكشف المنتج",
      composerPlaceholder: "اسأل OTen أو صف المشروع الذي تريد بناءه...",
      composerHint: "يفتح مباشرة داخل مساحة OTen AI.",
    },
    capabilitiesTitle: "ماذا يمكنك بناؤه مع OTen",
    capabilitiesIntro: "مصمم للوضوح والسرعة عبر اللغات والمشاريع البرمجية والمستندات التقنية.",
    capabilities: [
      {
        num: "01",
        title: "دردشة وصوت بعدة لغات",
        detail: "تواصل بشكل طبيعي بالعربية أو الإنجليزية أو الفرنسية أو الإسبانية أو الروسية مع دعم الإدخال الصوتي.",
        note: "ويب وسطح المكتب",
      },
      {
        num: "02",
        title: "OTEX Code وفحص الثغرات",
        detail: "أنشئ هياكل مشاريع كاملة، وعدّل الملفات المحددة بدقة، وافحص الكود بحثاً عن المشاكل الأمنية.",
        note: "مجاني للجميع",
      },
      {
        num: "03",
        title: "تحليل الملفات والمستندات",
        detail: "ارفع ملفات PDF والملفات البرمجية لتلخيص المحتوى واستخراج الأفكار والإجابة بدقة من ملفاتك.",
        note: "خاص بكل حساب",
      },
      {
        num: "04",
        title: "مخططات Mermaid المعمارية",
        detail: "حوّل أفكارك النصية إلى مخططات تدفق وهياكل أنظمة تُرسم مباشرة داخل المحادثة.",
        note: "تصدير فوري",
      },
    ],
    trust: {
      title: "مبني على الخصوصية والبساطة",
      body: "بدون ازدحام أو بيانات مشتركة. كل محادثة وملف وسجل نشاط مرتبط بحسابك فقط.",
      points: [
        {
          title: "جلسات دخول آمنة ومستمرة",
          detail: "ابق مسجلاً للدخول بأمان عبر Google أو GitHub أو Discord أو البريد الإلكتروني الموثق.",
        },
        {
          title: "عزل كامل لبيانات الحساب",
          detail: "المحادثات والملفات ومشاريع OTEX Code منفصلة تماماً لكل مستخدم.",
        },
        {
          title: "وضع Light و Noir محفوظ تلقائياً",
          detail: "يتم حفظ المظهر واللغة المفضلين لديك وتطبيقهما فور عودتك.",
        },
        {
          title: "استعادة كلمة المرور بسهولة",
          detail: "أعد تعيين كلمة المرور من شاشة الدخول أو من صفحة الحساب عبر رسالة بريد فورية.",
        },
      ],
    },
    productPage: {
      title: "منصة OTen AI",
      subtitle: "أربع أدوات متكاملة تعمل معاً داخل واجهة واحدة متزنة.",
      modules: [
        {
          num: "01",
          title: "مساحة دردشة OTen",
          body: "محادثة سريعة ومنظمة مع بث مباشر للإجابات، وبحث في السجل، وتصدير Markdown واختصارات.",
          list: ["ردود متعددة اللغات (عربي، إنجليزي، فرنسي...)", "إدخال صوتي وقراءة للردود", "تصدير المحادثات بصيغة Markdown"],
        },
        {
          num: "02",
          title: "بيئة OTEX Code",
          body: "وضع مخصص للبرمجة لإنشاء المشاريع، واختيار الملفات، وتعديلها، وفحص الأمان.",
          list: ["شجرة ملفات المشروع مع سياق دقيق", "تقارير تدقيق أمني وثغرات CWE", "تصدير المشروع للعمل المحلي"],
        },
        {
          num: "03",
          title: "تحليل المستندات والمخططات",
          body: "راجع المواصفات وملفات PDF والأكواد إلى جانب مخططات Mermaid التوضيحية.",
          list: ["تخزين ملفات خاص بكل حساب", "رسم تلقائي لمخططات البنية", "مخرجات نظيفة قابلة للنسخ"],
        },
        {
          num: "04",
          title: "تتبع النشاط و Sessions",
          body: "تابع أيام نشاطك في الدردشة والكود عبر خريطة خضراء هادئة داخل حسابك.",
          list: ["سجل يومي يجمع الشات و OTEX Code", "تختفي تلقائياً بمجرد البدء في الكتابة", "مرئية لحسابك فقط"],
        },
      ],
    },
    pricing: {
      title: "كل المزايا مجاناً للجميع",
      subtitle: "خطة Standard و OTen Pro و OTEX Code متاحة مجاناً وبالكامل لكل المستخدمين.",
      standardTitle: "Standard",
      standardDesc: "كل ما تحتاجه للدردشة اليومية متعددة اللغات وتحليل الملفات والمخططات.",
      standardActive: "متاحة الآن",
      standardFeatures: [
        "دردشة ذكية متعددة اللغات وصوت",
        "رفع ملفات PDF والأكواد والمستندات",
        "مخططات Mermaid وتصدير Markdown",
        "تتبع نشاط Sessions الشخصي",
        "وضع Light و Noir محفوظ تلقائياً",
      ],
      proTitle: "OTen Pro + OTEX Code",
      proDesc: "بيئة OTEX Code الكاملة مع البحث المتقدم OSINT وفحص الثغرات والذاكرة مجاناً للجميع.",
      proSoon: "مجاني · متاح الآن",
      proFeatures: [
        "مساحة مشاريع OTEX Code الكاملة",
        "توليد وتعديل عدة ملفات بسياق دقيق",
        "فحص أمني آلي للثغرات",
        "تحليل الصور والبحث العميق OSINT",
        "ذاكرة طويلة المدى ومزامنة الويب وسطح المكتب",
      ],
      ctaStandard: "ابدأ بالخطة المجانية",
      ctaPro: "ابدأ مجاناً مع Pro و OTEX Code",
    },
    faqTitle: "الأسئلة الشائعة",
    faqSubtitle: "إجابات واضحة حول الحسابات، الخصوصية، وبيئة OTEX Code.",
    faqs: [
      {
        q: "هل أحتاج لتثبيت أي برنامج؟",
        a: "لا، يعمل OTen AI مباشرة من المتصفح، مع توفر نسخة سطح المكتب بنفس الحساب.",
      },
      {
        q: "هل يبقى الحساب مسجلاً عند العودة؟",
        a: "نعم، تستمر جلستك الآمنة حتى تختار تسجيل الخروج بنفسك.",
      },
      {
        q: "ماذا أفعل إذا نسيت كلمة المرور؟",
        a: "اضغط على Forgot password في شاشة تسجيل الدخول أو داخل صفحة الحساب لتصلك رسالة إعادة التعيين.",
      },
      {
        q: "ما هو OTEX Code؟",
        a: "بيئة برمجة متكاملة داخل OTen لإنشاء المشاريع، وتعديل الملفات المحددة، وفحص الأمان.",
      },
      {
        q: "كيف تتم حماية بياناتي؟",
        a: "كل حساب معزول تماماً. المحادثات والملفات وسجل النشاط خاصة بك مع إمكانية الحذف الفوري.",
      },
      {
        q: "هل يمكن التبديل بين Light و Noir؟",
        a: "نعم، من الشريط العلوي أو من إعدادات الحساب، ويُحفظ اختيارك تلقائياً.",
      },
    ],
    supportHeading: "تحتاج مساعدة مباشرة؟",
    supportBody: "تواصل مع فريق الدعم بخصوص حسابك أو استفساراتك التقنية.",
    supportAction: "تواصل مع الدعم",
    dashboard: {
      title: "الحساب والإعدادات",
      subtitle: "تحكم في ملفك الشخصي ونشاطك والمظهر وأمان الدخول.",
      profileTitle: "الملف الشخصي",
      planLabel: "الخطة الحالية",
      sessionsTitle: "نشاط Sessions",
      preferencesTitle: "المظهر واللغة",
      langLabel: "لغة الواجهة",
      themeLabel: "المظهر",
      snowLabel: "الثلج الخفيف",
      securityTitle: "الجلسة وكلمة المرور",
      resetPasswordBtn: "إرسال رابط إعادة تعيين كلمة المرور",
      resetSending: "جاري الإرسال...",
      resetSentPrefix: "تم إرسال رابط التعيين إلى",
    },
    footer: {
      tagline: "مساحة عمل ذكية للدردشة متعددة اللغات والبرمجة وتحليل المستندات بخصوصية.",
      productCol: "المنصة",
      communityCol: "المجتمع",
      legalCol: "قانوني",
      copyright: "OTen AI. جميع الحقوق محفوظة.",
    },
    finalCta: {
      title: "جاهز لفتح مساحة عملك؟",
      subtitle: "أنشئ حساباً مجانياً خلال ثوانٍ وابدأ العمل بوضع Light أو Noir.",
      button: "أنشئ حساباً مجانياً",
    },
  },
  fr: {
    dir: "ltr",
    nav: {
      product: "Produit",
      pricing: "Tarifs",
      vault: "Coffre Privé",
      faq: "FAQ",
      dashboard: "Compte",
      signIn: "Connexion",
      createAcc: "Créer un compte",
      openWorkspace: "Ouvrir l'espace",
      signOut: "Déconnexion",
    },
    hero: {
      title: "Une intelligence privée pour le quotidien et le code.",
      subtitle:
        "OTen AI réunit chat multilingue, ingénierie OTEX Code, audits de sécurité et analyse de documents dans un seul espace sobre.",
      primaryCta: "Créer un compte gratuit",
      secondaryCta: "Découvrir le produit",
      composerPlaceholder: "Posez une question à OTen ou décrivez un projet...",
      composerHint: "S'ouvre directement dans votre espace OTen AI.",
    },
    capabilitiesTitle: "Ce que vous construisez avec OTen",
    capabilitiesIntro: "Pensé pour la clarté et la rapidité à travers les langues, projets et documents techniques.",
    capabilities: [
      {
        num: "01",
        title: "Chat & Voix multilingue",
        detail: "Échangez en français, anglais, arabe, espagnol ou russe avec mise en forme claire et saisie vocale.",
        note: "Web & Bureau",
      },
      {
        num: "02",
        title: "OTEX Code & Audits sécurité",
        detail: "Générez des projets, éditez vos fichiers ciblés et analysez les failles avant la mise en ligne.",
        note: "Gratuit pour tous",
      },
      {
        num: "03",
        title: "Analyse de documents & PDF",
        detail: "Importez PDF et fichiers source pour résumer, structurer et interroger vos propres contenus.",
        note: "Isolé par compte",
      },
      {
        num: "04",
        title: "Diagrammes Mermaid",
        detail: "Transformez vos idées en schémas de flux et architectures rendus directement dans le fil.",
        note: "Export instantané",
      },
    ],
    trust: {
      title: "Conçu avec sobriété et confidentialité",
      body: "Pas de surcharge ni de télémétrie cachée. Chaque conversation, fichier et session reste lié à votre compte.",
      points: [
        {
          title: "Sessions persistantes sécurisées",
          detail: "Restez connecté proprement avec Google, GitHub, Discord ou email vérifié.",
        },
        {
          title: "Isolation stricte des comptes",
          detail: "Vos discussions, fichiers et projets OTEX Code sont strictement privés.",
        },
        {
          title: "Thèmes Light & Noir mémorisés",
          detail: "Votre thème et votre langue sont enregistrés automatiquement à chaque visite.",
        },
        {
          title: "Récupération de mot de passe",
          detail: "Réinitialisez votre accès à tout moment depuis la connexion ou votre page compte.",
        },
      ],
    },
    productPage: {
      title: "La plateforme OTen AI",
      subtitle: "Quatre outils précis conçus pour travailler ensemble sans friction.",
      modules: [
        {
          num: "01",
          title: "Espace Chat OTen",
          body: "Réponses fluides en streaming, historique consultable, export Markdown et raccourcis slash.",
          list: ["Multilingue (FR, EN, AR, ES, RU)", "Saisie vocale et synthèse audio", "Export local Markdown"],
        },
        {
          num: "02",
          title: "Environnement OTEX Code",
          body: "Mode dédié pour créer vos projets, cibler des fichiers précis et auditer la sécurité.",
          list: ["Arborescence projet avec contexte ciblé", "Rapports de vulnérabilités et CWE", "Export du bundle projet"],
        },
        {
          num: "03",
          title: "Documents & Visualisation",
          body: "Exploitez spécifications, PDF et code source avec schémas Mermaid intégrés.",
          list: ["Stockage isolé par compte", "Rendu automatique des diagrammes", "Sorties propres et copiables"],
        },
        {
          num: "04",
          title: "Suivi d'activité Sessions",
          body: "Visualisez votre régularité quotidienne en chat et code depuis votre espace.",
          list: ["Grille quotidienne chat & OTEX Code", "Se masque dès que vous écrivez", "Privé pour votre compte"],
        },
      ],
    },
    pricing: {
      title: "Tout est inclus, gratuitement",
      subtitle: "OTen Standard, OTen Pro et OTEX Code sont entièrement gratuits et actifs pour tous.",
      standardTitle: "Standard",
      standardDesc: "Tout l'essentiel pour le chat multilingue, les fichiers et les diagrammes.",
      standardActive: "Disponible",
      standardFeatures: [
        "Chat IA multilingue & voix",
        "Import PDF, code et documents",
        "Diagrammes Mermaid & export Markdown",
        "Suivi personnel Sessions",
        "Thèmes Light & Noir mémorisés",
      ],
      proTitle: "OTen Pro + OTEX Code",
      proDesc: "Suite complète OTEX Code, OSINT approfondi, audits de sécurité et mémoire à long terme gratuits.",
      proSoon: "Gratuit · Actif",
      proFeatures: [
        "Espace projet OTEX Code complet",
        "Édition et génération multi-fichiers",
        "Audits automatisés de vulnérabilités",
        "OSINT avancé & analyse d'images",
        "Mémoire à long terme & synchro bureau",
      ],
      ctaStandard: "Commencer avec Standard",
      ctaPro: "Commencer gratuitement avec Pro",
    },
    faqTitle: "Questions fréquentes",
    faqSubtitle: "Réponses claires sur les comptes, la confidentialité et OTEX Code.",
    faqs: [
      {
        q: "Faut-il installer un logiciel ?",
        a: "Non. OTen AI fonctionne dans le navigateur, et une version bureau est également prise en charge.",
      },
      {
        q: "Ma session reste-t-elle ouverte ?",
        a: "Oui. Vous restez connecté entre deux visites jusqu'à ce que vous vous déconnectiez.",
      },
      {
        q: "Mot de passe oublié ?",
        a: "Utilisez Forgot password sur l'écran de connexion ou dans votre page Compte.",
      },
      {
        q: "Qu'est-ce qu'OTEX Code ?",
        a: "L'espace d'ingénierie intégré à OTen pour créer des projets et réaliser des audits de sécurité.",
      },
      {
        q: "Mes données sont-elles privées ?",
        a: "Oui, chaque compte est strictement isolé avec options de suppression immédiate.",
      },
      {
        q: "Puis-je passer du mode Light au mode Noir ?",
        a: "Oui, depuis la barre supérieure ou les réglages de votre compte. Votre choix est sauvegardé.",
      },
    ],
    supportHeading: "Besoin d'aide directe ?",
    supportBody: "Écrivez à notre équipe pour toute question sur votre compte ou la plateforme.",
    supportAction: "Contacter le support",
    dashboard: {
      title: "Compte et réglages",
      subtitle: "Gérez votre profil, votre activité, le thème et la sécurité.",
      profileTitle: "Profil",
      planLabel: "Offre actuelle",
      sessionsTitle: "Activité Sessions",
      preferencesTitle: "Apparence et langue",
      langLabel: "Langue de l'interface",
      themeLabel: "Mode d'affichage",
      snowLabel: "Neige ambiante",
      securityTitle: "Session et mot de passe",
      resetPasswordBtn: "Envoyer un lien de réinitialisation",
      resetSending: "Envoi en cours...",
      resetSentPrefix: "Lien envoyé à",
    },
    footer: {
      tagline: "Espace IA sobre pour le chat multilingue, l'ingénierie logicielle et l'analyse de documents.",
      productCol: "Plateforme",
      communityCol: "Communauté",
      legalCol: "Légal",
      copyright: "OTen AI. Tous droits réservés.",
    },
    finalCta: {
      title: "Prêt à ouvrir votre espace ?",
      subtitle: "Créez un compte gratuit en quelques secondes en mode Light ou Noir.",
      button: "Créer un compte gratuit",
    },
  },
};

export function PublicWebsite({
  isAuthenticated = false,
  userName,
  userEmail,
  userPlan = "free",
  theme,
  snowEnabled,
  onToggleTheme,
  onToggleSnow,
  onOpenAuth,
  onOpenWorkspace,
  onLogout,
}: PublicWebsiteProps) {
  const [siteLang, setSiteLang] = useState<SiteLang>(() => {
    try {
      const saved = window.localStorage.getItem("oten_site_lang");
      if (saved === "en" || saved === "ar" || saved === "fr") return saved;
    } catch {
      // ignore
    }
    return "en";
  });
  const [page, setPage] = useState<SitePage>("home");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [heroDraft, setHeroDraft] = useState("");
  const [pricing, setPricing] = useState<PricingConfig>(FALLBACK_PRICING);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalPageId>("contact");
  const [resetStatus, setResetStatus] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

  const copyToClipboard = (text: string, id: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedSnippet(id);
    window.setTimeout(() => setCopiedSnippet(null), 2000);
  };

  const copy = COPY[siteLang];
  const isDark = theme !== "light";

  // Classic monochrome Light & Noir palette
  const pageBg = isDark ? "bg-[#0a0a0a] text-[#fafafa]" : "bg-[#fafafa] text-[#111111]";
  const headerBg = isDark ? "bg-[#0a0a0a]/90" : "bg-[#fafafa]/90";
  const surfaceBg = isDark ? "bg-[#111111]" : "bg-[#ffffff]";
  const mutedBg = isDark ? "bg-[#161618]" : "bg-[#f3f3f4]";
  const borderCol = isDark ? "border-white/10" : "border-black/10";
  const dividerCol = isDark ? "divide-white/10" : "divide-black/10";
  const textMain = isDark ? "text-[#fafafa]" : "text-[#111111]";
  const textDim = isDark ? "text-[#a1a1aa]" : "text-[#52525b]";
  const textFaint = isDark ? "text-[#71717a]" : "text-[#71717a]";
  const primaryBtn = isDark
    ? "bg-[#fafafa] text-[#0a0a0a] hover:bg-[#e4e4e7]"
    : "bg-[#111111] text-[#ffffff] hover:bg-[#27272a]";
  const secondaryBtn = isDark
    ? "bg-[#161618] text-[#fafafa] border border-white/12 hover:bg-[#202024]"
    : "bg-[#ffffff] text-[#111111] border border-black/12 hover:bg-[#f4f4f5]";

  useEffect(() => {
    try {
      window.localStorage.setItem("oten_site_lang", siteLang);
    } catch {
      // ignore
    }
  }, [siteLang]);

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

  const navigate = (next: SitePage) => {
    if (next === "dashboard" && !isAuthenticated) {
      onOpenAuth("login");
      return;
    }
    setPage(next);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openWorkspace = () => {
    if (isAuthenticated && onOpenWorkspace) onOpenWorkspace();
    else onOpenAuth("register");
  };

  const handleHeroSubmit = () => {
    if (heroDraft.trim()) {
      try {
        window.sessionStorage.setItem("oten_pending_prompt", heroDraft.trim());
      } catch {
        // ignore
      }
    }
    openWorkspace();
  };

  const openLegal = (id: LegalPageId) => {
    setLegalPage(id);
    setLegalOpen(true);
    setMobileNavOpen(false);
  };

  const handlePasswordReset = async () => {
    if (!userEmail) return;
    setResetBusy(true);
    setResetStatus(null);
    try {
      await sendPasswordResetEmail(auth, userEmail);
      setResetStatus({ tone: "ok", text: `${copy.dashboard.resetSentPrefix} ${userEmail}.` });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not send password reset email.";
      setResetStatus({ tone: "err", text: msg.replace(/^Firebase:\s*/i, "") });
    } finally {
      setResetBusy(false);
    }
  };

  const navLinks: Array<{ id: SitePage; label: string }> = [
    { id: "product", label: copy.nav.product },
    { id: "pricing", label: copy.nav.pricing },
    { id: "vault", label: copy.nav.vault },
    { id: "faq", label: copy.nav.faq },
    ...(isAuthenticated ? [{ id: "dashboard" as const, label: copy.nav.dashboard }] : []),
  ];

  return (
    <div dir={copy.dir} className={`min-h-screen flex flex-col transition-colors duration-200 ${pageBg}`}>
      {/* Sticky Minimal Navbar */}
      <header className={`sticky top-0 z-30 h-16 border-b backdrop-blur-md ${borderCol} ${headerBg}`}>
        <div className="max-w-6xl mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8">
          {/* Brand */}
          <button
            type="button"
            onClick={() => navigate("home")}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/assets/oten-logo-transparent.png"
              alt="OTen AI"
              referrerPolicy="no-referrer"
              className={`w-6 h-6 object-contain ${isDark ? "" : "brightness-0"}`}
            />
            <span className={`font-display text-base font-bold tracking-tight ${textMain}`}>OTen AI</span>
          </button>

          {/* Primary Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm">
            {navLinks.map((item) => {
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`whitespace-nowrap shrink-0 py-1 cursor-pointer transition-colors border-b ${
                    active
                      ? `${textMain} font-medium ${isDark ? "border-white" : "border-black"}`
                      : `${textDim} border-transparent hover:opacity-100`
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Theme + Auth Actions */}
          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? "Switch to Light mode" : "Switch to Noir mode"}
              className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${secondaryBtn}`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <div className={`inline-flex items-center h-9 px-1 rounded-lg border ${borderCol} ${mutedBg}`}>
              {(["en", "ar", "fr"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSiteLang(code)}
                  className={`h-7 px-2 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    siteLang === code ? primaryBtn : `${textDim} hover:opacity-100`
                  }`}
                >
                  {code === "en" ? "EN" : code === "ar" ? "ع" : "FR"}
                </button>
              ))}
            </div>
            {!isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuth("login")}
                  className={`h-9 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${secondaryBtn}`}
                >
                  {copy.nav.signIn}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth("register")}
                  className={`h-9 px-4 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${primaryBtn}`}
                >
                  {copy.nav.createAcc}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={openWorkspace}
                className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${primaryBtn}`}
              >
                <span>{copy.nav.openWorkspace}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Mobile Controls */}
          <div className="flex md:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer ${secondaryBtn}`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle navigation"
              className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer ${secondaryBtn}`}
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className={`md:hidden border-b px-5 py-4 space-y-3 ${borderCol} ${surfaceBg}`}>
            <div className="flex flex-col gap-1">
              {navLinks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`text-start py-2 text-sm cursor-pointer ${page === item.id ? `${textMain} font-semibold` : textDim}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className={`pt-3 border-t flex items-center justify-between gap-2 ${borderCol}`}>
              <div className="flex items-center gap-1">
                {(["en", "ar", "fr"] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setSiteLang(code)}
                    className={`h-8 px-2.5 rounded-md text-xs font-medium cursor-pointer ${
                      siteLang === code ? primaryBtn : secondaryBtn
                    }`}
                  >
                    {code === "en" ? "EN" : code === "ar" ? "ع" : "FR"}
                  </button>
                ))}
              </div>
              {!isAuthenticated ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenAuth("login")}
                    className={`h-8 px-3 rounded-lg text-xs font-medium cursor-pointer ${secondaryBtn}`}
                  >
                    {copy.nav.signIn}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth("register")}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${primaryBtn}`}
                  >
                    {copy.nav.createAcc}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openWorkspace}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${primaryBtn}`}
                >
                  {copy.nav.openWorkspace}
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {page === "home" && (
          <>
            {/* Editorial Hero Section */}
            <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-16 sm:pt-24 pb-16 sm:pb-20">
              <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                <div className="lg:col-span-7 space-y-6">
                  <h1
                    className={`font-display font-bold tracking-tight leading-[1.08] max-w-2xl ${textMain}`}
                    style={{ fontSize: "clamp(2.25rem, 4.4vw, 3.65rem)", textWrap: "balance" }}
                  >
                    {copy.hero.title}
                  </h1>
                  <p className={`text-base sm:text-lg leading-relaxed max-w-xl ${textDim}`}>{copy.hero.subtitle}</p>
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <button
                      type="button"
                      onClick={openWorkspace}
                      className={`h-11 px-6 rounded-lg text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${primaryBtn}`}
                    >
                      <span>{isAuthenticated ? copy.nav.openWorkspace : copy.hero.primaryCta}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate("product")}
                      className={`text-sm font-medium underline-offset-4 hover:underline cursor-pointer ${textDim}`}
                    >
                      {copy.hero.secondaryCta}
                    </button>
                  </div>
                </div>

                {/* Classic Interactive Workspace Prompt Frame */}
                <div className="lg:col-span-5">
                  <div className={`rounded-xl border p-5 sm:p-6 space-y-4 ${borderCol} ${surfaceBg}`}>
                    <div className={`flex items-center justify-between text-xs pb-3 border-b ${borderCol}`}>
                      <span className={`font-display font-semibold ${textMain}`}>OTen Workspace</span>
                      <span className={`font-mono ${textFaint}`}>
                        {isAuthenticated ? userEmail || "Signed in" : "Light · Noir"}
                      </span>
                    </div>

                    <textarea
                      rows={4}
                      value={heroDraft}
                      onChange={(e) => setHeroDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleHeroSubmit();
                        }
                      }}
                      placeholder={copy.hero.composerPlaceholder}
                      className={`oten-composer-input w-full resize-none bg-transparent text-sm leading-relaxed outline-none placeholder:text-[#71717a] ${textMain}`}
                    />

                    <div className={`pt-3 border-t flex items-center justify-between gap-3 ${borderCol}`}>
                      <span className={`text-xs ${textFaint}`}>{copy.hero.composerHint}</span>
                      <button
                        type="button"
                        onClick={handleHeroSubmit}
                        aria-label="Open in workspace"
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition-colors ${primaryBtn}`}
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Core Capabilities — Editorial Hairline Index */}
            <section className={`border-t ${borderCol}`}>
              <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20 space-y-10">
                <div className="max-w-xl space-y-2">
                  <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                    {copy.capabilitiesTitle}
                  </h2>
                  <p className={`text-sm sm:text-base ${textDim}`}>{copy.capabilitiesIntro}</p>
                </div>

                <div className={`grid md:grid-cols-2 border-t ${borderCol}`}>
                  {copy.capabilities.map((cap, idx) => (
                    <div
                      key={cap.num}
                      className={`py-7 border-b ${borderCol} ${
                        idx % 2 === 0 ? "md:pe-10" : "md:ps-10 md:border-s"
                      } space-y-2.5`}
                    >
                      <div className="flex items-baseline justify-between gap-4">
                        <span className={`font-mono text-xs tabular-nums ${textFaint}`}>{cap.num}.</span>
                        <span className={`text-xs ${textFaint}`}>{cap.note}</span>
                      </div>
                      <h3 className={`font-display text-lg font-semibold ${textMain}`}>{cap.title}</h3>
                      <p className={`text-sm leading-relaxed ${textDim}`}>{cap.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Privacy & Architecture Band */}
            <section className={`border-t ${borderCol} ${mutedBg}`}>
              <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20 grid lg:grid-cols-12 gap-10 lg:gap-12">
                <div className="lg:col-span-5 space-y-3">
                  <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                    {copy.trust.title}
                  </h2>
                  <p className={`text-sm sm:text-base leading-relaxed ${textDim}`}>{copy.trust.body}</p>
                </div>
                <div className={`lg:col-span-7 divide-y ${dividerCol}`}>
                  {copy.trust.points.map((pt) => (
                    <div key={pt.title} className="py-5 first:pt-0 last:pb-0 space-y-1">
                      <h3 className={`text-sm font-semibold ${textMain}`}>{pt.title}</h3>
                      <p className={`text-sm leading-relaxed ${textDim}`}>{pt.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Quiet Pricing Preview */}
            <section className={`border-t ${borderCol}`}>
              <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 sm:py-20 space-y-10">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                  <div className="space-y-2 max-w-lg">
                    <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                      {copy.pricing.title}
                    </h2>
                    <p className={`text-sm sm:text-base ${textDim}`}>{copy.pricing.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("pricing")}
                    className={`text-sm font-medium underline-offset-4 hover:underline cursor-pointer self-start sm:self-auto ${textMain}`}
                  >
                    {copy.nav.pricing}
                  </button>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  <div className={`rounded-xl border p-6 sm:p-8 flex flex-col gap-5 ${borderCol} ${surfaceBg}`}>
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className={`font-display text-xl font-bold ${textMain}`}>{copy.pricing.standardTitle}</h3>
                      <span className={`text-xs ${textDim}`}>{copy.pricing.standardActive}</span>
                    </div>
                    <div className={`text-3xl font-mono font-bold tabular-nums ${textMain}`}>
                      {formatCurrency(0, pricing.currency)}
                    </div>
                    <p className={`text-sm ${textDim}`}>{copy.pricing.standardDesc}</p>
                    <ul className={`space-y-2.5 text-sm ${textDim}`}>
                      {copy.pricing.standardFeatures.slice(0, 3).map((f) => (
                        <li key={f} className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={openWorkspace}
                      className={`mt-auto h-10 px-4 rounded-lg text-sm font-semibold cursor-pointer transition-colors ${primaryBtn}`}
                    >
                      {isAuthenticated ? copy.nav.openWorkspace : copy.pricing.ctaStandard}
                    </button>
                  </div>

                  <div className={`rounded-xl border p-6 sm:p-8 flex flex-col gap-5 ${borderCol} ${surfaceBg}`}>
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className={`font-display text-xl font-bold ${textMain}`}>{copy.pricing.proTitle}</h3>
                      <span className={`text-xs font-medium ${textMain}`}>{copy.pricing.proSoon}</span>
                    </div>
                    <div className={`text-3xl font-mono font-bold tabular-nums ${textMain}`}>
                      {formatCurrency(0, pricing.currency)}
                    </div>
                    <p className={`text-sm ${textDim}`}>{copy.pricing.proDesc}</p>
                    <ul className={`space-y-2.5 text-sm ${textDim}`}>
                      {copy.pricing.proFeatures.slice(0, 3).map((f) => (
                        <li key={f} className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={openWorkspace}
                      className={`mt-auto h-10 px-4 rounded-lg text-sm font-semibold cursor-pointer transition-colors ${primaryBtn}`}
                    >
                      {isAuthenticated ? copy.nav.openWorkspace : copy.pricing.ctaPro}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Closing CTA */}
            <section className={`border-t ${borderCol} ${mutedBg}`}>
              <div className="max-w-4xl mx-auto px-5 sm:px-8 py-16 sm:py-20 text-center space-y-5">
                <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                  {copy.finalCta.title}
                </h2>
                <p className={`text-sm sm:text-base max-w-lg mx-auto ${textDim}`}>{copy.finalCta.subtitle}</p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={openWorkspace}
                    className={`h-11 px-6 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${primaryBtn}`}
                  >
                    <span>{isAuthenticated ? copy.nav.openWorkspace : copy.finalCta.button}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {page === "product" && (
          <section className="max-w-5xl mx-auto px-5 sm:px-8 py-14 sm:py-20 space-y-12">
            <div className="max-w-2xl space-y-3">
              <h1 className={`font-display text-3xl sm:text-4xl font-bold tracking-tight ${textMain}`}>
                {copy.productPage.title}
              </h1>
              <p className={`text-base ${textDim}`}>{copy.productPage.subtitle}</p>
            </div>

            <div className={`divide-y border-y ${borderCol} ${dividerCol}`}>
              {copy.productPage.modules.map((mod) => (
                <div key={mod.num} className="py-10 grid md:grid-cols-12 gap-6">
                  <div className="md:col-span-5 space-y-2">
                    <span className={`font-mono text-xs tabular-nums ${textFaint}`}>{mod.num}.</span>
                    <h2 className={`font-display text-xl font-bold ${textMain}`}>{mod.title}</h2>
                    <p className={`text-sm leading-relaxed ${textDim}`}>{mod.body}</p>
                  </div>
                  <ul className={`md:col-span-7 space-y-2.5 text-sm md:pt-5 ${textDim}`}>
                    {mod.list.map((line) => (
                      <li key={line} className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 shrink-0" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={openWorkspace}
                className={`h-11 px-6 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${primaryBtn}`}
              >
                <span>{isAuthenticated ? copy.nav.openWorkspace : copy.hero.primaryCta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate("pricing")}
                className={`h-11 px-5 rounded-lg text-sm font-medium cursor-pointer ${secondaryBtn}`}
              >
                {copy.nav.pricing}
              </button>
            </div>
          </section>
        )}

        {page === "pricing" && (
          <section className="max-w-5xl mx-auto px-5 sm:px-8 py-14 sm:py-20 space-y-12">
            <div className="max-w-2xl space-y-3">
              <h1 className={`font-display text-3xl sm:text-4xl font-bold tracking-tight ${textMain}`}>
                {copy.pricing.title}
              </h1>
              <p className={`text-base ${textDim}`}>{copy.pricing.subtitle}</p>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className={`rounded-xl border p-7 flex flex-col gap-6 ${borderCol} ${surfaceBg}`}>
                <div className="space-y-1">
                  <div className="flex items-baseline justify-between gap-4">
                    <h2 className={`font-display text-2xl font-bold ${textMain}`}>{copy.pricing.standardTitle}</h2>
                    <span className={`text-xs ${textDim}`}>{copy.pricing.standardActive}</span>
                  </div>
                  <p className={`text-sm ${textDim}`}>{copy.pricing.standardDesc}</p>
                </div>
                <div className={`text-4xl font-mono font-bold tabular-nums ${textMain}`}>
                  {formatCurrency(0, pricing.currency)}
                </div>
                <ul className={`space-y-3 text-sm ${textDim}`}>
                  {copy.pricing.standardFeatures.map((f) => (
                    <li key={f} className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={openWorkspace}
                  className={`mt-auto h-11 px-5 rounded-lg text-sm font-semibold cursor-pointer ${primaryBtn}`}
                >
                  {isAuthenticated ? copy.nav.openWorkspace : copy.pricing.ctaStandard}
                </button>
              </div>

              <div className={`rounded-xl border p-7 flex flex-col gap-6 ${borderCol} ${surfaceBg}`}>
                <div className="space-y-1">
                  <div className="flex items-baseline justify-between gap-4">
                    <h2 className={`font-display text-2xl font-bold ${textMain}`}>{copy.pricing.proTitle}</h2>
                    <span className={`text-xs font-medium ${textMain}`}>{copy.pricing.proSoon}</span>
                  </div>
                  <p className={`text-sm ${textDim}`}>{copy.pricing.proDesc}</p>
                </div>
                <div className={`text-4xl font-mono font-bold tabular-nums ${textMain}`}>
                  {formatCurrency(0, pricing.currency)}
                </div>
                <ul className={`space-y-3 text-sm ${textDim}`}>
                  {copy.pricing.proFeatures.map((f) => (
                    <li key={f} className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={openWorkspace}
                  className={`mt-auto h-11 px-5 rounded-lg text-sm font-semibold cursor-pointer ${primaryBtn}`}
                >
                  {isAuthenticated ? copy.nav.openWorkspace : copy.pricing.ctaPro}
                </button>
              </div>
            </div>
          </section>
        )}

        {page === "vault" && (
          <section className="max-w-5xl mx-auto px-5 sm:px-8 py-14 sm:py-20 space-y-16">
            {/* Hero & GitHub Banner */}
            <div className="space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/15 text-xs font-mono tracking-tight bg-white/[0.04]">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Terminal-Only · Zero-Knowledge · Offline C++20 Core</span>
              </div>

              <div className="space-y-4 max-w-3xl">
                <h1 className={`font-display text-3xl sm:text-5xl font-bold tracking-tight ${textMain}`}>
                  OTen Private Security Core &amp; Vault
                </h1>
                <p className={`text-base sm:text-lg leading-relaxed ${textDim}`}>
                  An offline-first, zero-knowledge password manager and encrypted project vault. It <strong className={textMain}>never runs on the website</strong> — it runs exclusively from your terminal as a standalone native C++20 tool with mandatory 2FA Authenticator verification.
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href={VAULT_GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`h-11 px-6 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer shadow-sm transition-colors ${primaryBtn}`}
                >
                  <GitBranch className="w-4 h-4" />
                  <span>View on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                </a>

                <button
                  type="button"
                  onClick={() => copyToClipboard(`git clone ${VAULT_CLONE_URL}`, "clone-hero")}
                  className={`h-11 px-4 rounded-lg text-xs font-mono inline-flex items-center gap-2 cursor-pointer transition-colors ${secondaryBtn}`}
                  title="Copy git clone command"
                >
                  {copiedSnippet === "clone-hero" ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied Clone URL</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>git clone {VAULT_CLONE_URL.replace("https://github.com/", "")}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Terminal Mockup Card */}
            <div className="rounded-2xl border border-white/12 bg-[#08080A] overflow-hidden shadow-2xl">
              <div className="flex items-center justify-between px-5 py-3 border-b border-white/10 bg-[#0E0E12]">
                <div className="flex items-center gap-2 text-xs font-mono text-[#A1A1AA]">
                  <Terminal className="w-4 h-4 text-[#FAFAFA]" />
                  <span>Windows Terminal / PowerShell · Standalone Launcher</span>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>C++20 Qt 6 libsodium</span>
                </div>
              </div>
              <div className="p-6 font-mono text-xs sm:text-sm text-[#D4D4D8] space-y-3 bg-[#08080A]/95">
                <div className="flex items-center gap-2 text-[#71717A]">
                  <span>PS C:\Users\Owner&gt;</span>
                  <span className="text-[#FAFAFA] font-bold">oten</span>
                </div>
                <p className="text-[#A1A1AA] text-xs">
                  [SECURITY_CORE] Offline-first zero-knowledge engine loaded.
                  <br />
                  [TOTP] Mandatory 2FA enrolled (RFC 6238). Authenticator required.
                  <br />
                  [CRYPTO] AES-256-GCM cipher initialized with PBKDF2-SHA256 (250,000 iterations).
                  <br />
                  [VAULT] Ready for passwords, notes, encrypted projects, and tamper drills.
                </p>
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <a
                    href="#how-to-run"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FAFAFA] text-[#09090B] text-xs font-semibold hover:bg-[#E4E4E7] transition-colors"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    <span>See Setup Instructions</span>
                  </a>
                  <span className="text-xs text-[#71717A]">Standalone repo — run locally in your terminal, separate from OTen AI</span>
                </div>
              </div>
            </div>

            {/* How to Run & Use (Terminal Only) */}
            <div id="how-to-run" className="space-y-8 scroll-mt-24">
              <div className="space-y-2">
                <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                  How to Run OTen Private Security Core (Terminal Only)
                </h2>
                <p className={`text-sm sm:text-base ${textDim}`}>
                  This vault never runs in the browser or on this website. Clone it from GitHub and run it directly in your terminal.
                </p>
              </div>

              <div className={`rounded-xl border p-6 sm:p-8 flex flex-col gap-5 max-w-3xl ${borderCol} ${surfaceBg}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-emerald-400">
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Native Terminal CLI (Standalone)</span>
                    </div>
                    <h3 className={`font-display text-lg font-bold ${textMain}`}>
                      Windows Terminal &amp; PowerShell Setup
                    </h3>
                  </div>
                  <span className="text-xs font-mono px-2 py-1 rounded bg-white/5 border border-white/10 text-[#FAFAFA]">
                    C++20 / Qt 6
                  </span>
                </div>

                <p className={`text-xs sm:text-sm leading-relaxed ${textDim}`}>
                  Builds natively with MSVC and CMake, using <code className="font-mono text-[#FAFAFA]">libsodium</code> and Qt 6 for OS-level memory wiping, AES-256-GCM encryption, and mandatory RFC 6238 2FA. Completely isolated from the web.
                </p>

                <div className="space-y-3 font-mono text-xs">
                  <div className="rounded-lg border border-white/10 bg-black/40 p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#71717A] mb-1">
                      <span>1. Clone &amp; Enter Directory</span>
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(
                            `git clone ${VAULT_CLONE_URL}\ncd oten-private-security-core/oten-cpp`,
                            "c1"
                          )
                        }
                        className="hover:text-white cursor-pointer"
                      >
                        {copiedSnippet === "c1" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <code className="text-[#E4E4E7] block whitespace-pre">
                      git clone {VAULT_CLONE_URL}
                      {"\n"}cd oten-private-security-core/oten-cpp
                    </code>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-black/40 p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#71717A] mb-1">
                      <span>2. Automated Windows Setup</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard("./scripts/setup_oten_windows.ps1", "c2")}
                        className="hover:text-white cursor-pointer"
                      >
                        {copiedSnippet === "c2" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <code className="text-emerald-400 block">./scripts/setup_oten_windows.ps1</code>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-black/40 p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#71717A] mb-1">
                      <span>3. Register to Windows PATH</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard("./scripts/register_oten_path.ps1", "c3")}
                        className="hover:text-white cursor-pointer"
                      >
                        {copiedSnippet === "c3" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <code className="text-emerald-400 block">./scripts/register_oten_path.ps1</code>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-black/40 p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#71717A] mb-1">
                      <span>4. Launch From Terminal</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard("oten", "c4")}
                        className="hover:text-white cursor-pointer"
                      >
                        {copiedSnippet === "c4" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <code className="text-[#FAFAFA] font-bold block">oten</code>
                  </div>
                </div>
              </div>
            </div>

            {/* Architecture & Capabilities Grid */}
            <div className="space-y-6">
              <div className="space-y-2">
                <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                  Security Architecture &amp; Core Features
                </h2>
                <p className={`text-sm sm:text-base ${textDim}`}>
                  Designed according to defense-in-depth principles with strict zero-knowledge mathematical guarantees.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {/* 1 */}
                <div className={`p-5 rounded-xl border space-y-2.5 ${borderCol} ${surfaceBg}`}>
                  <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  </div>
                  <h3 className={`font-semibold text-sm ${textMain}`}>Zero-Knowledge Cryptography</h3>
                  <p className={`text-xs leading-relaxed ${textDim}`}>
                    Authenticated AES-256-GCM encryption with unique 96-bit initialization vectors (IV). Master key derivation uses PBKDF2-SHA256 with 250,000 rounds. Keys exist solely in client volatile memory.
                  </p>
                </div>

                {/* 2 */}
                <div className={`p-5 rounded-xl border space-y-2.5 ${borderCol} ${surfaceBg}`}>
                  <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center">
                    <KeyRound className="w-4 h-4 text-cyan-400" />
                  </div>
                  <h3 className={`font-semibold text-sm ${textMain}`}>Mandatory 2FA (RFC 6238 TOTP)</h3>
                  <p className={`text-xs leading-relaxed ${textDim}`}>
                    Enroll with Google Authenticator, Microsoft Authenticator, or Authy. Includes exponential lockout protection (30s lockout after 5 invalid attempts) and device-bound key enrollment.
                  </p>
                </div>

                {/* 3 */}
                <div className={`p-5 rounded-xl border space-y-2.5 ${borderCol} ${surfaceBg}`}>
                  <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center">
                    <Lock className="w-4 h-4 text-amber-400" />
                  </div>
                  <h3 className={`font-semibold text-sm ${textMain}`}>Encrypted Password Manager</h3>
                  <p className={`text-xs leading-relaxed ${textDim}`}>
                    Store logins, API keys, and sensitive tokens. Built-in high-entropy password generator with configurable symbols/numbers and zero-clipboard logging.
                  </p>
                </div>

                {/* 4 */}
                <div className={`p-5 rounded-xl border space-y-2.5 ${borderCol} ${surfaceBg}`}>
                  <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center">
                    <FolderKanban className="w-4 h-4 text-purple-400" />
                  </div>
                  <h3 className={`font-semibold text-sm ${textMain}`}>Encrypted Project Vaults</h3>
                  <p className={`text-xs leading-relaxed ${textDim}`}>
                    Create multi-project vaults. Seal sensitive source code, environment configs (.env), and database dumps with individual Data Encryption Keys (DEK) wrapped by your Master Key.
                  </p>
                </div>

                {/* 5 */}
                <div className={`p-5 rounded-xl border space-y-2.5 ${borderCol} ${surfaceBg}`}>
                  <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center">
                    <FileLock2 className="w-4 h-4 text-rose-400" />
                  </div>
                  <h3 className={`font-semibold text-sm ${textMain}`}>Tamper Detection Drills</h3>
                  <p className={`text-xs leading-relaxed ${textDim}`}>
                    Cryptographic baseline audits compute SHA-256 digests over all sealed ciphertexts. Includes an interactive drill that flips 1 bit in ciphertext to verify OTen detects corruption and halts decryption.
                  </p>
                </div>

                {/* 6 */}
                <div className={`p-5 rounded-xl border space-y-2.5 ${borderCol} ${surfaceBg}`}>
                  <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center">
                    <Code2 className="w-4 h-4 text-blue-400" />
                  </div>
                  <h3 className={`font-semibold text-sm ${textMain}`}>Offline Recovery &amp; Auto-Lock</h3>
                  <p className={`text-xs leading-relaxed ${textDim}`}>
                    Generate 8 single-use emergency recovery codes. Automatic idle lock wipes decrypted master keys from memory after inactivity, with pre-restore automated safety snapshots.
                  </p>
                </div>
              </div>
            </div>

            {/* Bottom GitHub CTA */}
            <div className={`rounded-2xl border p-8 sm:p-10 text-center space-y-5 ${borderCol} ${surfaceBg}`}>
              <div className="max-w-xl mx-auto space-y-2">
                <h3 className={`font-display text-2xl font-bold ${textMain}`}>
                  Open Source &amp; Fully Inspectable
                </h3>
                <p className={`text-sm leading-relaxed ${textDim}`}>
                  Audit the full C++20 and TypeScript codebase on GitHub. Build it, run security tests, or deploy it offline inside your own air-gapped infrastructure.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <a
                  href={VAULT_GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`h-11 px-6 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${primaryBtn}`}
                >
                  <GitBranch className="w-4 h-4" />
                  <span>Explore Repository on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <button
                  type="button"
                  onClick={() => copyToClipboard(`git clone ${VAULT_CLONE_URL}`, "clone-footer")}
                  className={`h-11 px-5 rounded-lg text-xs font-mono inline-flex items-center gap-2 cursor-pointer transition-colors ${secondaryBtn}`}
                >
                  {copiedSnippet === "clone-footer" ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied Clone Command</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy git clone Command</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>
        )}

        {page === "faq" && (
          <section className="max-w-3xl mx-auto px-5 sm:px-8 py-14 sm:py-20 space-y-10">
            <div className="space-y-2">
              <h1 className={`font-display text-3xl sm:text-4xl font-bold tracking-tight ${textMain}`}>
                {copy.faqTitle}
              </h1>
              <p className={`text-base ${textDim}`}>{copy.faqSubtitle}</p>
            </div>

            <div className={`divide-y border-y ${borderCol} ${dividerCol}`}>
              {copy.faqs.map((item, idx) => {
                const open = openFaqIndex === idx;
                return (
                  <div key={item.q} className="py-5">
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(open ? null : idx)}
                      aria-expanded={open}
                      className="w-full flex items-center justify-between gap-4 text-start cursor-pointer"
                    >
                      <span className={`text-sm sm:text-base font-semibold ${textMain}`}>{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 transition-transform duration-150 ${textFaint} ${
                          open ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {open && <p className={`mt-3 text-sm leading-relaxed ${textDim}`}>{item.a}</p>}
                  </div>
                );
              })}
            </div>

            <div className={`rounded-xl border p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${borderCol} ${surfaceBg}`}>
              <div className="space-y-1">
                <h2 className={`text-sm font-semibold ${textMain}`}>{copy.supportHeading}</h2>
                <p className={`text-xs sm:text-sm ${textDim}`}>{copy.supportBody}</p>
                <a href={`mailto:${SUPPORT_EMAIL}`} className={`inline-block pt-1 text-xs font-mono hover:underline ${textFaint}`}>
                  {SUPPORT_EMAIL}
                </a>
              </div>
              <button
                type="button"
                onClick={() => openLegal("contact")}
                className={`h-10 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer ${primaryBtn}`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{copy.supportAction}</span>
              </button>
            </div>
          </section>
        )}

        {page === "dashboard" && isAuthenticated && (
          <section className="max-w-4xl mx-auto px-5 sm:px-8 py-14 sm:py-16 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div className="space-y-1.5">
                <h1 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${textMain}`}>
                  {copy.dashboard.title}
                </h1>
                <p className={`text-sm ${textDim}`}>{copy.dashboard.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={openWorkspace}
                className={`h-10 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer ${primaryBtn}`}
              >
                <span>{copy.nav.openWorkspace}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Account Profile Card */}
            <div className={`rounded-xl border p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${borderCol} ${surfaceBg}`}>
              <div className="flex items-center gap-4 min-w-0">
                <div
                  className={`w-12 h-12 rounded-full flex items-center justify-center font-display text-sm font-bold shrink-0 ${mutedBg} ${textMain} border ${borderCol}`}
                >
                  {getInitials(userName, userEmail)}
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className={`text-base font-semibold truncate flex items-center gap-2 ${textMain}`}>
                    <User className="w-4 h-4 shrink-0 opacity-60 hidden sm:block" />
                    <span className="truncate">{userName || "OTen User"}</span>
                  </div>
                  <div className={`text-xs font-mono truncate ${textDim}`}>{userEmail}</div>
                  <div className={`text-xs ${textFaint}`}>
                    {copy.dashboard.planLabel}:{" "}
                    <span className={textMain}>{userPlan === "pro" ? "OTen Pro" : "OTen Standard"}</span>
                  </div>
                </div>
              </div>
              {onLogout && (
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${secondaryBtn}`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{copy.nav.signOut}</span>
                </button>
              )}
            </div>

            {/* Real Activity Heatmap */}
            <div className="space-y-2.5">
              <h2 className={`text-sm font-semibold ${textMain}`}>{copy.dashboard.sessionsTitle}</h2>
              <SessionsHeatmap isAuthenticated={true} title="Sessions" weeksToShow={48} />
            </div>

            {/* Preferences */}
            <div className={`rounded-xl border divide-y overflow-hidden ${borderCol} ${surfaceBg} ${dividerCol}`}>
              <div className={`px-6 py-3.5 text-sm font-semibold ${mutedBg} ${textMain}`}>
                {copy.dashboard.preferencesTitle}
              </div>

              <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                <span className={`text-sm ${textMain}`}>{copy.dashboard.langLabel}</span>
                <div className="flex items-center gap-1.5">
                  {(["en", "ar", "fr"] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setSiteLang(code)}
                      className={`h-8 px-3 rounded-lg text-xs font-medium cursor-pointer ${
                        siteLang === code ? primaryBtn : secondaryBtn
                      }`}
                    >
                      {code === "en" ? "EN" : code === "ar" ? "العربية" : "FR"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="px-6 py-4 flex items-center justify-between gap-4">
                <span className={`text-sm ${textMain}`}>{copy.dashboard.themeLabel}</span>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className={`h-8 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${secondaryBtn}`}
                >
                  {isDark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  <span>{isDark ? "Noir" : "Light"}</span>
                </button>
              </div>

              <div className="px-6 py-4 flex items-center justify-between gap-4">
                <span className={`text-sm ${textMain}`}>{copy.dashboard.snowLabel}</span>
                <button
                  type="button"
                  onClick={onToggleSnow}
                  aria-pressed={snowEnabled}
                  className={`h-8 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    snowEnabled ? primaryBtn : secondaryBtn
                  }`}
                >
                  <Snowflake className="w-3.5 h-3.5" />
                  <span>{snowEnabled ? "On" : "Off"}</span>
                </button>
              </div>
            </div>

            {/* Security & Password Reset */}
            <div className={`rounded-xl border p-6 space-y-4 ${borderCol} ${surfaceBg}`}>
              <div className="flex items-center gap-2">
                <ShieldCheck className={`w-4 h-4 ${textDim}`} />
                <h2 className={`text-sm font-semibold ${textMain}`}>{copy.dashboard.securityTitle}</h2>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <span className={`text-xs font-mono ${textDim}`}>{userEmail}</span>
                <button
                  type="button"
                  disabled={resetBusy || !userEmail}
                  onClick={() => void handlePasswordReset()}
                  className={`h-9 px-4 rounded-lg text-xs font-medium disabled:opacity-50 cursor-pointer ${secondaryBtn}`}
                >
                  {resetBusy ? copy.dashboard.resetSending : copy.dashboard.resetPasswordBtn}
                </button>
              </div>
              {resetStatus && (
                <p className={`text-xs ${resetStatus.tone === "ok" ? textMain : "text-red-500"}`}>
                  {resetStatus.text}
                </p>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Quiet Classic Footer */}
      <footer className={`border-t ${borderCol}`}>
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <img
                src="/assets/oten-logo-transparent.png"
                alt="OTen AI"
                referrerPolicy="no-referrer"
                className={`w-5 h-5 object-contain ${isDark ? "" : "brightness-0"}`}
              />
              <span className={`font-display text-sm font-bold ${textMain}`}>OTen AI</span>
            </div>
            <p className={`leading-relaxed max-w-xs ${textDim}`}>{copy.footer.tagline}</p>
          </div>

          <div className="space-y-2.5">
            <div className={`font-semibold ${textMain}`}>{copy.footer.productCol}</div>
            <div className={`flex flex-col items-start gap-1.5 ${textDim}`}>
              <button type="button" onClick={() => navigate("product")} className="hover:underline cursor-pointer">
                {copy.nav.product}
              </button>
              <button type="button" onClick={() => navigate("pricing")} className="hover:underline cursor-pointer">
                {copy.nav.pricing}
              </button>
              <button type="button" onClick={() => navigate("faq")} className="hover:underline cursor-pointer">
                {copy.nav.faq}
              </button>
              <button type="button" onClick={openWorkspace} className="hover:underline cursor-pointer">
                {copy.nav.openWorkspace}
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className={`font-semibold ${textMain}`}>{copy.footer.communityCol}</div>
            <div className={`flex flex-col items-start gap-1.5 ${textDim}`}>
              <a
                href={DISCORD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:underline"
              >
                <span>Discord</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:underline font-mono">
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className={`font-semibold ${textMain}`}>{copy.footer.legalCol}</div>
            <div className={`flex flex-col items-start gap-1.5 ${textDim}`}>
              {LEGAL_PAGES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openLegal(item.id)}
                  className="hover:underline cursor-pointer"
                >
                  {item.shortLabel}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`border-t ${borderCol}`}>
          <div className={`max-w-6xl mx-auto px-5 sm:px-8 py-4 text-xs ${textFaint}`}>
            © {new Date().getFullYear()} {copy.footer.copyright}
          </div>
        </div>
      </footer>

      <LegalModal open={legalOpen} initialPage={legalPage} onClose={() => setLegalOpen(false)} />
    </div>
  );
}
