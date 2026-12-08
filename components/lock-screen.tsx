"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getThemeAssetMap } from "@/lib/theme-storage";
import {
    DEFAULT_LOCK_SCREEN_SETTINGS,
    loadLockScreenSettings,
    loadLockScreenStyleSync,
    LOCK_SCREEN_EVENT,
    type LockScreenStyle,
} from "@/lib/lockscreen-settings";

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"] as const;
const UNLOCK_MS = 240;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** 只在分钟变化时刷新。首帧返回 null，避免预渲染的时间和手机时间对不上。 */
function useMinuteClock() {
    const [now, setNow] = useState<Date | null>(null);
    useEffect(() => {
        let timer = 0;
        const tick = () => {
            window.clearTimeout(timer);
            const current = new Date();
            setNow(current);
            timer = window.setTimeout(tick, 60_000 - (current.getTime() % 60_000) + 50);
        };
        tick();
        document.addEventListener("visibilitychange", tick);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", tick);
        };
    }, []);
    return now;
}

/**
 * 锁屏：内置多款样式，可换成自己的照片。
 * 性能约束：不用滤镜、毛玻璃、常驻动画；上滑时直接改 transform，不触发 React 重渲染。
 */
export function LockScreen({ ready = false, onEnter }: { ready?: boolean; onEnter?: () => void }) {
    const now = useMinuteClock();
    const rootRef = useRef<HTMLDivElement>(null);
    const drag = useRef({ id: -1, y: 0, dy: 0, time: 0 });
    const leaving = useRef(false);
    const [style, setStyle] = useState<LockScreenStyle>(DEFAULT_LOCK_SCREEN_SETTINGS.style);
    const [assetId, setAssetId] = useState<string | null>(null);
    const [wallpaperUrl, setWallpaperUrl] = useState<string | null>(null);

    useLayoutEffect(() => setStyle(loadLockScreenStyleSync()), []);

    // ready 变化时要重读：开机首帧本地数据库还没读完
    useEffect(() => {
        const sync = () => {
            const settings = loadLockScreenSettings();
            if (ready) setStyle(settings.style);
            setAssetId(settings.wallpaperAssetId);
        };
        sync();
        window.addEventListener(LOCK_SCREEN_EVENT, sync);
        return () => window.removeEventListener(LOCK_SCREEN_EVENT, sync);
    }, [ready]);

    useEffect(() => {
        let cancelled = false;
        if (!assetId) {
            setWallpaperUrl(null);
            return;
        }
        getThemeAssetMap([assetId])
            .then(assets => { if (!cancelled) setWallpaperUrl(assets[assetId] || null); })
            .catch(() => { if (!cancelled) setWallpaperUrl(null); });
        return () => { cancelled = true; };
    }, [assetId]);

    const move = (y: number, animate: boolean) => {
        const el = rootRef.current;
        if (!el) return;
        el.style.transition = animate ? `transform ${UNLOCK_MS}ms cubic-bezier(.2,.8,.2,1)` : "none";
        el.style.transform = y ? `translate3d(0, ${y}px, 0)` : "";
    };

    const unlock = () => {
        if (!ready || leaving.current) return;
        leaving.current = true;
        move(-(rootRef.current?.offsetHeight || window.innerHeight), true);
        window.setTimeout(() => onEnter?.(), UNLOCK_MS);
    };

    const onPointerDown = (e: React.PointerEvent) => {
        if (!ready || leaving.current || !e.isPrimary) return;
        drag.current = { id: e.pointerId, y: e.clientY, dy: 0, time: e.timeStamp };
    };
    const onPointerMove = (e: React.PointerEvent) => {
        const d = drag.current;
        if (d.id !== e.pointerId) return;
        d.dy = Math.min(0, e.clientY - d.y);
        if (d.dy > -6) return;
        // 确认是拖动后才捕获指针，否则会吞掉按钮的点击
        e.currentTarget.setPointerCapture(e.pointerId);
        move(d.dy, false);
    };
    const onPointerEnd = (e: React.PointerEvent) => {
        const d = drag.current;
        if (d.id !== e.pointerId) return;
        d.id = -1;
        const flick = d.dy < -30 && -d.dy / Math.max(1, e.timeStamp - d.time) > 0.45;
        if (e.type === "pointerup" && (d.dy < -110 || flick)) unlock();
        else move(0, true);
    };

    return (
        <div
            ref={rootRef}
            className="lock-screen"
            data-style={style}
            data-photo={wallpaperUrl ? "" : undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
        >
            <div className="lock-screen-bg" data-style={style} />
            {wallpaperUrl && <img className="lock-screen-photo" src={wallpaperUrl} alt="" decoding="async" draggable={false} />}

            <div className="lock-screen-clock">
                <div className="lock-screen-date">
                    {now ? `${now.getMonth() + 1}月${now.getDate()}日 星期${WEEKDAYS[now.getDay()]}` : " "}
                </div>
                <div className="lock-screen-time">
                    <span>{now ? pad2(now.getHours()) : " "}</span>
                    <i>:</i>
                    <span>{now ? pad2(now.getMinutes()) : " "}</span>
                </div>
            </div>

            <button type="button" className="lock-screen-enter" onClick={unlock} disabled={!ready}>
                <span>{ready ? "上滑解锁" : "加载中…"}</span>
                <b />
            </button>
        </div>
    );
}
