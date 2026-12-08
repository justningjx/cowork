import { addAudit, loadState, uid } from "./store";
import type { Bot, Conversation, Message, Skill } from "./types";

/**
 * Sowork 内置引擎。
 * 这是运行在 APK 内部的“后端”：负责组装上下文、执行模型调用、执行技能与规则。
 * 所有状态来自本地 store，不依赖任何外部 OpenBot/Intelligence 服务。
 */

export interface EngineResult {
  text: string;
  error?: string;
}

/** 展开用户消息里的斜杠技能，例如 /summary 长的文本 -> 展开的提示词 */
export function expandSkills(
  input: string,
  skills: Skill[],
): { text: string; matched?: string } {
  const trimmed = input.trim();
  const slash = /^\/(\S+)\s*([\s\S]*)$/.exec(trimmed);
  if (!slash) return { text: input };
  const command = "/" + slash[1];
  const skill = skills.find((s) => s.command.toLowerCase() === command.toLowerCase());
  if (!skill) return { text: input };
  return { text: `${skill.prompt}\n\n${slash[2]}`.trim(), matched: skill.name };
}

/** 组装 system prompt：Bot 人设 + 本地记忆 + 可用技能清单 + 工具边界 */
export function buildSystemPrompt(bot: Bot, state: Awaited<ReturnType<typeof loadState>>): string {
  const parts: string[] = [];
  parts.push(bot.instructions.trim());

  if (state.memory.length > 0) {
    parts.push(
      "以下是用户希望你记住的信息（本地记忆）：\n" +
        state.memory.map((m) => `- ${m.key}: ${m.value}`).join("\n"),
    );
  }

  if (state.skills.length > 0) {
    parts.push(
      "用户定义了这些快捷指令（以 / 开头）：\n" +
        state.skills
          .map((s) => `- ${s.command} ${s.name}：${s.prompt.slice(0, 80)}`)
          .join("\n"),
    );
  }

  const enabledTools: string[] = [];
  if (bot.tools.webSearch) enabledTools.push("网页搜索");
  if (bot.tools.memory) enabledTools.push("本地记忆");
  if (bot.tools.files) enabledTools.push("文件处理");
  if (bot.tools.shell) enabledTools.push("命令执行");
  parts.push(
    enabledTools.length
      ? `当前可用能力：${enabledTools.join("、")}。`
      : "当前未启用任何外部工具，请仅基于对话上下文回答。",
  );

  parts.push("你是 Sowork（本地运行的 AI 同事）。不要声称自己需要连接其他桌面版或云端工作区。");
  return parts.join("\n\n");
}

/** 检查规则引擎：返回是否被规则拒绝 */
export async function checkRules(tool: string): Promise<boolean> {
  const state = await loadState();
  const rule = state.rules.find((r) => r.tool.toLowerCase() === tool.toLowerCase());
  const allowed = !rule || rule.action === "allow";
  await addAudit({
    id: uid(),
    at: Date.now(),
    action: `tool:${tool}`,
    detail: rule ? `规则 ${rule.action}` : "默认允许",
    decision: allowed ? "allowed" : "denied",
  });
  return allowed;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** 调用 OpenAI 兼容的 Chat Completions API（支持流式） */
export async function runChat(
  conversation: Conversation,
  userInput: string,
  onToken?: (chunk: string, full: string) => void,
  signal?: AbortSignal,
): Promise<EngineResult> {
  const state = await loadState();
  const bot = state.bots.find((b) => b.id === conversation.botId);
  if (!bot) return { text: "", error: "找不到该对话使用的 Bot。" };

  const cfg = state.settings.model;
  if (!cfg.apiKey) {
    return {
      text: "",
      error:
        "还没有配置模型。请到「设置」填写 API Key（支持 OpenAI 及任何兼容接口），然后就可以完全离线使用本机应用。",
    };
  }
  if (!cfg.baseUrl || !cfg.model) {
    return { text: "", error: "模型地址或名称为空，请在「设置」中补全。" };
  }

  const expanded = expandSkills(userInput, state.skills);
  const system = buildSystemPrompt(bot, state);

  const history: ChatMessage[] = conversation.messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...history,
    { role: "user", content: expanded.text },
  ];

  const url = cfg.baseUrl.replace(/\/+$/, "") + "/chat/completions";

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: cfg.temperature,
        max_tokens: cfg.maxTokens,
        stream: true,
      }),
      signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return { text: "", error: `模型返回 ${res.status}：${detail.slice(0, 300)}` };
    }

    // 流式读取 SSE
    if (!res.body) return { text: "", error: "模型未返回内容流。" };
    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let full = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const json = JSON.parse(data);
          const delta = json?.choices?.[0]?.delta?.content as string | undefined;
          if (delta) {
            full += delta;
            onToken?.(delta, full);
          }
        } catch {
          // 忽略不完整或非法片段
        }
      }
    }

    if (!full) {
      // 部分兼容接口在非流式下返回 content
      return { text: "", error: "模型没有返回任何文本，请检查模型名称是否正确。" };
    }
    return { text: full };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("abort") || msg.includes("Abort")) {
      return { text: "", error: "已停止生成。" };
    }
    return { text: "", error: `无法连接模型：${msg}` };
  }
}

/** 让模型自己生成一条对话标题 */
export async function makeTitle(userInput: string): Promise<string> {
  const clean = userInput.replace(/\s+/g, " ").trim();
  const cut = clean.length > 24 ? clean.slice(0, 24) + "…" : clean;
  return cut || "新对话";
}
