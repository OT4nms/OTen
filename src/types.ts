export type NavTab = "chat" | "otex" | "plans" | "settings";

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

export interface WorkspaceSnapshot {
  conversations: Conversation[];
  messages: ChatMessage[];
  workflows: Workflow[];
  games: GameProject[];
  settings: Partial<AppSettings>;
  savedAt?: string;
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

export interface OtexFilePatch {
  path: string;
  language: string;
  reason: string;
  content: string;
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

export interface OtexChatMessageMeta {
  action_type?: "chat" | "create_project" | "update_files" | "audit";
  project_name?: string;
  targeted_files?: string[];
  analyzed_files?: string[];
  created_project?: OtexProject;
  updated_files?: OtexFilePatch[];
  audit?: OtexAuditReport;
  error?: boolean;
}

export interface OtexChatMessage {
  id: number;
  project_id: number | null;
  role: "user" | "assistant";
  content: string;
  meta: OtexChatMessageMeta;
  created_at: string;
}

export interface OtexChatResponse {
  user_message: OtexChatMessage;
  assistant_message: OtexChatMessage;
  created_project?: OtexProject | null;
  created_files?: OtexProjectFile[];
}
