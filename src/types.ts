export type NavTab =
  | "home"
  | "chat"
  | "otex"
  | "projects"
  | "history"
  | "settings";

export type LanguageMode = "auto" | "arabic" | "english" | "spanish" | "russian";

export type ThemeId =
  | "charcoal"
  | "midnight"
  | "emerald"
  | "crimson"
  | "violet"
  | "amber"
  | "cyan"
  | "rose"
  | "cobalt"
  | "light";

export interface Conversation {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
}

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

export interface ToolCallRecord {
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface AttachmentMeta {
  id: number;
  filename: string;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  role: "user" | "assistant";
  content: string;
  language: string;
  tool_calls: ToolCallRecord[];
  attachments: AttachmentMeta[];
  timestamp: string;
}

export interface UploadedDocument {
  id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  content_preview: string;
  uploaded_at: string;
}

export interface WorkflowStep {
  type: "ai_prompt" | "delay";
  params: Record<string, unknown>;
}

export interface Workflow {
  id: number;
  name: string;
  description: string;
  steps: WorkflowStep[];
  created_at: string;
  last_run_at: string | null;
}

export interface WorkflowRunStepResult {
  step: number;
  type: string;
  success: boolean;
  output: unknown;
}

export interface ModelOption {
  id: string;
  label: string;
}

export type ThinkingMode = "auto" | "minimal" | "low" | "medium" | "high";

export interface AppSettings {
  ai_model: string;
  thinking_level?: ThinkingMode;
  default_language: LanguageMode;
  tts_enabled: boolean;
  theme?: ThemeId;
}

export interface AuditLogEntry {
  id: number;
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  status: string;
  details: string;
}

export type GameScale = "character_3d" | "3d_big" | "2d_arcade";

export interface GameProject {
  id: number;
  title: string;
  genre: string;
  description: string;
  controls: string;
  html_code?: string;
  created_at: string;
}

export type CookieConsentChoice = "essential" | "all";
export type CookieConsentStatus = "unset" | CookieConsentChoice;

export interface CookieConsentState {
  status: CookieConsentStatus;
  updated_at: string | null;
}

export interface WorkspaceSnapshot {
  conversations: Conversation[];
  messages: ChatMessage[];
  workflows: Workflow[];
  games: GameProject[];
  settings: Partial<AppSettings>;
  savedAt?: string;
  has_deleted_history?: boolean;
  workspace_cleared_at?: string | null;
  deleted_conversation_ids?: number[];
}

export interface WorkspaceRestoreResult {
  restored: boolean;
  reason?: string;
  conversations_count?: number;
  messages_count?: number;
  workflows_count?: number;
  games_count?: number;
}

export type UserPlan = "free" | "pro";

export interface QuotaState {
  plan: UserPlan;
  game_studio_unlocked?: boolean;
  otex_code_unlocked?: boolean;
  daily_limit: number;
  daily_used: number;
  tokens_used: number;
  tokens_limit: number;
  images_used: number;
  images_limit: number;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: string;
  plan?: UserPlan;
  game_studio_unlocked?: boolean;
  otex_code_unlocked?: boolean;
  created_at: string;
}

export interface UserProfile {
  id: number;
  username: string;
  email: string;
  role: "user" | "admin";
  plan: UserPlan;
  otex_code_unlocked: boolean;
  game_studio_unlocked: boolean;
  auth_provider: string;
  has_firebase_auth: boolean;
  created_at: string;
  firebase_created_at: string | null;
}

export interface ConnectedAppSummary {
  provider: "github" | "canva" | "spotify";
  name: string;
  configured: boolean;
  connected: boolean;
  account_label: string | null;
  scope: string | null;
  updated_at: string | null;
  revocation_supported: boolean;
}

export interface ProfileResponse {
  profile: UserProfile;
  connected_apps: ConnectedAppSummary[];
}

export type PricingCurrency = "USD" | "EUR" | "MAD";
export type BillingCycle = "monthly" | "yearly";
export type BillingProduct = "pro" | "game_studio" | "otex_code";

export interface PlanSpec {
  label: string;
  messages: number;
  images: number;
  tokens: number;
  maxPromptChars: number;
  maxDocChars: number;
  historyLimit: number;
}

export interface PricingConfig {
  currency: PricingCurrency;
  price_monthly: number;
  price_yearly: number;
  payment_link: string;
  game_studio_price_monthly: number;
  game_studio_payment_link: string;
  billing_note: string;
  stripe_enabled?: boolean;
  paypal_enabled?: boolean;
  lemonsqueezy_webhook_enabled?: boolean;
  auto_unlock_enabled?: boolean;
  plans: {
    free: PlanSpec;
    pro: PlanSpec;
  };
}

export interface UpgradeRequestRecord {
  id: number;
  user_id: number;
  product?: BillingProduct;
  billing_cycle: BillingCycle;
  note: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string;
  created_at: string;
  resolved_at: string | null;
  user_name?: string;
  user_email?: string;
  user_plan?: UserPlan;
  game_studio_unlocked?: number | boolean;
}

export interface SupportMessageRecord {
  id: number;
  user_id: number | null;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: "open" | "resolved";
  created_at: string;
  resolved_at: string | null;
}

export interface AuthSessionState extends QuotaState {
  user: AuthUser | null;
  has_users?: boolean;
  session_expires_at?: string;
  cookie_consent?: CookieConsentState;
}

export interface AdminConsoleAuthStatus {
  configured: boolean;
  env_managed: boolean;
  unlocked: boolean;
  admin_name: string | null;
  configured_admin_name?: string | null;
}

export interface AdminOverview {
  total_users: number;
  pro_users?: number;
  active_users: number;
  banned_users: number;
  total_conversations: number;
  total_messages: number;
  today_requests: number;
  today_tokens?: number;
  today_images?: number;
  total_games: number;
  daily_limit: number;
}

export interface CloudRegisteredAccount {
  accountKey: string;
  name: string;
  email: string;
  authProvider: "email" | "google" | "github" | "discord";
  authProviderId: string;
  passwordHash: string;
  role: "user" | "admin";
  plan: UserPlan;
  gameStudioUnlocked: boolean;
  emailVerified: boolean;
  isBanned: boolean;
  bannedReason: string;
  createdAt: string;
}

export interface AdminUserRecord {
  id: number;
  name: string;
  email: string;
  role: string;
  firebase_uid?: string | null;
  auth_provider?: "email" | "google" | "github" | "discord" | string;
  auth_provider_id?: string;
  plan: UserPlan;
  game_studio_unlocked?: number | boolean;
  otex_code_unlocked?: number | boolean;
  email_verified: number;
  is_banned: number;
  banned_reason: string;
  banned_at: string | null;
  last_active_at: string | null;
  created_at: string;
  today_used: number;
  today_limit?: number;
  today_tokens?: number;
  today_tokens_limit?: number;
  today_images?: number;
  today_images_limit?: number;
  conversations_count: number;
  messages_count: number;
  games_count: number;
}

export interface AdminConversationSummary {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface AdminUserMessage {
  id: number;
  conversation_id: number;
  role: string;
  content: string;
  language: string;
  timestamp: string;
}

export interface AdminActivityEntry {
  id: number;
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  status: string;
  details: string;
  user_name?: string | null;
  user_email?: string | null;
}

export interface AdminUserDetails {
  user: {
    id: number;
    name: string;
    email: string;
    role: string;
    firebase_uid?: string;
    auth_provider?: "email" | "google" | "github" | "discord" | string;
    auth_provider_id?: string;
    plan?: UserPlan;
    game_studio_unlocked?: number | boolean;
    otex_code_unlocked?: number | boolean;
    email_verified: number;
    is_banned: number;
    banned_reason: string;
    banned_at: string | null;
    last_active_at: string | null;
    created_at: string;
  };
  conversations: AdminConversationSummary[];
  activity_logs: AdminActivityEntry[];
  daily_usage: Array<{ day: string; count: number; tokens_used?: number; images_used?: number }>;
}

export type OtexStack = "web" | "fullstack" | "api" | "python" | "security" | "cli" | "custom";
export type OtexAssistAction = "custom" | "refactor" | "fix" | "tests" | "explain";
export type OtexSeverity = "critical" | "high" | "medium" | "low" | "info";
export type OtexIntelligenceMode = "low" | "medium" | "high" | "ultra";
export type OtexDocFormat = "pdf" | "docx" | "xlsx" | "pptx" | "csv" | "md" | "txt" | "zip";

export interface OtexModeConfig {
  mode: OtexIntelligenceMode;
  label: string;
  thinking: "minimal" | "low" | "medium" | "high";
  preferredModel: string;
  contextChars: number;
  maxFiles: number;
  maxSteps: number;
  timeoutMs: number;
  verifyPass: boolean;
  description: string;
}

export interface OtexModelOption {
  id: string;
  label: string;
  tier: string;
  available: boolean;
  note: string;
}

export interface OtexStatus {
  unlocked: boolean;
  is_admin: boolean;
  plan: UserPlan;
  ai_online: boolean;
  project_count: number;
}

export interface OtexProject {
  id: number;
  name: string;
  description: string;
  stack: OtexStack | string;
  is_pinned?: number | boolean;
  last_opened_at?: string;
  local_path?: string;
  source_type?: string;
  created_at: string;
  updated_at: string;
  file_count?: number;
  total_bytes?: number;
}

export interface OtexProjectFile {
  id: number;
  project_id: number;
  path: string;
  language: string;
  content: string;
  size_bytes: number;
  updated_at: string;
}

export interface OtexFileSnapshot {
  id: number;
  project_id: number;
  file_path: string;
  reason: string;
  size_bytes: number;
  created_at: string;
}

export interface OtexStaticIssue {
  severity: "warning" | "info" | "error";
  file: string;
  line: number;
  code: string;
  message: string;
}

export interface OtexProjectIntelligence {
  project_type: string;
  primary_language: string;
  languages: Array<{ language: string; files: number; bytes: number; percentage: number }>;
  frameworks: string[];
  package_manager: string;
  build_system: string;
  entry_points: string[];
  architecture: {
    has_frontend: boolean;
    has_backend: boolean;
    has_database: boolean;
    has_auth: boolean;
    has_api: boolean;
    has_tests: boolean;
    has_docs: boolean;
    has_assets: boolean;
    has_env: boolean;
  };
  dependencies: string[];
  dev_dependencies: string[];
  scripts: Record<string, string>;
  api_routes: Array<{ method: string; path: string; file: string }>;
  env_vars: string[];
  assets: string[];
  docs: string[];
  tests: string[];
  config_files: string[];
  module_graph: Array<{ from: string; to: string }>;
  static_issues: OtexStaticIssue[];
  summary_text: string;
  total_files: number;
  total_lines: number;
  total_bytes: number;
  previewable_web: boolean;
  preview_entry: string | null;
}

export interface OtexFilePatch {
  path: string;
  language: string;
  reason: string;
  content: string;
  previous_content?: string;
  applied?: boolean;
}

export interface OtexProposedCommand {
  command: string;
  reason: string;
  allowed: boolean;
  requires_approval: boolean;
}

export interface OtexAgentStep {
  phase: string;
  label: string;
  detail: string;
  status: "done" | "info" | "warning";
}

export interface OtexTemplateSummary {
  id: string;
  title: string;
  category: "website" | "dashboard" | "api" | "game" | "docs";
  stack: OtexStack;
  description: string;
  tags: string[];
  file_count: number;
  file_paths: string[];
}

export interface OtexGeneratedDoc {
  id: number;
  project_id: number | null;
  title: string;
  filename: string;
  format: OtexDocFormat;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface OtexBinaryInspection {
  filename: string;
  size_bytes: number;
  format: string;
  architecture: string;
  subsystem: string;
  signature_status: string;
  timestamp_utc: string | null;
  sections: string[];
  printable_hints: string[];
  capabilities_note: string;
}

export interface OtexSystemTools {
  platform: string;
  arch: string;
  node: string | null;
  npm: string | null;
  python: string | null;
  git: string | null;
  tsc: boolean;
  sandbox_mode: "isolated_workspace";
}

export interface OtexCommandRun {
  id: number;
  project_id: number;
  command: string;
  stdout: string;
  stderr: string;
  exit_code: number | null;
  duration_ms: number;
  status: "running" | "completed" | "failed" | "timeout" | "stopped";
  created_at: string;
}

export interface OtexAssistResult {
  summary: string;
  explanation: string;
  updated_files: OtexFilePatch[];
  analyzed_files: string[];
}

export interface OtexAuditFinding {
  id: string;
  severity: OtexSeverity;
  title: string;
  cwe: string;
  owasp: string;
  file_path: string;
  line_hint: string;
  description: string;
  exploit_scenario: string;
  remediation: string;
  patched_code: string;
}

export interface OtexAuditReport {
  risk_score: number;
  overall_rating: string;
  summary: string;
  scanned_files: string[];
  findings: OtexAuditFinding[];
  scanned_at: string;
}

export interface OtexSkill {
  id: number;
  slug: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  keywords: string[];
  source: "builtin" | "custom" | "imported";
  is_enabled: boolean;
  is_installed: boolean;
  validation_warnings: string[];
  version: string;
  char_count: number;
  skill_md?: string;
  created_at: string;
  updated_at: string;
}

export interface OtexLoadedSkillInfo {
  slug: string;
  name: string;
  category: string;
  source: "builtin" | "custom" | "imported";
  reason: string;
  load_level: "summary" | "full";
  score: number;
  chars_used: number;
}

export interface OtexSkillWarningResponse {
  warning_required: true;
  warnings: string[];
  has_executable_scripts: boolean;
  bundled_scripts?: string[];
  skill_md?: string;
}

export interface OtexExportPreview {
  projectName: string;
  slug: string;
  rootFolder: string;
  includedFiles: Array<{ path: string; sizeBytes: number; autoGenerated?: boolean }>;
  excludedFiles: Array<{ path: string; reason: string }>;
  secretWarningFiles: string[];
  totalBytes: number;
  hasManifest: boolean;
  hasReadme: boolean;
  hasGitignore: boolean;
}

export interface OtexWorkspaceAction {
  id: string;
  type: "delete_project" | "choose_delete_or_clear" | "clear_chat";
  project_id: number | null;
  project_name: string;
  file_count: number;
  status: "pending" | "completed_deleted_project" | "completed_cleared_files" | "completed_cleared_chat" | "cancelled";
}

export interface OtexChatMessageMeta {
  action_type?: "chat" | "create_project" | "update_files" | "audit";
  intelligence_mode?: OtexIntelligenceMode;
  model_used?: string;
  fallback_from?: string;
  build_run_id?: number;
  loaded_skills?: OtexLoadedSkillInfo[];
  plan?: string[];
  steps?: OtexAgentStep[];
  proposed_commands?: OtexProposedCommand[];
  verification_issues?: OtexStaticIssue[];
  project_name?: string;
  targeted_files?: string[];
  analyzed_files?: string[];
  created_project?: OtexProject;
  updated_files?: OtexFilePatch[];
  audit?: OtexAuditReport;
  workspace_action?: OtexWorkspaceAction;
  plugin_actions?: PluginActionCard[];
  error?: boolean;
}

export interface OtexConversation {
  id: number;
  project_id: number | null;
  project_name: string | null;
  title: string;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface OtexChatMessage {
  id: number;
  conversation_id?: number | null;
  project_id: number | null;
  role: "user" | "assistant";
  content: string;
  meta: OtexChatMessageMeta;
  created_at: string;
}

export interface OtexChatResponse {
  user_message: OtexChatMessage;
  assistant_message: OtexChatMessage;
  conversation?: OtexConversation | null;
  created_project?: OtexProject | null;
  created_files?: OtexProjectFile[];
  updated_project_files?: OtexProjectFile[] | null;
  build_run_id?: number;
}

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
  style: OtexVisualStyle;
  motion: OtexMotionLevel;
  accent: OtexAccentPreset;
  fonts: OtexFontPreset;
  include_images: boolean;
  dark_mode_toggle: boolean;
  multilingual: boolean;
  interactive_forms: boolean;
  filters_search: boolean;
  charts_metrics: boolean;
}

export interface SeasonDayEntry {
  date: string;
  chat: number;
  code: number;
  usage: number;
  total: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface SeasonStats {
  total_actions: number;
  total_chat: number;
  total_code: number;
  active_days: number;
  current_streak: number;
  longest_streak: number;
  days: SeasonDayEntry[];
}

export type HealthComponentStatus = "healthy" | "degraded" | "unhealthy" | "unconfigured" | "unreachable";

export type ErrorSeverity = "critical" | "error" | "warning";
export type ErrorSource = "backend" | "frontend" | "ai" | "worker";

export interface ErrorEventRecord {
  id: number;
  fingerprint: string;
  severity: ErrorSeverity;
  source: ErrorSource;
  component: string;
  message: string;
  stack: string;
  route: string;
  method: string;
  status_code: number | null;
  last_request_id: string;
  occurrence_count: number;
  is_resolved: number;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at: string | null;
}

export interface ErrorMonitoringSummary {
  open_count: number;
  total_events: number;
  recurring_count: number;
  critical_open_count: number;
  last_24h_count: number;
}

export interface SystemHealthReport {
  checked_at: string;
  overall_status: "healthy" | "degraded" | "unhealthy";
  backend: {
    status: HealthComponentStatus;
    uptime_seconds: number;
    node_version: string;
    memory_rss_mb: number;
    heap_used_mb: number;
    heap_total_mb: number;
    api_metrics: {
      total_requests_since_boot: number;
      total_5xx_since_boot: number;
      window_sample_size: number;
      window_errors_5xx: number;
      window_errors_4xx: number;
      avg_latency_ms: number;
      p95_latency_ms: number;
      last_5xx_at: string | null;
    };
  };
  database: {
    status: HealthComponentStatus;
    latency_ms: number;
    journal_mode: string;
    db_size_mb: number;
    counts: {
      users: number;
      conversations: number;
      messages: number;
      otex_projects: number;
      otex_files: number;
      otex_build_runs: number;
      error_events: number;
    };
  };
  firebase: {
    status: HealthComponentStatus;
    configured: boolean;
    project_id: string | null;
    database_id: string | null;
    latency_ms: number | null;
    detail: string;
  };
  ai: {
    status: HealthComponentStatus;
    key_configured: boolean;
    key_source: string;
    default_model: string;
    models: Array<{
      id: string;
      status: "ready" | "cooldown" | "unconfigured";
      cooldown_remaining_sec: number;
      cooldown_reason: string | null;
    }>;
    live_probe: {
      executed: boolean;
      ok: boolean | null;
      latency_ms: number | null;
      model: string | null;
      error: string | null;
    };
    ollama: {
      base_url: string;
      reachable: boolean;
      models_count: number;
      latency_ms: number | null;
      detail: string;
    };
  };
  plugins: {
    providers: Array<{
      id: string;
      label: string;
      configured: boolean;
      connected_users: number;
      status: "configured" | "active" | "unconfigured";
    }>;
  };
  workers: {
    status: HealthComponentStatus;
    active_terminal_processes: number;
    sandbox_files: number;
    sandbox_mb: number;
    inflight_otex_requests: number;
    cached_otex_responses: number;
    active_build_runs: number;
    failed_resumable_builds: number;
    background_timers_active: number;
  };
  errors: ErrorMonitoringSummary;
  history: Array<{
    id: number;
    checked_at: string;
    overall_status: string;
    api_p95_ms: number;
    db_latency_ms: number;
    ai_status: string;
    db_status: string;
    firebase_status: string;
    open_errors: number;
  }>;
}

