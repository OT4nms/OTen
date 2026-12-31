import type { LanguageMode, NavTab } from "../types";

export interface LanguageOption {
  value: LanguageMode;
  label: string;
  speechLang: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { value: "auto", label: "Auto (Multi-Language)", speechLang: "en-US" },
  { value: "arabic", label: "العربية (Arabic)", speechLang: "ar-SA" },
  { value: "english", label: "English", speechLang: "en-US" },
  { value: "spanish", label: "Español (Spanish)", speechLang: "es-ES" },
  { value: "russian", label: "Русский (Russian)", speechLang: "ru-RU" },
];

export interface UiCopy {
  nav: Record<NavTab, string>;
  brandSubtitle: string;
  aiOnline: string;
  aiOffline: string;
  aiReady: string;
  serverSetupNeeded: string;
  chat: {
    conversations: string;
    newChat: string;
    language: string;
    voiceOn: string;
    voiceOff: string;
    clearHistory: string;
    readyTitle: string;
    readySubtitle: string;
    placeholder: string;
    send: string;
    thinking: string;
    retry: string;
    you: string;
    toolsExecuted: string;
    uploadOrAttach: string;
    uploadFromDevice: string;
    uploading: string;
    playInStudio: string;
  };
  settings: {
    title: string;
    subtitle: string;
    modelLabel: string;
    defaultLanguageLabel: string;
    ttsLabel: string;
    saveSettings: string;
    saving: string;
    savedFeedback: string;
    apiKeyTitle: string;
    backupTitle: string;
    backupSubtitle: string;
    saveSnapshotNow: string;
    downloadBackup: string;
    restoreBackup: string;
    auditTitle: string;
    show: string;
    hide: string;
    refresh: string;
    clear: string;
  };
  audit: {
    subtitle: string;
    empty: string;
  };
  games: {
    builderTitle: string;
    big3d: string;
    buildBig3d: string;
    build2d: string;
    savedGames: string;
    emptyTitle: string;
    restart: string;
    fullscreen: string;
    source: string;
    playView: string;
    downloadHtml: string;
    expandPlaceholder: string;
    expandBtn: string;
  };
}

const EN_COPY: UiCopy = {
  nav: {
    chat: "Chat",
    otex: "OTEX Code",
    vault: "Private Vault",
    plans: "Pricing",
    plugins: "Plugins",
    profile: "Profile",
    settings: "Settings",
  },
  brandSubtitle: "AI Workspace",
  aiOnline: "Online",
  aiOffline: "Offline",
  aiReady: "OTen AI Ready",
  serverSetupNeeded: "Server Setup Needed",
  chat: {
    conversations: "Conversations",
    newChat: "New",
    language: "Language",
    voiceOn: "Voice On",
    voiceOff: "Voice Off",
    clearHistory: "Clear History",
    readyTitle: "Ready when you are.",
    readySubtitle:
      "Communicate in Arabic, English, French, Spanish, or Russian for coding, cybersecurity, and problem solving.",
    placeholder: "Message to OTen",
    send: "Send",
    thinking: "Thinking...",
    retry: "Retry",
    you: "You",
    toolsExecuted: "Tools executed",
    uploadOrAttach: "Attach a file to discuss in chat",
    uploadFromDevice: "Upload File",
    uploading: "Uploading...",
    playInStudio: "Play in Game Studio",
  },
  settings: {
    title: "Settings",
    subtitle: "Configure your default language, OTen AI model, voice preferences, and workspace backups.",
    modelLabel: "OTen AI Model",
    defaultLanguageLabel: "Default Language",
    ttsLabel: "Enable spoken responses by default",
    saveSettings: "Save Settings",
    saving: "Saving...",
    savedFeedback: "Settings saved.",
    apiKeyTitle: "Server AI Engine Status",
    backupTitle: "Workspace Auto-Save & Backup",
    backupSubtitle:
      "Conversations, OTEX Code projects, and preferences auto-sync to your browser and restore automatically after restarts.",
    saveSnapshotNow: "Save Snapshot Now",
    downloadBackup: "Download Backup (.json)",
    restoreBackup: "Restore Backup (.json)",
    auditTitle: "Activity & Audit Log",
    show: "Show",
    hide: "Hide",
    refresh: "Refresh",
    clear: "Clear",
  },
  audit: {
    subtitle: "Optional log of recent server actions and tool executions (hidden by default).",
    empty: "No audit entries recorded yet.",
  },
  games: {
    builderTitle: "Game Builder",
    big3d: "Big 3D",
    buildBig3d: "Build Big 3D Game",
    build2d: "Generate 2D Game",
    savedGames: "Saved Games",
    emptyTitle: "Select or build a Big 3D Game",
    restart: "Restart",
    fullscreen: "Fullscreen",
    source: "Source",
    playView: "Play View",
    downloadHtml: "Download .html",
    expandPlaceholder: "Expand this game... (new level, boss, weapons, or map)",
    expandBtn: "Expand / Upgrade",
  },
};

const ARABIC_COPY: UiCopy = {
  nav: {
    chat: "المحادثة",
    otex: "OTEX Code",
    vault: "الخزنة الخاصة",
    plans: "الأسعار و Pro",
    plugins: "الإضافات",
    profile: "الملف الشخصي",
    settings: "الإعدادات",
  },
  brandSubtitle: "وكيل ذكاء اصطناعي",
  aiOnline: "متصل",
  aiOffline: "غير متصل",
  aiReady: "OTen جاهز",
  serverSetupNeeded: "إعداد الخادم مطلوب",
  chat: {
    conversations: "المحادثات",
    newChat: "جديد",
    language: "اللغة",
    voiceOn: "الصوت مفعّل",
    voiceOff: "الصوت متوقف",
    clearHistory: "مسح السجل",
    readyTitle: "جاهز للبدء عندما تكون مستعداً.",
    readySubtitle: "تواصل مع OTen بالعربية أو الإنجليزية أو الفرنسية أو الإسبانية أو الروسية للبرمجة والأمن السيبراني.",
    placeholder: "اكتب رسالتك إلى OTen بالعربية أو الإنجليزية أو الفرنسية أو الإسبانية أو الروسية...",
    send: "إرسال",
    thinking: "جارٍ التفكير...",
    retry: "إعادة المحاولة",
    you: "أنت",
    toolsExecuted: "الأدوات المنفذة",
    uploadOrAttach: "أرفق ملفاً لمناقشته في المحادثة",
    uploadFromDevice: "رفع ملف",
    uploading: "جارٍ الرفع...",
    playInStudio: "العب في الاستوديو",
  },
  settings: {
    title: "الإعدادات",
    subtitle: "تخصيص اللغة الافتراضية، نموذج OTen AI، الصوت، والنسخ الاحتياطي.",
    modelLabel: "نموذج OTen AI",
    defaultLanguageLabel: "اللغة الافتراضية",
    ttsLabel: "تفعيل الردود الصوتية تلقائياً",
    saveSettings: "حفظ الإعدادات",
    saving: "جارٍ الحفظ...",
    savedFeedback: "تم حفظ الإعدادات.",
    apiKeyTitle: "حالة محرك OTen AI",
    backupTitle: "الحفظ التلقائي والنسخ الاحتياطي",
    backupSubtitle: "تُحفظ المحادثات ومشاريع OTEX Code والتفضيلات تلقائياً في المتصفح وتُستعاد عند إعادة التشغيل.",
    saveSnapshotNow: "حفظ لقطة الآن",
    downloadBackup: "تنزيل النسخة (.json)",
    restoreBackup: "استعادة النسخة (.json)",
    auditTitle: "سجل النشاط والأمان (Audit Log)",
    show: "إظهار",
    hide: "إخفاء",
    refresh: "تحديث",
    clear: "مسح",
  },
  audit: {
    subtitle: "سجل العمليات والأدوات المنفذة على الخادم (مخفي افتراضياً).",
    empty: "لا توجد سجلات مسجلة بعد.",
  },
  games: {
    builderTitle: "منشئ الألعاب",
    big3d: "3D كبير",
    buildBig3d: "بناء لعبة 3D كبيرة",
    build2d: "إنشاء لعبة 2D",
    savedGames: "الألعاب المحفوظة",
    emptyTitle: "اختر أو أنشئ لعبة 3D كبيرة",
    restart: "إعادة التشغيل",
    fullscreen: "ملء الشاشة",
    source: "المصدر",
    playView: "وضع اللعب",
    downloadHtml: "تنزيل .html",
    expandPlaceholder: "طوّر هذه اللعبة... (مستويات جديدة، زعماء، قدرات...)",
    expandBtn: "تطوير / ترقية",
  },
};

const SPANISH_COPY: UiCopy = {
  nav: {
    chat: "Chat",
    otex: "OTEX Code",
    vault: "Bóveda Privada",
    plans: "Precios",
    plugins: "Plugins",
    profile: "Perfil",
    settings: "Ajustes",
  },
  brandSubtitle: "Agente Web IA",
  aiOnline: "En línea",
  aiOffline: "Desconectado",
  aiReady: "OTen Listo",
  serverSetupNeeded: "Falta Config. Servidor",
  chat: {
    conversations: "Conversaciones",
    newChat: "Nuevo",
    language: "Idioma",
    voiceOn: "Voz Activa",
    voiceOff: "Voz Apagada",
    clearHistory: "Limpiar",
    readyTitle: "Listo cuando tú quieras.",
    readySubtitle: "Comunícate con OTen en español, inglés, francés, árabe o ruso para programación y ciberseguridad.",
    placeholder: "Escribe a OTen en español, inglés, francés, árabe o ruso...",
    send: "Enviar",
    thinking: "Pensando...",
    retry: "Reintentar",
    you: "Tú",
    toolsExecuted: "Herramientas ejecutadas",
    uploadOrAttach: "Adjunta un archivo en el chat",
    uploadFromDevice: "Subir Archivo",
    uploading: "Subiendo...",
    playInStudio: "Jugar en Estudio 3D",
  },
  settings: {
    title: "Ajustes",
    subtitle: "Configura el idioma predeterminado, modelo OTen AI, voz y copias de seguridad.",
    modelLabel: "Modelo OTen AI",
    defaultLanguageLabel: "Idioma Predeterminado",
    ttsLabel: "Activar respuestas de voz por defecto",
    saveSettings: "Guardar Ajustes",
    saving: "Guardando...",
    savedFeedback: "Ajustes guardados.",
    apiKeyTitle: "Estado del Motor IA",
    backupTitle: "Autoguardado y Respaldo",
    backupSubtitle:
      "Las conversaciones, proyectos de OTEX Code y preferencias se sincronizan con tu navegador y se restauran automáticamente.",
    saveSnapshotNow: "Guardar Copia",
    downloadBackup: "Descargar (.json)",
    restoreBackup: "Restaurar (.json)",
    auditTitle: "Registro de Auditoría y Seguridad",
    show: "Mostrar",
    hide: "Ocultar",
    refresh: "Actualizar",
    clear: "Limpiar",
  },
  audit: {
    subtitle: "Registro de eventos de seguridad y herramientas en el servidor (oculto por defecto).",
    empty: "Aún no hay registros de auditoría.",
  },
  games: {
    builderTitle: "Creador de Juegos",
    big3d: "3D Grande",
    buildBig3d: "Crear Juego 3D Grande",
    build2d: "Crear Juego 2D",
    savedGames: "Juegos Guardados",
    emptyTitle: "Elige o crea un Juego 3D Grande",
    restart: "Reiniciar",
    fullscreen: "Pantalla Completa",
    source: "Código",
    playView: "Jugar",
    downloadHtml: "Descargar .html",
    expandPlaceholder: "Expande este juego... (nuevo nivel, jefe, armas o mapa)",
    expandBtn: "Expandir / Mejorar",
  },
};

const RUSSIAN_COPY: UiCopy = {
  nav: {
    chat: "Чат",
    otex: "OTEX Code",
    vault: "Приватный сейф",
    plans: "Тарифы",
    plugins: "Плагины",
    profile: "Профиль",
    settings: "Настройки",
  },
  brandSubtitle: "Веб ИИ-Агент",
  aiOnline: "Онлайн",
  aiOffline: "Офлайн",
  aiReady: "OTen Готов",
  serverSetupNeeded: "Нужна настройка сервера",
  chat: {
    conversations: "Диалоги",
    newChat: "Новый",
    language: "Язык",
    voiceOn: "Голос Вкл",
    voiceOff: "Голос Выкл",
    clearHistory: "Очистить",
    readyTitle: "Готов к работе.",
    readySubtitle:
      "Общайтесь с OTen на русском, английском, французском, испанском или арабском для программирования и кибербезопасности.",
    placeholder: "Сообщение для OTen на русском, английском, испанском или арабском...",
    send: "Отправить",
    thinking: "Думаю...",
    retry: "Повторить",
    you: "Вы",
    toolsExecuted: "Выполнено инструментов",
    uploadOrAttach: "Прикрепить файл в чат",
    uploadFromDevice: "Загрузить файл",
    uploading: "Загрузка...",
    playInStudio: "Играть в 3D Студии",
  },
  settings: {
    title: "Настройки",
    subtitle: "Настройка языка по умолчанию, модели OTen AI, голоса и резервных копий.",
    modelLabel: "Модель OTen AI",
    defaultLanguageLabel: "Язык по умолчанию",
    ttsLabel: "Включить голосовые ответы по умолчанию",
    saveSettings: "Сохранить",
    saving: "Сохранение...",
    savedFeedback: "Настройки сохранены.",
    apiKeyTitle: "Статус серверного ИИ",
    backupTitle: "Автосохранение и Копии",
    backupSubtitle:
      "Диалоги, проекты OTEX Code и настройки синхронизируются с браузером и автоматически восстанавливаются после перезапуска.",
    saveSnapshotNow: "Сохранить сейчас",
    downloadBackup: "Скачать (.json)",
    restoreBackup: "Восстановить (.json)",
    auditTitle: "Журнал безопасности и действий",
    show: "Показать",
    hide: "Скрыть",
    refresh: "Обновить",
    clear: "Очистить",
  },
  audit: {
    subtitle: "Журнал безопасности и вызовов на сервере (скрыт по умолчанию).",
    empty: "Записи аудита пока отсутствуют.",
  },
  games: {
    builderTitle: "Конструктор Игр",
    big3d: "Большое 3D",
    buildBig3d: "Создать 3D Игру",
    build2d: "Создать 2D Игру",
    savedGames: "Сохранённые Игры",
    emptyTitle: "Выберите или создайте 3D-игру",
    restart: "Перезапуск",
    fullscreen: "На весь экран",
    source: "Код",
    playView: "Играть",
    downloadHtml: "Скачать .html",
    expandPlaceholder: "Расширьте игру... (новый уровень, босс, оружие, карта)",
    expandBtn: "Улучшить игру",
  },
};

export function getUiCopy(lang: LanguageMode | string | undefined): UiCopy {
  switch (lang) {
    case "arabic":
      return ARABIC_COPY;
    case "spanish":
      return SPANISH_COPY;
    case "russian":
      return RUSSIAN_COPY;
    case "english":
    case "auto":
    default:
      return EN_COPY;
  }
}

export function isRtlLanguage(lang: LanguageMode | string | undefined): boolean {
  return lang === "arabic";
}
