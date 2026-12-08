import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  loadState,
  updateState,
  uid,
  createConversation,
  appendMessage,
  clearConversation,
  deleteConversation,
  createBot,
  updateBot,
  deleteBot,
  upsertSkill,
  deleteSkill,
  upsertMemory,
  deleteMemory,
  upsertRoutine,
  deleteRoutine,
  upsertRule,
  deleteRule,
  setModel,
  setSettings,
} from "./store";
import { runChat, makeTitle } from "./engine";
import { startScheduler, stopScheduler } from "./scheduler";
import type {
  AppState,
  Bot,
  Conversation,
  Skill,
  MemoryItem,
  Routine,
  Rule,
  ToolFlags,
} from "./types";

type Tab = "chat" | "bots" | "skills" | "memory" | "settings";

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [tab, setTab] = useState<Tab>("chat");

  useEffect(() => {
    loadState().then(setState);
    startScheduler();
    return () => stopScheduler();
  }, []);

  const refresh = useCallback(async () => {
    setState(await loadState());
  }, []);

  if (!state) {
    return (
      <div className="app">
        <div className="empty">
          <div className="brand-dot" style={{ margin: "0 auto" }} />
          <h3>Sowork</h3>
          <p>正在加载本地工作台…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" />
          <span>
            Sowork
            <small>本地 AI 同事 · 数据只在本机</small>
          </span>
        </div>
        <div className="topbar-spacer" />
        <span className="tag on">完全本地</span>
      </header>

      <main className="main">
        {tab === "chat" && <ChatPage state={state} refresh={refresh} />}
        {tab === "bots" && <BotsPage state={state} refresh={refresh} />}
        {tab === "skills" && <SkillsPage state={state} refresh={refresh} />}
        {tab === "memory" && <MemoryPage state={state} refresh={refresh} />}
        {tab === "settings" && <SettingsPage state={state} refresh={refresh} />}
      </main>

      <nav className="tabs">
        {(
          [
            ["chat", "对话", "💬"],
            ["bots", "Bot", "🤖"],
            ["skills", "技能", "⚡"],
            ["memory", "记忆", "🧠"],
            ["settings", "设置", "⚙️"],
          ] as [Tab, string, string][]
        ).map(([key, label, icon]) => (
          <button
            key={key}
            className={"tab" + (tab === key ? " active" : "")}
            onClick={() => setTab(key)}
          >
            <span className="tab-icon">{icon}</span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

// ---------------- 对话 ----------------

function ChatPage({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const conversations = state.conversations;
  const active = conversations.find((c) => c.id === activeId) ?? conversations[0];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [active?.messages.length, streaming]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    let conv = active;
    if (!conv) {
      const bot = state.bots[0];
      if (!bot) return;
      conv = await createConversation(bot.id);
      await refresh();
    }
    const target = conv;
    setActiveId(target.id);
    setBusy(true);
    setStreaming("");

    await appendMessage(target.id, {
      id: uid(),
      role: "user",
      content: text,
      createdAt: Date.now(),
    });
    await refresh();

    const controller = new AbortController();
    abortRef.current = controller;
    const result = await runChat(
      target,
      text,
      (_chunk, full) => setStreaming(full),
      controller.signal,
    );
    setStreaming("");
    setBusy(false);
    abortRef.current = null;

    await appendMessage(
      target.id,
      {
        id: uid(),
        role: "assistant",
        content: result.text,
        error: result.error,
        createdAt: Date.now(),
      },
      await makeTitle(text),
    );
    await refresh();
  };

  const newChat = async () => {
    const bot = state.bots[0];
    if (!bot) return;
    const conv = await createConversation(bot.id);
    setActiveId(conv.id);
    await refresh();
  };

  const bot = state.bots.find((b) => b.id === active?.botId);

  return (
    <div className="page" style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className="page-head">
        <div>
          <h2 style={{ margin: 0 }}>{bot ? bot.name : "对话"}</h2>
          <div className="subtitle">
            {conversations.length} 个会话 · 全部存储在你的设备
          </div>
        </div>
        <button className="btn btn-primary btn-sm" onClick={newChat}>+ 新对话</button>
      </div>

      {conversations.length > 0 && (
        <div className="row" style={{ gap: 6, marginBottom: 12, overflowX: "auto" }}>
          {conversations.slice(0, 20).map((c) => (
            <button
              key={c.id}
              className={"tag" + (active?.id === c.id ? " on" : "")}
              style={{ flexShrink: 0, padding: "6px 10px", fontSize: 12 }}
              onClick={() => setActiveId(c.id)}
            >
              {c.title}
            </button>
          ))}
        </div>
      )}

      <div style={{ flex: 1, overflow: "auto", paddingBottom: 8 }}>
        {!active ? (
          <div className="empty">
            <div className="brand-dot" style={{ margin: "0 auto", width: 48, height: 48 }} />
            <h3>你好，这是 Sowork</h3>
            <p>一个完全运行在你自己设备上的 AI 同事。<br />数据不出本机，不需要连接任何外部桌面版。</p>
            <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={newChat}>
              开始对话
            </button>
            <p className="hint" style={{ marginTop: 20 }}>
              首次使用请在「设置」中填写模型 API Key
            </p>
          </div>
        ) : (
          <>
            {active.messages.map((m) => (
              <div
                key={m.id}
                className={
                  "bubble " +
                  (m.role === "user" ? "user" : m.error ? "error" : "assistant")
                }
              >
                {m.content || m.error || "（无内容）"}
              </div>
            ))}
            {streaming && <div className="bubble assistant">{streaming}▍</div>}
            {active.messages.length > 0 && (
              <div className="row" style={{ gap: 8, marginTop: 8 }}>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    await clearConversation(active.id);
                    await refresh();
                  }}
                >
                  清空本对话
                </button>
                <button
                  className="btn btn-sm btn-danger"
                  onClick={async () => {
                    await deleteConversation(active.id);
                    setActiveId(null);
                    await refresh();
                  }}
                >
                  删除
                </button>
              </div>
            )}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      <div className="composer">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={state.skills.length ? "输入消息，或输入 / 使用技能…" : "输入消息…"}
          rows={1}
        />
        {busy ? (
          <button className="send-btn" onClick={() => abortRef.current?.abort()}>■</button>
        ) : (
          <button className="send-btn" onClick={send} disabled={!input.trim()}>↑</button>
        )}
      </div>
    </div>
  );
}

// ---------------- Bot 管理 ----------------

function BotsPage({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const [editing, setEditing] = useState<Bot | null>(null);
  const [draft, setDraft] = useState<{ name: string; instructions: string; tools: ToolFlags } | null>(null);

  const startEdit = (bot?: Bot) => {
    if (bot) {
      setEditing(bot);
      setDraft({ name: bot.name, instructions: bot.instructions, tools: { ...bot.tools } });
    } else {
      setEditing(null);
      setDraft({
        name: "",
        instructions: "",
        tools: { webSearch: true, memory: true, shell: false, files: true },
      });
    }
  };

  const save = async () => {
    if (!draft || !draft.name.trim()) return;
    if (editing) await updateBot(editing.id, draft);
    else await createBot(draft);
    setDraft(null);
    setEditing(null);
    await refresh();
  };

  if (draft) {
    return (
      <div className="page">
        <div className="page-head">
          <h2>{editing ? "编辑 Bot" : "新建 Bot"}</h2>
          <button className="btn btn-sm" onClick={() => setDraft(null)}>返回</button>
        </div>
        <div className="card">
          <div className="field">
            <label>名称</label>
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="例如：写作助手" />
          </div>
          <div className="field">
            <label>系统提示词（定义角色与能力）</label>
            <textarea
              value={draft.instructions}
              onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
              placeholder="你是一个擅长…的助手，请用…风格回答。"
              style={{ minHeight: 150 }}
            />
          </div>
          <label style={{ fontSize: 13, color: "var(--muted)" }}>可用能力</label>
          <div className="row" style={{ flexWrap: "wrap", gap: 8, margin: "8px 0 16px" }}>
            {(Object.keys(draft.tools) as (keyof ToolFlags)[]).map((k) => (
              <button
                key={k}
                className={"tag" + (draft.tools[k] ? " on" : "")}
                onClick={() => setDraft({ ...draft, tools: { ...draft.tools, [k]: !draft.tools[k] } })}
              >
                {k === "webSearch" ? "网页搜索" : k === "memory" ? "本地记忆" : k === "shell" ? "命令执行" : "文件处理"}
              </button>
            ))}
          </div>
          <button className="btn btn-primary" onClick={save}>保存</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>Bot 管理</h2>
        <button className="btn btn-primary btn-sm" onClick={() => startEdit()}>+ 新建</button>
      </div>
      {state.bots.length === 0 && <div className="empty"><p>还没有 Bot</p></div>}
      {state.bots.map((b) => (
        <div className="card" key={b.id}>
          <div className="row-between">
            <div className="grow">
              <div className="title">{b.name}</div>
              <div className="subtitle ellipsis">{b.instructions}</div>
            </div>
            <button className="btn btn-sm" onClick={() => startEdit(b)}>编辑</button>
            <button
              className="btn btn-sm btn-danger"
              onClick={async () => {
                await deleteBot(b.id);
                await refresh();
              }}
            >
              删除
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------- 技能 ----------------

function SkillsPage({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const [draft, setDraft] = useState<Skill | null>(null);

  const save = async () => {
    if (!draft || !draft.name.trim() || !draft.command.trim()) return;
    await upsertSkill(draft);
    setDraft(null);
    await refresh();
  };

  if (draft) {
    return (
      <div className="page">
        <div className="page-head">
          <h2>{state.skills.some((s) => s.id === draft.id) ? "编辑技能" : "新建技能"}</h2>
          <button className="btn btn-sm" onClick={() => setDraft(null)}>返回</button>
        </div>
        <div className="card">
          <div className="field">
            <label>名称</label>
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </div>
          <div className="field">
            <label>触发指令（以 / 开头）</label>
            <input value={draft.command} onChange={(e) => setDraft({ ...draft, command: e.target.value })} placeholder="/report" />
          </div>
          <div className="field">
            <label>提示词模板</label>
            <textarea value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} style={{ minHeight: 130 }} />
          </div>
          <button className="btn btn-primary" onClick={save}>保存</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>技能</h2>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => setDraft({ id: uid(), name: "", command: "/", prompt: "", createdAt: Date.now() })}
        >
          + 新建
        </button>
      </div>
      <p className="hint" style={{ marginTop: -8 }}>在对话里输入指令即可展开为完整提示词。</p>
      {state.skills.map((s) => (
        <div className="card" key={s.id}>
          <div className="row-between">
            <div className="grow">
              <div className="title">{s.command} · {s.name}</div>
              <div className="subtitle ellipsis">{s.prompt}</div>
            </div>
            <button className="btn btn-sm" onClick={() => setDraft({ ...s })}>编辑</button>
            <button className="btn btn-sm btn-danger" onClick={async () => { await deleteSkill(s.id); await refresh(); }}>删除</button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------- 记忆 ----------------

function MemoryPage({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");

  const save = async () => {
    if (!key.trim() || !value.trim()) return;
    await upsertMemory({ id: uid(), key: key.trim(), value: value.trim(), createdAt: Date.now() });
    setKey("");
    setValue("");
    await refresh();
  };

  return (
    <div className="page">
      <div className="page-head"><h2>本地记忆</h2></div>
      <p className="hint" style={{ marginTop: -8 }}>这些信息会自动加入每次对话的上下文，只存在你的设备。</p>
      <div className="card">
        <div className="field">
          <label>键</label>
          <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="例如：我的城市" />
        </div>
        <div className="field">
          <label>值</label>
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="例如：深圳" />
        </div>
        <button className="btn btn-primary" onClick={save}>记住</button>
      </div>
      {state.memory.map((m: MemoryItem) => (
        <div className="card" key={m.id}>
          <div className="row-between">
            <div className="grow">
              <div className="title">{m.key}</div>
              <div className="subtitle">{m.value}</div>
            </div>
            <button className="btn btn-sm btn-danger" onClick={async () => { await deleteMemory(m.id); await refresh(); }}>删除</button>
          </div>
        </div>
      ))}
      <RoutinesSection state={state} refresh={refresh} />
      <RulesSection state={state} refresh={refresh} />
      <AuditSection state={state} />
    </div>
  );
}

function RoutinesSection({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [every, setEvery] = useState("60");

  const add = async () => {
    if (!name.trim() || !prompt.trim()) return;
    const routine: Routine = {
      id: uid(),
      name: name.trim(),
      prompt: prompt.trim(),
      botId: state.bots[0]?.id ?? "",
      schedule: { kind: "interval", minutes: parseInt(every, 10) || 60 },
      enabled: true,
      createdAt: Date.now(),
    };
    await upsertRoutine(routine);
    setName(""); setPrompt(""); setOpen(false);
    await refresh();
  };

  return (
    <div style={{ marginTop: 28 }}>
      <div className="page-head">
        <h2>定时任务</h2>
        <button className="btn btn-sm" onClick={() => setOpen(!open)}>{open ? "收起" : "+ 新建"}</button>
      </div>
      {open && (
        <div className="card">
          <div className="field"><label>名称</label><input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label>要执行的任务</label><textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} /></div>
          <div className="field">
            <label>每隔多少分钟（应用在前台时执行）</label>
            <input type="number" value={every} onChange={(e) => setEvery(e.target.value)} min={15} />
          </div>
          <button className="btn btn-primary" onClick={add}>添加</button>
        </div>
      )}
      {state.routines.map((r) => (
        <div className="card" key={r.id}>
          <div className="row-between">
            <div className="grow">
              <div className="title">{r.name}</div>
              <div className="subtitle ellipsis">{r.prompt}</div>
              <div className="hint">每 {r.schedule.kind === "interval" ? r.schedule.minutes + " 分钟" : "每天"} · {r.enabled ? "已启用" : "已停用"}</div>
            </div>
            <button aria-label="toggle" className={"switch" + (r.enabled ? " on" : "")} onClick={async () => { await upsertRoutine({ ...r, enabled: !r.enabled }); await refresh(); }} />
            <button className="btn btn-sm btn-danger" onClick={async () => { await deleteRoutine(r.id); await refresh(); }}>删除</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function RulesSection({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const [tool, setTool] = useState("");
  const [action, setAction] = useState<"allow" | "deny">("deny");

  return (
    <div style={{ marginTop: 28 }}>
      <div className="page-head"><h2>规则</h2></div>
      <p className="hint" style={{ marginTop: -8 }}>规则控制工具是否被允许调用，默认全部允许。被拒绝的调用会记入审计。</p>
      <div className="card">
        <div className="row">
          <input value={tool} onChange={(e) => setTool(e.target.value)} placeholder="工具名，如 shell" style={{ flex: 1, background: "var(--bg)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px" }} />
          <select value={action} onChange={(e) => setAction(e.target.value as "allow" | "deny")} style={{ background: "var(--bg)", border: "1px solid var(--line)", borderRadius: 10, padding: 10 }}>
            <option value="deny">拒绝</option>
            <option value="allow">允许</option>
          </select>
          <button className="btn btn-primary btn-sm" onClick={async () => { if (!tool.trim()) return; await upsertRule({ id: uid(), tool: tool.trim(), action, createdAt: Date.now() }); setTool(""); await refresh(); }}>添加</button>
        </div>
      </div>
      {state.rules.map((r: Rule) => (
        <div className="card" key={r.id}>
          <div className="row-between">
            <div><span className="title">{r.tool}</span> <span className={"tag" + (r.action === "allow" ? " on" : "")}>{r.action === "allow" ? "允许" : "拒绝"}</span></div>
            <button className="btn btn-sm btn-danger" onClick={async () => { await deleteRule(r.id); await refresh(); }}>删除</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function AuditSection({ state }: { state: AppState }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ marginTop: 28 }}>
      <div className="page-head"><h2>审计日志</h2><button className="btn btn-sm" onClick={() => setOpen(!open)}>{open ? "收起" : "展开"}</button></div>
      {open && (
        <div className="card">
          {state.audit.length === 0 && <p className="muted">暂无记录</p>}
          {state.audit.slice(0, 50).map((a) => (
            <div key={a.id} className="row-between" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
              <span className="subtitle">{new Date(a.at).toLocaleString()} · {a.action}</span>
              <span className={"tag" + (a.decision === "allowed" ? " on" : "")}>{a.decision === "allowed" ? "允许" : "拒绝"}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------- 设置 ----------------

function SettingsPage({ state, refresh }: { state: AppState; refresh: () => Promise<void> }) {
  const cfg = state.settings.model;
  const [baseUrl, setBaseUrl] = useState(cfg.baseUrl);
  const [apiKey, setApiKey] = useState(cfg.apiKey);
  const [model, setModelName] = useState(cfg.model);
  const [temperature, setTemperature] = useState(String(cfg.temperature));
  const [saved, setSaved] = useState(false);

  const save = async () => {
    await setModel({
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.trim(),
      model: model.trim(),
      temperature: parseFloat(temperature) || 0.7,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    await refresh();
  };

  return (
    <div className="page">
      <div className="page-head"><h2>设置</h2></div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>模型配置</h3>
        <p className="hint">连接你自己的模型服务（OpenAI 或任何兼容接口）。密钥只保存在本设备。</p>
        <div className="field">
          <label>API 地址</label>
          <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1" />
        </div>
        <div className="field">
          <label>API Key</label>
          <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sk-..." />
        </div>
        <div className="field">
          <label>模型名称</label>
          <input value={model} onChange={(e) => setModelName(e.target.value)} placeholder="gpt-4o-mini" />
        </div>
        <div className="field">
          <label>温度（创造性）</label>
          <input type="number" step="0.1" min="0" max="2" value={temperature} onChange={(e) => setTemperature(e.target.value)} />
        </div>
        <button className="btn btn-primary" onClick={save}>{saved ? "已保存 ✓" : "保存设置"}</button>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>关于 Sowork</h3>
        <p className="subtitle">版本 0.3.0 · 自包含本地版</p>
        <p className="hint">
          Sowork 把 AI 同事的完整功能装进一个应用：会话、Bot、技能、记忆、定时任务、规则与审计全部在本机运行。
          数据保存在你的设备上，不上传任何服务器，也不需要连接另一台电脑或桌面版。
          模型推理调用你配置的 API，这是唯一的网络请求。
        </p>
      </div>
    </div>
  );
}
