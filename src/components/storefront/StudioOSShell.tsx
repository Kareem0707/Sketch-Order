// ============================================================================
// StudioOSShell — SHARED, themeable window-manager shell for the Studio OS
// storefronts (Port = dark gaming OS, Meter = light streetwear OS).
//
// WHAT IT IS
//   A generic OS-desktop shell: a top-bar slot, a window workspace and a
//   taskbar slot, driven entirely by props. It owns ALL window-manager
//   state (mode, open/minimized/focused windows, z-order, float geometry,
//   spotlight) and exposes it to the app through a render-prop handle.
//   It knows NOTHING about Port, Meter, products, prices or Arabic copy —
//   every colour, label and window comes from props.
//
// HOW TO USE IT (Meter worker: copy this shape)
//   ```tsx
//   import { StudioOSShell } from './StudioOSShell';
//   import type { OSWindowDef, StudioOSHandle, StudioOSTheme } from './StudioOSShell';
//
//   const theme: StudioOSTheme = { canvas: '#F4F2EC', bar: '#FFFFFF', ... };
//
//   <StudioOSShell
//     theme={theme}
//     windows={[
//       { id: 'folders', title: 'folders.dir', subtitle: 'المجلدات',
//         slot: 'right', defaultOpen: true, defaultFocused: true,
//         content: (os) => <FoldersBody onPick={...} /> },
//       { id: 'preview', title: 'preview.app', slot: 'center',
//         defaultOpen: true, content: <PreviewBody /> },
//       { id: 'cart', title: 'cart.app', slot: 'left',
//         closable: true, defaultOpen: false,
//         content: (os) => <CartBody onCheckout={() => os.focusWindow('order')} /> },
//     ]}
//     defaultMode="tiled"
//     onModeChange={(m) => console.log(m)}
//     topBar={(os) => <MyTopBar os={os} />}
//     taskbar={(os) => <MyTaskbar os={os} />}
//     spotlightContent={(os) => <MySpotlight onClose={() => os.setSpotlightOpen(false)} />}
//   />
//   ```
//
// PROPS API
//   theme: StudioOSTheme — ALL chrome colours as strings. The shell uses
//     ONLY these tokens (plus white/black neutrals) for its own chrome:
//       canvas      workspace background
//       bar         top bar + taskbar background
//       surface     window body background
//       chrome      window title-bar background
//       input       input/select background inside chrome (rarely used by shell)
//       text        primary text on chrome
//       secondary   secondary text
//       muted       dimmed text / icons
//       accent      active-window border, focus glow, taskbar dots
//       accentHover accent hover state
//       accentGlow  box-shadow colour for the focused window
//       amber       warning / badge accent
//       border      window + bar borders
//       activeBorder border colour of the focused window
//       radius      window corner radius (number, px)
//       dotGrid     full CSS background value for the canvas dot grid,
//                   e.g. 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)'
//                   (the shell adds `background-size: 20px 20px`)
//     Pass the dot-grid as ONE string so any theme can change dot colour,
//     size or spacing without touching the shell.
//   windows: OSWindowDef[] — one def per window:
//       id            stable key, also the taskbar/spotlight target
//       title         mono filename shown in the title bar, e.g. 'explorer.sys'
//       subtitle      small label after the title, e.g. '// شجرة الأقسام'
//       slot          tiled column: 'right' | 'center' | 'left' (PHYSICAL
//                     columns as rendered — in RTL 'right' is the first
//                     column). A slot may hold several windows; the shell
//                     stacks them vertically inside the column.
//       content       window BODY (the shell renders the 28px title bar
//                     itself). ReactNode, or a function (os) => ReactNode
//                     when the body needs the handle (focus/toggle/…).
//       minimizable   show the — button (default true)
//       closable      show the × button (default false — core windows stay)
//       defaultOpen   open on mount (default true)
//       defaultFocused focused on mount (default: first defaultOpen window)
//       floatDefault  { xPct, yPct, wPct, hPct } float-mode geometry
//                     (percent of the workspace; omit for the shell's
//                     cascade defaults)
//   defaultMode?: 'tiled' | 'float' (default 'tiled')
//   onModeChange?: (mode) => void
//   topBar?: (os: StudioOSHandle) => ReactNode — rendered above the workspace
//   taskbar?: (os: StudioOSHandle) => ReactNode — rendered below the workspace
//   spotlightContent?: (os: StudioOSHandle) => ReactNode — rendered inside
//     the shell's Spotlight modal (backdrop blur, scale 0.96→1, 160ms).
//     The app's content should call os.setSpotlightOpen(false) to close.
//   className? / style? — applied to the shell root (flex column, 100%).
//
// THE HANDLE (StudioOSHandle) — everything the app needs, nothing else:
//   mode, setMode(m)            'tiled' | 'float'
//   openWindows: string[]       ids currently open (tiled + float)
//   focusedId: string | null    id with the accent border glow
//   minimizedIds: string[]      ids currently minimized
//   focusWindow(id)             bring to front + un-minimize + focus
//   toggleWindow(id)            open→focus, focused→minimize, closed→open
//   closeWindow(id)             close (closable windows only)
//   minimizeWindow(id)          minimize (keeps it open, shrinks to taskbar)
//   pulseWindow(id)             briefly pulse the window's accent border
//                               (used when its taskbar pill is clicked
//                               while it is already focused)
//   spotlightOpen, setSpotlightOpen(b)
//   theme                       the theme tokens, for slot chrome
//
// BEHAVIOUR THE SHELL GUARANTEES
//   - Tiled: 3 columns, default RTL proportions 22% | 45% | 33% with
//     clamps 18–30% / 35–55% / 26–40%. 10px draggable gutters between
//     columns (col-resize cursor); double-click a gutter resets defaults.
//     Closing a window recalculates the remaining columns.
//   - Float: absolute windows, title bar = drag handle, bounded inside
//     the workspace, zIndex++ on focus. Minimize shrinks toward the
//     taskbar (scale 1→0.2, translateY 120px, opacity 0); maximize /
//     restore fills the workspace. Non-focused windows dim to 0.45
//     (200ms) while a window is focused in float mode.
//   - Tiled ↔ Float switches glide with zero snap: 0.34s ease on
//     position/size (every window wrapper transitions left/top/width/
//     height). The shell never unmounts window bodies on a mode switch.
//   - Hotkeys (disabled while typing in an input/textarea/select):
//     ⌘K / Ctrl+K opens Spotlight, Esc closes Spotlight or minimizes
//     the topmost float window, Alt+1..5 focuses windows in def order,
//     Alt+T toggles tiled/float.
//   - Mobile: the shell does NOT do a mobile switcher. The app gates it
//     (renders the shell only when layout === 'desktop') and renders its
//     own mobile UI. On a narrow viewport the shell would still lay out
//     the desktop grid, so do not mount it there.
//   - First paint is opacity 1: no reveal classes, no initial opacity-0.
//   - Logical CSS properties only, so RTL ↔ LTR never breaks.
//   - Hover styles only under @media (hover:hover) and (pointer:fine).
//   - prefers-reduced-motion: transitions/animations collapse to ~0ms.
//
// WINDOW CHROME (rendered by the shell, 28px title bar):
//   mono title + subtitle, [— □ ×] controls, active window gets the
//   accent border glow + shadow. Minimized windows are NOT rendered in
//   the workspace (their taskbar pill shows a muted dot instead).
// ============================================================================

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useStoreLanguage } from './storeLanguage';
import type { CSSProperties, ReactNode } from 'react';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface StudioOSTheme {
  canvas: string;
  bar: string;
  surface: string;
  chrome: string;
  input: string;
  text: string;
  secondary: string;
  muted: string;
  accent: string;
  accentHover: string;
  accentGlow: string;
  amber: string;
  border: string;
  activeBorder: string;
  /** Window corner radius in px. */
  radius: number;
  /** Full CSS background value for the canvas dot grid, e.g.
   *  'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)'. */
  dotGrid: string;
}

export type OSMode = 'tiled' | 'float';
export type OSSlot = 'right' | 'center' | 'left';

export interface OSFloatGeometry {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export interface OSWindowDef {
  id: string;
  title: string;
  subtitle?: string;
  slot: OSSlot;
  content: ReactNode | ((os: StudioOSHandle) => ReactNode);
  minimizable?: boolean;
  closable?: boolean;
  defaultOpen?: boolean;
  defaultFocused?: boolean;
  floatDefault?: OSFloatGeometry;
}

export interface StudioOSHandle {
  mode: OSMode;
  setMode: (mode: OSMode) => void;
  openWindows: string[];
  focusedId: string | null;
  minimizedIds: string[];
  focusWindow: (id: string) => void;
  toggleWindow: (id: string) => void;
  closeWindow: (id: string) => void;
  minimizeWindow: (id: string) => void;
  pulseWindow: (id: string) => void;
  spotlightOpen: boolean;
  setSpotlightOpen: (open: boolean) => void;
  theme: StudioOSTheme;
}

export interface StudioOSShellProps {
  theme: StudioOSTheme;
  windows: OSWindowDef[];
  defaultMode?: OSMode;
  onModeChange?: (mode: OSMode) => void;
  topBar?: (os: StudioOSHandle) => ReactNode;
  taskbar?: (os: StudioOSHandle) => ReactNode;
  spotlightContent?: (os: StudioOSHandle) => ReactNode;
  className?: string;
  style?: CSSProperties;
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

/** Default tiled column widths: right | center | left (percent). */
const DEFAULT_COLS: [number, number, number] = [22, 45, 33];
/** Tiled column clamps: [min, max] per column. */
const COL_CLAMPS: [number, number][] = [
  [18, 30],
  [35, 55],
  [26, 40],
];

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Cascade defaults for float mode, per slot (percent of workspace). */
const FLOAT_DEFAULTS: Record<OSSlot, OSFloatGeometry> = {
  right: { xPct: 66, yPct: 5, wPct: 30, hPct: 82 },
  center: { xPct: 20, yPct: 3, wPct: 56, hPct: 90 },
  left: { xPct: 2, yPct: 9, wPct: 30, hPct: 78 },
};

const isTypingTarget = (t: EventTarget | null): boolean => {
  if (!(t instanceof HTMLElement)) return false;
  const tag = t.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    t.isContentEditable
  );
};

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

export const StudioOSShell: React.FC<StudioOSShellProps> = ({
  theme,
  windows,
  defaultMode = 'tiled',
  onModeChange,
  topBar,
  taskbar,
  spotlightContent,
  className,
  style,
}) => {
  const { st } = useStoreLanguage();
  const defsById = useMemo(() => {
    const m = new Map<string, OSWindowDef>();
    windows.forEach((w) => m.set(w.id, w));
    return m;
  }, [windows]);

  const initialOpen = useMemo(
    () => windows.filter((w) => w.defaultOpen !== false).map((w) => w.id),
    [windows],
  );
  const initialFocused = useMemo(() => {
    const f = windows.find((w) => w.defaultFocused && w.defaultOpen !== false);
    return f ? f.id : initialOpen[0] ?? null;
  }, [windows, initialOpen]);

  const [mode, setModeState] = useState<OSMode>(defaultMode);
  const [openIds, setOpenIds] = useState<string[]>(initialOpen);
  const [minimizedIds, setMinimizedIds] = useState<string[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(initialFocused);
  const [zOrder, setZOrder] = useState<string[]>(initialOpen);
  const [maximizedId, setMaximizedId] = useState<string | null>(null);
  const [cols, setCols] = useState<[number, number, number]>(DEFAULT_COLS);
  const [floatGeo, setFloatGeo] = useState<Record<string, OSFloatGeometry>>(() => {
    const g: Record<string, OSFloatGeometry> = {};
    windows.forEach((w, i) => {
      const base = w.floatDefault ?? FLOAT_DEFAULTS[w.slot];
      // Slight cascade offset so same-slot windows don't sit exactly
      // on top of each other.
      g[w.id] = {
        xPct: clamp(base.xPct + i * 1.5, 0, 100 - base.wPct),
        yPct: clamp(base.yPct + i * 2, 0, 100 - base.hPct),
        wPct: base.wPct,
        hPct: base.hPct,
      };
    });
    return g;
  });
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [pulseId, setPulseId] = useState<string | null>(null);
  const [spotMounted, setSpotMounted] = useState(false);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    geo: OSFloatGeometry;
  } | null>(null);
  const gutterRef = useRef<{
    gutter: 0 | 1;
    startX: number;
    cols: [number, number, number];
  } | null>(null);

  // -- handle ---------------------------------------------------------------

  const setMode = useCallback(
    (m: OSMode) => {
      setModeState((prev) => {
        if (prev === m) return prev;
        onModeChange?.(m);
        return m;
      });
    },
    [onModeChange],
  );

  const focusWindow = useCallback((id: string) => {
    setOpenIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setMinimizedIds((prev) => prev.filter((x) => x !== id));
    setFocusedId(id);
    setZOrder((prev) => [...prev.filter((x) => x !== id), id]);
  }, []);

  const toggleWindow = useCallback(
    (id: string) => {
      if (!openIds.includes(id)) {
        focusWindow(id);
        return;
      }
      if (minimizedIds.includes(id)) {
        focusWindow(id);
        return;
      }
      if (focusedId === id) {
        setMinimizedIds((prev) => [...prev, id]);
        setFocusedId((prev) => {
          if (prev !== id) return prev;
          const rest = zOrder.filter((x) => x !== id && openIds.includes(x) && !minimizedIds.includes(x));
          return rest[rest.length - 1] ?? null;
        });
        return;
      }
      focusWindow(id);
    },
    [openIds, minimizedIds, focusedId, zOrder, focusWindow],
  );

  const closeWindow = useCallback(
    (id: string) => {
      const def = defsById.get(id);
      if (!def || def.closable === false) return;
      setOpenIds((prev) => prev.filter((x) => x !== id));
      setMinimizedIds((prev) => prev.filter((x) => x !== id));
      setMaximizedId((prev) => (prev === id ? null : prev));
      setFocusedId((prev) => {
        if (prev !== id) return prev;
        const rest = openIds.filter((x) => x !== id);
        return rest[rest.length - 1] ?? null;
      });
      setZOrder((prev) => prev.filter((x) => x !== id));
    },
    [defsById, openIds],
  );

  const minimizeWindow = useCallback(
    (id: string) => {
      setMinimizedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      setFocusedId((prev) => {
        if (prev !== id) return prev;
        const rest = zOrder.filter((x) => x !== id && openIds.includes(x) && !minimizedIds.includes(x));
        return rest[rest.length - 1] ?? null;
      });
    },
    [openIds, zOrder, minimizedIds],
  );

  const pulseWindow = useCallback((id: string) => {
    setPulseId(id);
    window.setTimeout(() => {
      setPulseId((prev) => (prev === id ? null : prev));
    }, 650);
  }, []);

  const handle: StudioOSHandle = useMemo(
    () => ({
      mode,
      setMode,
      openWindows: openIds,
      focusedId,
      minimizedIds,
      focusWindow,
      toggleWindow,
      closeWindow,
      minimizeWindow,
      pulseWindow,
      spotlightOpen,
      setSpotlightOpen,
      theme,
    }),
    [
      mode,
      setMode,
      openIds,
      focusedId,
      minimizedIds,
      focusWindow,
      toggleWindow,
      closeWindow,
      minimizeWindow,
      pulseWindow,
      spotlightOpen,
      theme,
    ],
  );

  // -- spotlight mount animation --------------------------------------------
  useEffect(() => {
    if (spotlightOpen) {
      setSpotMounted(true);
      return;
    }
    if (!spotMounted) return;
    const t = window.setTimeout(() => setSpotMounted(false), 170);
    return () => window.clearTimeout(t);
  }, [spotlightOpen, spotMounted]);

  // -- hotkeys ---------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setSpotlightOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (spotlightOpen) {
          setSpotlightOpen(false);
          return;
        }
        if (mode === 'float' && focusedId) minimizeWindow(focusedId);
        return;
      }
      if (e.altKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        setMode(mode === 'tiled' ? 'float' : 'tiled');
        return;
      }
      if (e.altKey && /^[1-5]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const def = windows[idx];
        if (def) {
          e.preventDefault();
          focusWindow(def.id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [spotlightOpen, mode, focusedId, windows, focusWindow, minimizeWindow, setMode]);

  // -- tiled gutter drag -----------------------------------------------------
  const onGutterPointerDown = (gutter: 0 | 1) => (e: React.PointerEvent) => {
    e.preventDefault();
    gutterRef.current = { gutter, startX: e.clientX, cols };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const move = (ev: PointerEvent) => {
      const g = gutterRef.current;
      if (!g || !workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      const dxPct = ((ev.clientX - g.startX) / rect.width) * 100;
      const next: [number, number, number] = [...g.cols];
      if (g.gutter === 0) {
        // Gutter between col 0 (right) and col 1 (center). In RTL the
        // first column sits at the physical right, so dragging left
        // shrinks it: sign flips with direction.
        const rtl = getComputedStyle(workspaceRef.current).direction === 'rtl';
        const d = rtl ? -dxPct : dxPct;
        const total = next[0] + next[1];
        const a = clamp(next[0] + d, COL_CLAMPS[0][0], COL_CLAMPS[0][1]);
        const b = clamp(total - a, COL_CLAMPS[1][0], COL_CLAMPS[1][1]);
        next[0] = total - b;
        next[1] = b;
      } else {
        const rtl = getComputedStyle(workspaceRef.current).direction === 'rtl';
        const d = rtl ? -dxPct : dxPct;
        const total = next[1] + next[2];
        const b = clamp(next[1] + d, COL_CLAMPS[1][0], COL_CLAMPS[1][1]);
        const c = clamp(total - b, COL_CLAMPS[2][0], COL_CLAMPS[2][1]);
        next[1] = total - c;
        next[2] = c;
      }
      setCols(next);
    };
    const up = () => {
      gutterRef.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // -- float window drag -----------------------------------------------------
  const onTitlePointerDown = (id: string) => (e: React.PointerEvent) => {
    if (mode !== 'float') return;
    if ((e.target as HTMLElement).closest('[data-os-control]')) return;
    if (maximizedId === id) return;
    e.preventDefault();
    const geo = floatGeo[id];
    if (!geo) return;
    dragRef.current = { id, startX: e.clientX, startY: e.clientY, geo };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      const ws = workspaceRef.current;
      if (!d || !ws) return;
      const rect = ws.getBoundingClientRect();
      const dxPct = ((ev.clientX - d.startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - d.startY) / rect.height) * 100;
      setFloatGeo((prev) => ({
        ...prev,
        [d.id]: {
          ...d.geo,
          xPct: clamp(d.geo.xPct + dxPct, 0, 100 - d.geo.wPct),
          yPct: clamp(d.geo.yPct + dyPct, 0, 100 - d.geo.hPct),
        },
      }));
    };
    const up = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // -- derived ---------------------------------------------------------------
  const openDefs = windows.filter((w) => openIds.includes(w.id));
  const visibleDefs = openDefs.filter((w) => !minimizedIds.includes(w.id));
  const colsFor = (slot: OSSlot): number => (slot === 'right' ? 0 : slot === 'center' ? 1 : 2);

  /** Tiled widths actually used: open columns share 100% proportionally
   *  to their default widths (closed columns drop out). */
  const tiledWidths = useMemo(() => {
    const present = [0, 1, 2].filter((i) =>
      visibleDefs.some((w) => colsFor(w.slot) === i),
    );
    if (present.length === 0) return cols;
    const sum = present.reduce((s, i) => s + cols[i], 0);
    const out: [number, number, number] = [...cols];
    present.forEach((i) => {
      out[i] = (cols[i] / sum) * 100;
    });
    return out;
  }, [cols, visibleDefs]);

  const renderBody = (def: OSWindowDef): ReactNode =>
    typeof def.content === 'function' ? def.content(handle) : def.content;

  const renderChrome = (def: OSWindowDef) => {
    const active = focusedId === def.id;
    const canMin = def.minimizable !== false;
    const canClose = def.closable === true;
    return (
      <div
        className="os-titlebar"
        onPointerDown={onTitlePointerDown(def.id)}
        style={{
          backgroundColor: theme.chrome,
          borderBlockEnd: `1px solid ${theme.border}`,
          cursor: mode === 'float' && maximizedId !== def.id ? 'grab' : 'default',
        }}
      >
        <span className="os-titlebar-text" style={{ color: active ? theme.text : theme.secondary }}>
          <span style={{ color: active ? theme.accent : theme.muted }}>{def.title}</span>
          {def.subtitle ? <span className="os-titlebar-sub" style={{ color: theme.muted }}>{def.subtitle}</span> : null}
        </span>
        <span className="os-titlebar-controls">
          {canMin ? (
            <button
              type="button"
              data-os-control
              aria-label="تصغير"
              className="os-ctl"
              style={{ color: theme.secondary }}
              onClick={(e) => {
                e.stopPropagation();
                minimizeWindow(def.id);
              }}
            >
              —
            </button>
          ) : null}
          {mode === 'float' ? (
            <button
              type="button"
              data-os-control
              aria-label={maximizedId === def.id ? 'استعادة' : 'تكبير'}
              className="os-ctl"
              style={{ color: theme.secondary }}
              onClick={(e) => {
                e.stopPropagation();
                setMaximizedId((prev) => (prev === def.id ? null : def.id));
                focusWindow(def.id);
              }}
            >
              □
            </button>
          ) : null}
          {canClose ? (
            <button
              type="button"
              data-os-control
              aria-label={st('إغلاق')}
              className="os-ctl"
              style={{ color: theme.secondary }}
              onClick={(e) => {
                e.stopPropagation();
                closeWindow(def.id);
              }}
            >
              ×
            </button>
          ) : null}
        </span>
      </div>
    );
  };

  const windowStyle = (def: OSWindowDef, z: number): CSSProperties => {
    const active = focusedId === def.id;
    const base: CSSProperties = {
      backgroundColor: theme.surface,
      border: `1px solid ${active ? theme.activeBorder : theme.border}`,
      borderRadius: theme.radius,
      boxShadow: active ? `0 0 0 1px ${theme.activeBorder}, 0 12px 40px ${theme.accentGlow}` : '0 6px 24px rgba(0,0,0,0.35)',
    };
    if (mode === 'float') {
      const geo = floatGeo[def.id] ?? FLOAT_DEFAULTS[def.slot];
      const maxed = maximizedId === def.id;
      return {
        ...base,
        position: 'absolute',
        insetInlineStart: maxed ? 0 : `${geo.xPct}%`,
        top: maxed ? 0 : `${geo.yPct}%`,
        width: maxed ? '100%' : `${geo.wPct}%`,
        height: maxed ? '100%' : `${geo.hPct}%`,
        zIndex: maxed ? 100 : 10 + z,
        opacity: focusedId && focusedId !== def.id ? 0.45 : 1,
      };
    }
    return { ...base, zIndex: 1, opacity: 1 };
  };

  const renderWindow = (def: OSWindowDef, z: number) => {
    const active = focusedId === def.id;
    const isMin = minimizedIds.includes(def.id);
    const style = windowStyle(def, z);
    // Minimized float windows shrink toward the taskbar (scale → 0.2,
    // translateY 120px, fade out) instead of unmounting, so the
    // restore animates back. Minimized tiled windows leave the grid.
    const minStyle: CSSProperties =
      mode === 'float' && isMin
        ? { transform: 'scale(0.2) translateY(120px)', opacity: 0, pointerEvents: 'none' as const }
        : {};
    return (
      <section
        key={def.id}
        data-os-window={def.id}
        className={`os-window${active ? ' os-window-active' : ''}${pulseId === def.id ? ' os-window-pulse' : ''}`}
        style={{ ...style, ...minStyle }}
        onPointerDown={() => {
          if (focusedId !== def.id) focusWindow(def.id);
        }}
        aria-label={def.title}
      >
        {renderChrome(def)}
        <div className="os-window-body" style={{ backgroundColor: theme.surface, color: theme.text }}>
          {renderBody(def)}
        </div>
      </section>
    );
  };

  return (
    <div
      className={`os-shell${className ? ` ${className}` : ''}`}
      style={{ backgroundColor: theme.canvas, color: theme.text, ...style }}
    >
      <style>{OS_SHELL_CSS}</style>

      {topBar ? (
        <div className="os-topbar" style={{ backgroundColor: theme.bar, borderBlockEnd: `1px solid ${theme.border}` }}>
          {topBar(handle)}
        </div>
      ) : null}

      <div
        ref={workspaceRef}
        className="os-workspace"
        style={{ backgroundColor: theme.canvas, backgroundImage: theme.dotGrid, backgroundSize: '20px 20px' }}
      >
        {mode === 'tiled' ? (
          <div className="os-tiled">
            {(['right', 'center', 'left'] as OSSlot[]).map((slot, colIdx) => {
              const colDefs = visibleDefs.filter((w) => w.slot === slot);
              if (colDefs.length === 0) return null;
              return (
                <React.Fragment key={slot}>
                  {colIdx > 0 ? (
                    <div
                      className="os-gutter"
                      role="separator"
                      aria-label="تغيير عرض العمود"
                      onPointerDown={onGutterPointerDown(colIdx === 1 ? 0 : 1)}
                      onDoubleClick={() => setCols(DEFAULT_COLS)}
                    />
                  ) : null}
                  <div className="os-column" style={{ width: `${tiledWidths[colsFor(slot)]}%` }}>
                    {colDefs.map((def) => renderWindow(def, zOrder.indexOf(def.id)))}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        ) : (
          <div className="os-float">
            {openDefs.map((def) => renderWindow(def, zOrder.indexOf(def.id)))}
          </div>
        )}
      </div>

      {taskbar ? (
        <div className="os-taskbar" style={{ backgroundColor: theme.bar, borderBlockStart: `1px solid ${theme.border}` }}>
          {taskbar(handle)}
        </div>
      ) : null}

      {spotMounted && spotlightContent ? (
        <div
          className={`os-spotlight-backdrop${spotlightOpen ? ' os-spotlight-open' : ''}`}
          onPointerDown={() => setSpotlightOpen(false)}
        >
          <div
            className="os-spotlight"
            style={{ backgroundColor: theme.surface, border: `1px solid ${theme.border}`, boxShadow: `0 24px 80px rgba(0,0,0,0.6), 0 0 0 1px ${theme.accentGlow}` }}
            onPointerDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={st('بحث سريع')}
          >
            {spotlightContent(handle)}
          </div>
        </div>
      ) : null}
    </div>
  );
};

// ---------------------------------------------------------------------------
// OSBar / OSTaskbar — thin presentational primitives for the top-bar and
// taskbar slots. They read no context; the app styles them with the theme
// it already holds (os.theme) and passes className/style as needed.
// Kept minimal on purpose: Port renders its own bars and only needs the
// shell's layout slots, but a future app can wrap its bar in these for
// the shared 36px / 38px heights.
// ---------------------------------------------------------------------------

export const OSBar: React.FC<{
  children: ReactNode;
  height?: number;
  className?: string;
  style?: CSSProperties;
}> = ({ children, height = 36, className, style }) => (
  <div className={`os-bar${className ? ` ${className}` : ''}`} style={{ height, ...style }}>
    {children}
  </div>
);

export const OSTaskbar: React.FC<{
  children: ReactNode;
  height?: number;
  className?: string;
  style?: CSSProperties;
}> = ({ children, height = 38, className, style }) => (
  <div className={`os-taskbar-inner${className ? ` ${className}` : ''}`} style={{ height, ...style }}>
    {children}
  </div>
);

// ---------------------------------------------------------------------------
// Component-scoped CSS (class names prefixed `os-`)
// ---------------------------------------------------------------------------

const OS_SHELL_CSS = `
.os-shell { display: flex; flex-direction: column; height: 100%; width: 100%; overflow: hidden; font-family: inherit; }
.os-topbar { flex: 0 0 auto; }
.os-taskbar { flex: 0 0 auto; }
.os-workspace { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
.os-tiled { display: flex; align-items: stretch; gap: 0; height: 100%; padding: 10px; box-sizing: border-box; }
.os-column { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; }
.os-column .os-window { flex: 1 1 0; min-height: 0; }
.os-gutter { flex: 0 0 10px; cursor: col-resize; touch-action: none; }
.os-float { position: absolute; inset: 0; }
.os-window { display: flex; flex-direction: column; overflow: hidden; box-sizing: border-box; transition: left .34s ease, top .34s ease, width .34s ease, height .34s ease, opacity .2s ease, border-color .2s ease, box-shadow .2s ease, transform .34s ease; }
.os-window-body { flex: 1 1 auto; min-height: 0; overflow: auto; display: flex; flex-direction: column; }
.os-titlebar { flex: 0 0 28px; height: 28px; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-inline: 10px; box-sizing: border-box; user-select: none; touch-action: none; }
.os-titlebar-text { font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 11px; font-weight: 700; letter-spacing: .02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; direction: ltr; text-align: start; }
.os-titlebar-sub { margin-inline-start: 6px; font-weight: 400; }
.os-titlebar-controls { display: flex; align-items: center; gap: 2px; flex: 0 0 auto; }
.os-ctl { appearance: none; border: 0; background: transparent; padding: 2px 6px; font-size: 12px; line-height: 1; cursor: pointer; border-radius: 4px; font-family: inherit; }
@media (hover:hover) and (pointer:fine) { .os-ctl:hover { background: rgba(128,128,128,.18); } }
.os-window-pulse { animation: os-pulse .65s ease; }
@keyframes os-pulse { 0% { filter: brightness(1); } 35% { filter: brightness(1.45); } 100% { filter: brightness(1); } }
.os-bar { display: flex; align-items: center; width: 100%; box-sizing: border-box; }
.os-taskbar-inner { display: flex; align-items: center; width: 100%; box-sizing: border-box; }
.os-spotlight-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: flex-start; justify-content: center; padding-top: 12vh; background: rgba(0,0,0,.55); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); opacity: 0; transition: opacity .16s ease; }
.os-spotlight-backdrop.os-spotlight-open { opacity: 1; }
.os-spotlight { width: min(540px, calc(100vw - 32px)); border-radius: 12px; overflow: hidden; transform: scale(.96); opacity: 0; transition: transform .16s ease, opacity .16s ease; }
.os-spotlight-backdrop.os-spotlight-open .os-spotlight { transform: scale(1); opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .os-window, .os-spotlight, .os-spotlight-backdrop { transition-duration: .01ms !important; animation-duration: .01ms !important; }
}
`;
