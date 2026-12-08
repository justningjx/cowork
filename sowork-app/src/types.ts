// Sowork 本地数据模型。所有数据只存在本设备，不上传任何服务器。

export type MessageRole = "user" | "assistant" | "system";

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: number;
  /** 模型调用失败时的错误信息 */
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  botId: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

export interface Bot {
  id: string;
  name: string;
  /** 系统提示词：定义这个 Bot 的角色与能力 */
  instructions: string;
  /** 对外暴露的工具开关 */
  tools: ToolFlags;
  createdAt: number;
}

export interface ToolFlags {
  webSearch: boolean;
  memory: boolean;
  shell: boolean;
  files: boolean;
}

export interface Skill {
  id: string;
  name: string;
  /** 以 / 触发的斜杠指令，例如 /report */
  command: string;
  /** 展开后的提示词模板 */
  prompt: string;
  createdAt: number;
}

export interface MemoryItem {
  id: string;
  key: string;
  value: string;
  createdAt: number;
}

export type RoutineSchedule =
  | { kind: "daily"; hour: number; minute: number }
  | { kind: "interval"; minutes: number };

export interface Routine {
  id: string;
  name: string;
  prompt: string;
  botId: string;
  schedule: RoutineSchedule;
  enabled: boolean;
  lastRunAt?: number;
  createdAt: number;
}

export interface AuditEntry {
  id: string;
  at: number;
  action: string;
  detail: string;
  decision: "allowed" | "denied";
}

export interface Rule {
  id: string;
  /** 要匹配的工具名，例如 shell、webSearch */
  tool: string;
  action: "allow" | "deny";
  createdAt: number;
}

export interface ModelConfig {
  /** OpenAI 兼容的 API 地址，例如 https://api.openai.com/v1 */
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
}

export interface AppSettings {
  model: ModelConfig;
  /** 是否启用本地审批：工具调用前需要用户确认 */
  approvalRequired: boolean;
  nickname: string;
}

export interface AppState {
  bots: Bot[];
  conversations: Conversation[];
  skills: Skill[];
  memory: MemoryItem[];
  routines: Routine[];
  rules: Rule[];
  audit: AuditEntry[];
  settings: AppSettings;
}
