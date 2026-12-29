import type { Env } from "./config";
import { textMessage } from "./line/client";
import { recordNotificationNotConfigured, sendReliableNotificationPush } from "./notifications";

// 民宿小幫手共用設定與輸出護欄。產答走 local-node 拉取橋，雲端只負責佇列、守門與 LINE push。
const AUTO_REPLY_PAUSED_KEY = "bnb_auto_reply_paused";
// Legacy allowlist was an admission gate.  Since 2026-08-06 every 1:1 guest
// is admitted; this list is now only a queue-priority hint.
const REPLY_PRIORITY_KEY = "bnb_reply_priority";
const LEGACY_REPLY_ALLOWLIST_KEY = "bnb_reply_allowlist";
// Explicit exception to the owner-review gate.  This is intentionally separate
// from reply priority: priority changes queue order only, while this list grants
// automatic delivery permission to the exact LINE Messaging API user IDs.
const DIRECT_REPLY_ALLOWLIST_KEY = "bnb_direct_reply_allowlist";
const MAX_REPLY_LENGTH = 1500;

export function guardBnbReply(reply: string): { ok: true } | { ok: false; reason: string } {
  if (/\d{4,}\s*#/.test(reply)) {
    return { ok: false, reason: "door_code_pattern" };
  }
  if (/密碼[^\n]{0,10}\d{3,}/.test(reply)) {
    return { ok: false, reason: "password_pattern" };
  }
  if (reply.length > MAX_REPLY_LENGTH) {
    return { ok: false, reason: "too_long" };
  }
  return { ok: true };
}

export async function getBnbAutoReplyPaused(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .bind(AUTO_REPLY_PAUSED_KEY)
    .first<{ value: string }>();
  return row?.value !== "0";
}

export async function setBnbAutoReplyPaused(db: D1Database, paused: boolean): Promise<void> {
  await db
    .prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    )
    .bind(AUTO_REPLY_PAUSED_KEY, paused ? "1" : "0", new Date().toISOString())
    .run();
}

export function parseBnbReplyPriority(value: string | null | undefined): string[] {
  return [...new Set((value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0))];
}

export async function getBnbReplyPriority(db: D1Database): Promise<string[]> {
  const row = await db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .bind(REPLY_PRIORITY_KEY)
    .first<{ value: string }>();
  if (row) return parseBnbReplyPriority(row.value);
  const legacy = await db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .bind(LEGACY_REPLY_ALLOWLIST_KEY)
    .first<{ value: string }>();
  return parseBnbReplyPriority(legacy?.value);
}

export async function getBnbReplyPriorityValue(db: D1Database): Promise<string> {
  const row = await db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .bind(REPLY_PRIORITY_KEY)
    .first<{ value: string }>();
  if (row) return row.value;
  const legacy = await db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .bind(LEGACY_REPLY_ALLOWLIST_KEY)
    .first<{ value: string }>();
  return legacy?.value ?? "";
}

export async function setBnbReplyPriority(db: D1Database, userIds: string): Promise<void> {
  await db
    .prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    )
    .bind(REPLY_PRIORITY_KEY, parseBnbReplyPriority(userIds).join(","), new Date().toISOString())
    .run();
}

export async function getBnbDirectReplyAllowlist(db: D1Database): Promise<string[]> {
  const row = await db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .bind(DIRECT_REPLY_ALLOWLIST_KEY)
    .first<{ value: string }>();
  return parseBnbReplyPriority(row?.value);
}

export async function getBnbDirectReplyAllowlistValue(db: D1Database): Promise<string> {
  const row = await db
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .bind(DIRECT_REPLY_ALLOWLIST_KEY)
    .first<{ value: string }>();
  return row?.value ?? "";
}

export async function setBnbDirectReplyAllowlist(db: D1Database, userIds: string): Promise<void> {
  await db
    .prepare(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    )
    .bind(DIRECT_REPLY_ALLOWLIST_KEY, parseBnbReplyPriority(userIds).join(","), new Date().toISOString())
    .run();
}

export async function notifyBnbFallback(env: Env, userId: string, text: string, reason: string): Promise<void> {
  if (!env.MANAGER_NOTIFY_TARGET) {
    console.warn("bnb.fallback.skipped", { reason: "MANAGER_NOTIFY_TARGET_not_configured" });
    if (env.DB) {
      await recordNotificationNotConfigured(env.DB, {
        kind: "bnb_fallback",
        error: "MANAGER_NOTIFY_TARGET_not_configured",
        payloadPreview: `bnb fallback skipped: user=${userId}; reason=${reason}`
      });
    }
    return;
  }
  try {
    const lines = [
      "民宿小幫手需要人工接手，請回覆",
      `原因：${reason}`,
      `LINE user：${userId}`
    ];
    if (text.trim()) {
      lines.push(`客人原文：${text.slice(0, 200)}`);
    }
    if (env.DB) {
      await sendReliableNotificationPush(env.DB, env, {
        orderNo: `bnb_fallback:${userId}:${Date.now()}`,
        kind: "bnb_fallback",
        target: env.MANAGER_NOTIFY_TARGET,
        messages: [textMessage(lines.join("\n"))],
        payloadPreview: lines.join("\n").slice(0, 500),
        dedupeSent: false
      });
    }
  } catch (error) {
    console.error("bnb.fallback.failed", {
      message: error instanceof Error ? error.message : "unknown error"
    });
  }
}
