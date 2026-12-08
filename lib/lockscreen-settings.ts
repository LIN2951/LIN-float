// lib/lockscreen-settings.ts — 锁屏（进入页）设置
// 持久化：是否隐藏锁屏、锁屏壁纸。锁屏支持灰白渐变或用户上传的壁纸图，
// 上传图片走主题资源库（type: "bg"），避免锁屏数据冗余。
"use client";

import { kvGet, kvSet, registerKvMigration } from "./kv-db";

const LOCK_SCREEN_KEY = "ai_phone_lockscreen_v1";
registerKvMigration(LOCK_SCREEN_KEY);

export const LOCK_SCREEN_EVENT = "lock-screen-settings-change";

export const LOCK_NOW_EVENT = "lock-screen-lock-now";

export const LOCK_SCREEN_STYLES = [
    { id: "mist", label: "晨雾" },
    { id: "night", label: "星夜" },
    { id: "dusk", label: "晚霞" },
    { id: "candy", label: "糖果" },
    { id: "noir", label: "墨黑" },
] as const;

export type LockScreenStyle = (typeof LOCK_SCREEN_STYLES)[number]["id"];

function toStyle(value: unknown): LockScreenStyle {
    return LOCK_SCREEN_STYLES.find(item => item.id === value)?.id ?? "mist";
}

export type LockScreenSettings = {
    /** 内置样式 */
    style: LockScreenStyle;
    /** 为 true 时开机跳过锁屏，直接进入桌面 */
    hidden: boolean;
    /** 锁屏壁纸图片资源 ID（指向主题资源库），null = 使用样式自带背景 */
    wallpaperAssetId: string | null;
};

export const DEFAULT_LOCK_SCREEN_SETTINGS: LockScreenSettings = {
    style: "mist",
    hidden: false,
    wallpaperAssetId: null,
};

export function loadLockScreenSettings(): LockScreenSettings {
    if (typeof window === "undefined") return { ...DEFAULT_LOCK_SCREEN_SETTINGS };
    try {
        const raw = kvGet(LOCK_SCREEN_KEY);
        if (!raw) return { ...DEFAULT_LOCK_SCREEN_SETTINGS };
        const parsed = JSON.parse(raw) as Partial<LockScreenSettings>;
        return {
            style: toStyle(parsed.style),
            hidden: parsed.hidden === true,
            wallpaperAssetId: typeof parsed.wallpaperAssetId === "string" && parsed.wallpaperAssetId ? parsed.wallpaperAssetId : null,
        };
    } catch {
        return { ...DEFAULT_LOCK_SCREEN_SETTINGS };
    }
}

export function saveLockScreenSettings(settings: LockScreenSettings): void {
    try {
        kvSet(LOCK_SCREEN_KEY, JSON.stringify(settings));
    } catch { /* ignore */ }
    if (typeof window !== "undefined") {
        // 隐藏锁屏需要在下次加载时「零停顿」跳过锁屏。KV 是异步的，等 hydrate 完
        // 再判断会先闪一下锁屏；这里同步镜像一份到 localStorage，首帧即可读取。
        try { localStorage.setItem(LOCK_SCREEN_HIDDEN_SYNC_KEY, settings.hidden ? "1" : "0"); } catch { /* ignore */ }
        try { localStorage.setItem(LOCK_SCREEN_STYLE_SYNC_KEY, settings.style); } catch { /* ignore */ }
        window.dispatchEvent(new CustomEvent(LOCK_SCREEN_EVENT));
    }
}

const LOCK_SCREEN_HIDDEN_SYNC_KEY = "ai_phone_lockscreen_hidden_sync";

const LOCK_SCREEN_STYLE_SYNC_KEY = "ai_phone_lockscreen_style_sync";

/** 同步读取样式，开机首帧不闪默认样式。 */
export function loadLockScreenStyleSync(): LockScreenStyle {
    if (typeof window === "undefined") return "mist";
    try { return toStyle(localStorage.getItem(LOCK_SCREEN_STYLE_SYNC_KEY)); } catch { return "mist"; }
}

/** 在桌面上立即锁屏。 */
export function lockNow(): void {
    window.dispatchEvent(new CustomEvent(LOCK_NOW_EVENT));
}

/** 同步读取「隐藏锁屏」开关（首帧即可用，用于跳过锁屏渲染）。 */
export function loadLockScreenHiddenSync(): boolean {
    if (typeof window === "undefined") return false;
    try { return localStorage.getItem(LOCK_SCREEN_HIDDEN_SYNC_KEY) === "1"; } catch { return false; }
}