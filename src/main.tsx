import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { LanguageProvider } from './i18n'
import { registerServiceWorker } from './lib/register-sw'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { installPreloadErrorRecovery } from './lib/chunkReload'
import { installTelemetry } from './lib/telemetry'
import {
  markBuildVersionSeen,
  migrateLegacyLocalStorage,
  upgradeSnapshotState,
} from './lib/dataLossGuards'

// Module 5 zero-data-loss boot guards (never block or break boot):
// 1. Union any legacy localStorage keys into the canonical keys
//    (non-destructive; legacy keys are kept). Synchronous and tiny,
//    so canonical data is complete before the app first reads it.
try {
  migrateLegacyLocalStorage()
} catch {
  // Migrator is internally guarded; boot must proceed regardless.
}
// 2. First boot after a BUILD_VERSION change with real data on this
//    device: take an automatic pre-upgrade backup snapshot
//    (trigger_type 'auto_upgrade_guard'). Fire-and-forget dynamic
//    import so admin backup code stays out of the boot path.
try {
  const { state } = upgradeSnapshotState()
  if (state === 'upgrade-with-data') {
    void import('./lib/admin/backups')
      .then((m) => m.maybePreUpgradeBackup())
      .catch(() => undefined)
  } else if (state === 'first-boot' || state === 'upgrade-no-data') {
    markBuildVersionSeen()
  }
} catch {
  // Snapshot guard must never break boot.
}

// PWA (Task C): register /sw.js after load, platform routes only
// (register-sw.ts skips store/demo landings and dev builds).
registerServiceWorker();

// PWA-01: a lazy chunk 404ing after a deploy reloads ONCE (guarded)
// instead of white-screening the open tab. Installed before render
// so even the first route chunk is covered.
installPreloadErrorRecovery();

// TEL-1: scrubbed client error telemetry (no PII — see telemetry.ts).
installTelemetry();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </AppErrorBoundary>
  </StrictMode>,
)
