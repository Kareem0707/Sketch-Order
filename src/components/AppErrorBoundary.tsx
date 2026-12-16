// PWA-01 (Pass A, 2026-12-16) — top-level error boundary.
//
// Before this, any render/lazy-chunk throw (most commonly a tab open
// across a deploy importing a now-404 hashed chunk) unmounted the
// whole app to a white screen with no recovery and no signal.
// Chunk-load errors trigger ONE guarded reload (chunkReload.ts);
// anything else — or a chunk error right after a reload — shows an
// Arabic fallback with a manual reload, never a blank page.
import React from 'react';
import {
  forceChunkReload,
  isChunkLoadError,
  reloadOnceForChunkError,
} from '../lib/chunkReload';
import { reportClientError } from '../lib/telemetry';

interface AppErrorBoundaryState {
  error: Error | null;
  reloading: boolean;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null, reloading: false };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error, reloading: false };
  }

  componentDidCatch(error: Error): void {
    // TEL-1: scrubbed telemetry (name/message/stack scrubbed of
    // PII, coarse route kind only) + console signal.
    reportClientError(isChunkLoadError(error) ? 'chunk' : 'render', error);
    console.error(
      '[AppErrorBoundary]',
      error.name,
      error.message.slice(0, 200),
    );
    if (isChunkLoadError(error) && reloadOnceForChunkError()) {
      this.setState({ reloading: true });
    }
  }

  render(): React.ReactNode {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center bg-[#FAF9F6] dark:bg-[#0D0F12] text-[#141517] dark:text-white font-sans p-6"
        role="alert"
      >
        <div className="text-center space-y-4 max-w-md">
          {reloading ? (
            <>
              <div className="w-8 h-8 border-4 border-[#D9722B] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="font-black text-lg">بنحدّث الصفحة لأحدث نسخة…</p>
            </>
          ) : (
            <>
              <p className="text-3xl font-black leading-snug">حصلت مشكلة في تحميل الصفحة</p>
              <p className="font-bold text-zinc-600 dark:text-zinc-300 leading-relaxed">
                ممكن تكون نسخة جديدة نزلت وانت فاتح الصفحة. حدّث الصفحة وهيشتغل كل حاجة زي ما كانت — بياناتك المحفوظة مش هتضيع.
              </p>
              <button
                type="button"
                onClick={forceChunkReload}
                className="px-5 py-3 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white font-black text-sm"
              >
                تحديث الصفحة ↻
              </button>
            </>
          )}
        </div>
      </div>
    );
  }
}
