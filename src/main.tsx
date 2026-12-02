import {createRoot} from 'react-dom/client';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/ibm-plex-mono/700.css';
import './index.css';
import {
  hydrateAlphaReleaseFromDisk,
  loadActiveAlphaReleaseBinary,
  markAlphaReleaseFallbackError,
  syncAlphaReleaseBeforeBoot,
  type AlphaReleaseProgress,
} from './game/alphaReleaseUpdater';
import {
  hydrateAlphaRawFromNativeDisk,
  syncAlphaRawFromGithub,
} from './game/alphaRawUpdater';

function renderPreBootAlphaOverlay(
  rootEl: HTMLElement,
  headline: string,
  detail: string,
  percent?: number
) {
  let box = rootEl.querySelector<HTMLElement>('[data-alpha-preboot="true"]');
  if (!box) {
    rootEl.replaceChildren();
    box = document.createElement('div');
    box.dataset.alphaPreboot = 'true';
    box.className =
      'min-h-screen w-full bg-[#0B0E12] text-slate-100 flex items-center justify-center p-6 font-sans';

    const card = document.createElement('div');
    card.className =
      'w-full max-w-md border border-amber-500/35 bg-slate-900/90 p-5 flex flex-col gap-3 shadow-2xl';

    const badge = document.createElement('div');
    badge.className =
      'text-[11px] font-mono font-bold uppercase tracking-[0.18em] text-amber-400';
    badge.textContent = 'CANAL ALPHA · SINCRONIZACIÓN PREVIA';

    const titleEl = document.createElement('div');
    titleEl.dataset.alphaTitle = 'true';
    titleEl.className = 'text-base font-bold text-white tracking-wide';

    const detailEl = document.createElement('div');
    detailEl.dataset.alphaDetail = 'true';
    detailEl.className = 'text-xs font-mono text-slate-300 leading-relaxed break-words';

    const track = document.createElement('div');
    track.className = 'w-full h-1.5 bg-slate-800 overflow-hidden mt-1';
    const fill = document.createElement('div');
    fill.dataset.alphaBar = 'true';
    fill.className = 'h-full bg-amber-400 transition-all duration-150';
    fill.style.width = '18%';
    track.appendChild(fill);

    card.append(badge, titleEl, detailEl, track);
    box.appendChild(card);
    rootEl.appendChild(box);
  }

  const titleEl = box.querySelector<HTMLElement>('[data-alpha-title="true"]');
  const detailEl = box.querySelector<HTMLElement>('[data-alpha-detail="true"]');
  const fillEl = box.querySelector<HTMLElement>('[data-alpha-bar="true"]');
  if (titleEl) titleEl.textContent = headline;
  if (detailEl) detailEl.textContent = detail;
  if (fillEl && typeof percent === 'number') {
    fillEl.style.width = `${Math.max(8, Math.min(100, Math.round(percent)))}%`;
  }
}

async function runPreBootAlphaSync(rootEl: HTMLElement): Promise<boolean> {
  const [relState, rawState] = await Promise.all([
    hydrateAlphaReleaseFromDisk(),
    hydrateAlphaRawFromNativeDisk(),
  ]);

  const relActive = Boolean(relState.acceptedTerms && relState.enabled);
  const rawActive = Boolean(rawState.acceptedTerms && rawState.enabled);
  if (!relActive && !rawActive) {
    return false;
  }

  renderPreBootAlphaOverlay(
    rootEl,
    'Comprobando últimas novedades Alpha...',
    'Verificando manifiesto y scripts antes de iniciar el motor 3D.',
    20
  );

  const tasks: Array<Promise<void>> = [];
  let shouldRestartEngine = false;
  let restartReason = 'Actualización Alpha instalada — Reiniciando motor...';

  if (relActive) {
    tasks.push(
      syncAlphaReleaseBeforeBoot((p: AlphaReleaseProgress) => {
        const pct = 20 + Math.round((p.completed / Math.max(1, p.total)) * 75);
        renderPreBootAlphaOverlay(
          rootEl,
          'Descargando actualización Alpha...',
          `${p.currentFile} (${p.completed}/${p.total})`,
          pct
        );
      }).then((report) => {
        if (report.wasmChanged) {
          const guardKey = `metropolitano_alpha_wasm_${report.commitSha ?? 'latest'}`;
          let alreadyRestarted = false;
          try {
            alreadyRestarted = window.sessionStorage.getItem(guardKey) === '1';
            if (!alreadyRestarted) {
              window.sessionStorage.setItem(guardKey, '1');
            }
          } catch {
            // Ignorar si sessionStorage está restringido
          }
          if (!alreadyRestarted) {
            shouldRestartEngine = true;
            restartReason = 'Núcleo WebAssembly Alpha actualizado — Reiniciando motor...';
          }
        }
      })
    );
  }

  if (rawActive) {
    tasks.push(
      Promise.race([
        syncAlphaRawFromGithub().then(() => undefined),
        new Promise<void>((resolve) => window.setTimeout(resolve, 5500)),
      ]).catch(() => undefined)
    );
  }

  await Promise.all(tasks);

  if (shouldRestartEngine) {
    renderPreBootAlphaOverlay(rootEl, 'Reiniciando motor Alpha...', restartReason, 100);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 350));
    window.location.reload();
    return true;
  }

  return false;
}

async function bootstrap() {
  const win = window as Window & {__METROPOLITANO_ALPHA_BOOTED__?: boolean};
  const rootEl = document.getElementById('root')!;

  if (!win.__METROPOLITANO_ALPHA_BOOTED__) {
    try {
      const restarting = await runPreBootAlphaSync(rootEl);
      if (restarting) return;

      const state = await hydrateAlphaReleaseFromDisk();
      if (state.acceptedTerms && state.enabled && state.installedFiles.includes('web/alpha-app.js')) {
        const [jsBytes, cssBytes] = await Promise.all([
          loadActiveAlphaReleaseBinary('web/alpha-app.js'),
          loadActiveAlphaReleaseBinary('web/alpha-app.css'),
        ]);

        if (jsBytes && jsBytes.byteLength > 0) {
          if (cssBytes && cssBytes.byteLength > 0) {
            const cssText = new TextDecoder('utf-8').decode(cssBytes);
            const styleEl = document.createElement('style');
            styleEl.dataset.alphaReleaseCss = 'true';
            styleEl.textContent = cssText;
            document.head.appendChild(styleEl);
          }

          const jsBlob = new Blob([jsBytes.slice().buffer], {type: 'application/javascript'});
          const blobUrl = URL.createObjectURL(jsBlob);
          win.__METROPOLITANO_ALPHA_BOOTED__ = true;
          try {
            await import(/* @vite-ignore */ blobUrl);
            return;
          } finally {
            URL.revokeObjectURL(blobUrl);
          }
        }
      }
    } catch (err) {
      win.__METROPOLITANO_ALPHA_BOOTED__ = false;
      document.querySelectorAll('style[data-alpha-release-css="true"]').forEach((el) => el.remove());
      await markAlphaReleaseFallbackError(
        `El paquete React/JS de alpha-latest falló (${err instanceof Error ? err.message : String(err)}); se restauró la interfaz estable.`
      );
    }
  }

  rootEl.replaceChildren();
  const {default: App} = await import('./App.tsx');
  createRoot(rootEl).render(<App />);
}

void bootstrap();
