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
} from './game/alphaReleaseUpdater';

async function bootstrap() {
  const win = window as Window & {__METROPOLITANO_ALPHA_BOOTED__?: boolean};

  if (!win.__METROPOLITANO_ALPHA_BOOTED__) {
    try {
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

  const {default: App} = await import('./App.tsx');
  createRoot(document.getElementById('root')!).render(<App />);
}

void bootstrap();
