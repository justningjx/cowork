import { loadState, saveState, uid } from "./store";
import { runChat } from "./engine";
import type { Conversation, Routine } from "./types";

/**
 * 本地 Routines 调度器：应用在前台时按分钟检查到期任务并在本机执行。
 * 不依赖任何云端定时器。鸿蒙/安卓后台限制下，前台运行时保证触发。
 */

let timer: number | null = null;

function due(routine: Routine, now: Date): boolean {
  const last = routine.lastRunAt ?? 0;
  if (routine.schedule.kind === "interval") {
    const intervalMs = Math.max(15, routine.schedule.minutes) * 60_000;
    return now.getTime() - last >= intervalMs;
  }
  // daily
  if (now.getHours() !== routine.schedule.hour) return false;
  if (now.getMinutes() !== routine.schedule.minute) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return last < today;
}

async function runRoutine(routine: Routine): Promise<void> {
  const state = await loadState();
  const conv: Conversation = {
    id: uid(),
    title: `定时：${routine.name}`,
    botId: routine.botId,
    messages: [
      {
        id: uid(),
        role: "user",
        content: routine.prompt,
        createdAt: Date.now(),
      },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  const result = await runChat(conv, routine.prompt);
  conv.messages.push({
    id: uid(),
    role: "assistant",
    content: result.text || result.error || "（无输出）",
    createdAt: Date.now(),
  });
  state.conversations.unshift(conv);
  routine.lastRunAt = Date.now();
  await saveState(state);
}

export function startScheduler(): void {
  if (timer !== null) return;
  timer = window.setInterval(async () => {
    try {
      const state = await loadState();
      const now = new Date();
      const dueRoutines = state.routines.filter((r) => r.enabled && due(r, now));
      for (const r of dueRoutines) {
        try {
          await runRoutine(r);
        } catch {
          // 单个任务失败不影响其他任务
        }
      }
    } catch {
      // 调度循环不应崩溃
    }
  }, 30_000);
}

export function stopScheduler(): void {
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
}
