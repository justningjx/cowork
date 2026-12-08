import { Preferences } from "@capacitor/preferences";
import type {
  AppState,
  Bot,
  Conversation,
  Message,
  Skill,
  MemoryItem,
  Routine,
  Rule,
  AuditEntry,
  ModelConfig,
} from "./types";

const KEY = "sowork.state.v1";

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

const defaultModel: ModelConfig = {
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  temperature: 0.7,
  maxTokens: 2048,
};

function defaultBot(name: string, instructions: string): Bot {
  return {
    id: uid(),
    name,
    instructions,
    tools: { webSearch: true, memory: true, shell: false, files: true },
    createdAt: Date.now(),
  };
}

export function initialState(): AppState {
  const general = defaultBot(
    "通用助手",
    "你是一个专业、简洁的 AI 同事。用中文回答，除非用户使用其他语言。回答要直接、有条理，不编造事实。",
  );
  return {
    bots: [general],
    conversations: [],
    skills: [
      {
        id: uid(),
        name: "周报",
        command: "/report",
        prompt: "请根据以下内容整理一份结构化周报，包含：完成事项、进行中、风险与阻塞、下周计划。内容：",
        createdAt: Date.now(),
      },
      {
        id: uid(),
        name: "总结",
        command: "/summary",
        prompt: "请把下面的内容总结为要点，保留关键数字和结论。内容：",
        createdAt: Date.now(),
      },
    ],
    memory: [],
    routines: [],
    rules: [],
    audit: [],
    settings: {
      model: defaultModel,
      approvalRequired: true,
      nickname: "我",
    },
  };
}

let cache: AppState | null = null;

export async function loadState(): Promise<AppState> {
  if (cache) return cache;
  try {
    const { value } = await Preferences.get({ key: KEY });
    if (value) {
      const parsed = JSON.parse(value) as AppState;
      // 补齐新增字段，兼容旧数据
      parsed.settings = parsed.settings ?? initialState().settings;
      parsed.settings.model = parsed.settings.model ?? defaultModel;
      parsed.rules = parsed.rules ?? [];
      parsed.audit = parsed.audit ?? [];
      cache = parsed;
      return parsed;
    }
  } catch {
    // 读取失败则用默认状态
  }
  cache = initialState();
  await saveState(cache);
  return cache;
}

export async function saveState(state: AppState): Promise<void> {
  cache = state;
  try {
    await Preferences.set({ key: KEY, value: JSON.stringify(state) });
  } catch {
    // 存储失败时仍保留内存态，保证本次会话可用
  }
}

export async function updateState(
  mutate: (state: AppState) => void | Promise<void>,
): Promise<AppState> {
  const state = await loadState();
  await mutate(state);
  await saveState(state);
  return state;
}

// ---- 业务操作 ----

export async function listBots(): Promise<Bot[]> {
  return (await loadState()).bots;
}

export async function createBot(bot: Omit<Bot, "id" | "createdAt">): Promise<Bot> {
  const full: Bot = { ...bot, id: uid(), createdAt: Date.now() };
  await updateState((s) => { s.bots.push(full); });
  return full;
}

export async function updateBot(id: string, patch: Partial<Bot>): Promise<void> {
  await updateState((s) => {
    const i = s.bots.findIndex((b) => b.id === id);
    if (i >= 0) s.bots[i] = { ...s.bots[i], ...patch };
  });
}

export async function deleteBot(id: string): Promise<void> {
  await updateState((s) => {
    s.bots = s.bots.filter((b) => b.id !== id);
    s.conversations = s.conversations.filter((c) => c.botId !== id);
  });
}

export async function createConversation(botId: string): Promise<Conversation> {
  const conv: Conversation = {
    id: uid(),
    title: "新对话",
    botId,
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await updateState((s) => { s.conversations.unshift(conv); });
  return conv;
}

export async function appendMessage(
  conversationId: string,
  message: Message,
  title?: string,
): Promise<void> {
  await updateState((s) => {
    const conv = s.conversations.find((c) => c.id === conversationId);
    if (!conv) return;
    conv.messages.push(message);
    conv.updatedAt = Date.now();
    if (title && conv.messages.filter((m) => m.role === "user").length === 1) {
      conv.title = title.slice(0, 24);
    }
  });
}

export async function clearConversation(conversationId: string): Promise<void> {
  await updateState((s) => {
    const conv = s.conversations.find((c) => c.id === conversationId);
    if (conv) {
      conv.messages = [];
      conv.updatedAt = Date.now();
    }
  });
}

export async function deleteConversation(id: string): Promise<void> {
  await updateState((s) => {
    s.conversations = s.conversations.filter((c) => c.id !== id);
  });
}

export async function upsertSkill(skill: Skill): Promise<void> {
  await updateState((s) => {
    const i = s.skills.findIndex((x) => x.id === skill.id);
    if (i >= 0) s.skills[i] = skill;
    else s.skills.push(skill);
  });
}

export async function deleteSkill(id: string): Promise<void> {
  await updateState((s) => {
    s.skills = s.skills.filter((x) => x.id !== id);
  });
}

export async function upsertMemory(item: MemoryItem): Promise<void> {
  await updateState((s) => {
    const i = s.memory.findIndex((x) => x.key === item.key);
    if (i >= 0) s.memory[i] = { ...s.memory[i], ...item };
    else s.memory.push(item);
  });
}

export async function deleteMemory(id: string): Promise<void> {
  await updateState((s) => {
    s.memory = s.memory.filter((x) => x.id !== id);
  });
}

export async function upsertRoutine(routine: Routine): Promise<void> {
  await updateState((s) => {
    const i = s.routines.findIndex((x) => x.id === routine.id);
    if (i >= 0) s.routines[i] = routine;
    else s.routines.push(routine);
  });
}

export async function deleteRoutine(id: string): Promise<void> {
  await updateState((s) => {
    s.routines = s.routines.filter((x) => x.id !== id);
  });
}

export async function upsertRule(rule: Rule): Promise<void> {
  await updateState((s) => {
    const i = s.rules.findIndex((x) => x.tool === rule.tool);
    if (i >= 0) s.rules[i] = rule;
    else s.rules.push(rule);
  });
}

export async function deleteRule(id: string): Promise<void> {
  await updateState((s) => {
    s.rules = s.rules.filter((x) => x.id !== id);
  });
}

export async function addAudit(entry: AuditEntry): Promise<void> {
  await updateState((s) => {
    s.audit.unshift(entry);
    s.audit = s.audit.slice(0, 200);
  });
}

export async function setSettings(patch: Partial<AppState["settings"]>): Promise<void> {
  await updateState((s) => {
    s.settings = { ...s.settings, ...patch };
  });
}

export async function setModel(patch: Partial<ModelConfig>): Promise<void> {
  await updateState((s) => {
    s.settings.model = { ...s.settings.model, ...patch };
  });
}
