/**
 * Panel dedicado para gestionar descargas experimentales desde GitHub Releases (`alpha-latest`).
 * Permite inspeccionar el Pre-release compilado manualmente por GitHub Actions, seleccionar
 * categorías (WebAssembly `.wasm`, modelos `.glb` y audios `.ogg`), guardarlas en disco nativo
 * (o IndexedDB en navegador) y restaurar los activos estables empaquetados.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Code2,
  Cpu,
  Download,
  FileCode,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import {
  ALPHA_RELEASE_PAGE_URL,
  clearAlphaReleaseOverrides,
  hasAndroidNativeHttpBridge,
  inspectAlphaReleaseRemote,
  isAlphaReleaseWebActive,
  loadAlphaReleaseState,
  saveAlphaReleaseState,
  syncAlphaReleaseFromGithub,
  type AlphaReleaseProgress,
  type AlphaReleaseRemoteInfo,
  type AlphaReleaseState,
} from '../game/alphaReleaseUpdater';
import {
  fetchNativeStorageStats,
  type NativeStorageStats,
} from '../game/nativeStorageBridge';
import { formatBytesLabel, type AlphaReleaseCategory } from '../game/rules';
import { soundEngine } from '../audio/soundEngine';

interface AlphaReleasePanelProps {
  alphaReleaseWarning: string | null;
  usingAlphaReleaseWasm: boolean;
}

export const AlphaReleasePanel: React.FC<AlphaReleasePanelProps> = ({
  alphaReleaseWarning,
  usingAlphaReleaseWasm,
}) => {
  const [releaseState, setReleaseState] = useState<AlphaReleaseState>(() => loadAlphaReleaseState());
  const [storageStats, setStorageStats] = useState<NativeStorageStats | null>(null);
  const [remoteInfo, setRemoteInfo] = useState<AlphaReleaseRemoteInfo | null>(null);
  const [selectedCategories, setSelectedCategories] = useState<Record<AlphaReleaseCategory, boolean>>({
    wasm: true,
    web: true,
    scripts: true,
    models: true,
    audio: true,
  });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<AlphaReleaseProgress | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(alphaReleaseWarning);
  const [statusIsError, setStatusIsError] = useState(Boolean(alphaReleaseWarning));
  const [needsRestartHint, setNeedsRestartHint] = useState(false);

  useEffect(() => {
    void fetchNativeStorageStats().then(setStorageStats);
  }, []);

  const toggleCategory = (cat: AlphaReleaseCategory) => {
    soundEngine.playUiClick(false);
    setSelectedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleAcceptTerms = (accepted: boolean) => {
    soundEngine.playUiClick(false);
    const next = saveAlphaReleaseState({
      ...releaseState,
      acceptedTerms: accepted,
      enabled: accepted ? releaseState.enabled : false,
    });
    setReleaseState(next);
  };

  const handleToggleEnabled = (enabled: boolean) => {
    soundEngine.playUiClick(false);
    const next = saveAlphaReleaseState({
      ...releaseState,
      enabled: releaseState.acceptedTerms ? enabled : false,
    });
    setReleaseState(next);
  };

  const handleCheckRemote = async () => {
    if (busy) return;
    soundEngine.playUiClick(false);
    setBusy(true);
    setStatusMsg('Consultando Pre-release alpha-latest en GitHub...');
    setStatusIsError(false);
    try {
      const info = await inspectAlphaReleaseRemote();
      setRemoteInfo(info);
      const published = info.publishedAt
        ? new Date(info.publishedAt).toLocaleString('es-ES')
        : 'sin fecha';
      setStatusMsg(
        `Release "${info.title}" disponible (${info.assetCount} archivos · ${formatBytesLabel(info.totalBytes)} · ${published}).`
      );
      setStatusIsError(false);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
      setStatusIsError(true);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadRelease = async () => {
    if (!releaseState.acceptedTerms || busy) return;
    const activeCats = (['wasm', 'web', 'scripts', 'models', 'audio'] as AlphaReleaseCategory[]).filter(
      (c) => selectedCategories[c]
    );
    if (activeCats.length === 0) {
      setStatusMsg('Selecciona al menos una categoría (WASM, React/JS, scripts Lua, .glb o .ogg) para descargar.');
      setStatusIsError(true);
      return;
    }

    soundEngine.playUiClick(true);
    setBusy(true);
    setProgress({ completed: 0, total: 1, currentFile: 'alpha-manifest.json' });
    setStatusMsg('Descargando manifiesto y archivos nuevos desde alpha-latest...');
    setStatusIsError(false);

    try {
      const res = await syncAlphaReleaseFromGithub(activeCats, (p) => setProgress(p));
      setReleaseState(res.state);
      if (activeCats.includes('audio') && res.downloadedCount > 0) {
        await soundEngine.reloadSoundsWithAlphaOverrides();
      }
      void fetchNativeStorageStats().then(setStorageStats);
      const changedStartupAssets =
        res.downloadedCount > 0 &&
        (activeCats.includes('wasm') ||
          activeCats.includes('web') ||
          activeCats.includes('scripts') ||
          activeCats.includes('models'));
      setNeedsRestartHint(changedStartupAssets);
      const shaLabel = res.manifest.commitSha ? ` (${res.manifest.commitSha})` : '';
      const skippedText = res.skippedCount > 0 ? ` · ${res.skippedCount} sin cambios` : '';
      setStatusMsg(
        res.downloadedCount === 0
          ? `Todo al día (${res.skippedCount} archivos ya coinciden con alpha-latest${shaLabel}).`
          : `Descargados ${res.downloadedCount} archivos nuevos de alpha-latest${shaLabel}${skippedText}. ${
              changedStartupAssets
                ? 'Pulsa "Reiniciar motor" para aplicar .wasm / React .js / Lua / .glb.'
                : 'Audio .ogg aplicado en vivo.'
            }`
      );
      setStatusIsError(false);
    } catch (err) {
      setReleaseState(loadAlphaReleaseState());
      setStatusMsg(err instanceof Error ? err.message : String(err));
      setStatusIsError(true);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleRestoreBundled = async () => {
    if (busy) return;
    soundEngine.playUiClick(false);
    setBusy(true);
    try {
      const next = await clearAlphaReleaseOverrides();
      setReleaseState(next);
      await soundEngine.reloadSoundsWithAlphaOverrides();
      void fetchNativeStorageStats().then(setStorageStats);
      setNeedsRestartHint(usingAlphaReleaseWasm);
      setStatusMsg('Binarios experimentales eliminados. Se usarán los archivos estables empaquetados.');
      setStatusIsError(false);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
      setStatusIsError(true);
    } finally {
      setBusy(false);
    }
  };

  const alphaWebActive = isAlphaReleaseWebActive();
  const activeModeLabel =
    usingAlphaReleaseWasm || alphaWebActive
      ? [alphaWebActive ? 'React/JS' : null, usingAlphaReleaseWasm ? 'WASM' : null]
          .filter(Boolean)
          .join(' + ') + ' Alpha activos'
      : releaseState.enabled && releaseState.installedFiles.length > 0
        ? 'Descargado (requiere reinicio)'
        : 'Binarios Estables Empaquetados';

  const nativeDownloadReady = hasAndroidNativeHttpBridge();

  return (
    <div className="engine-panel p-5 sm:p-6 flex flex-col gap-4">
      <div className="border border-sky-500/40 bg-sky-950/25 p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-slate-200 leading-relaxed">
          <div className="font-bold text-sky-300 uppercase tracking-wide mb-1">
            Canal Experimental Alpha Release · tag alpha-latest
          </div>
          <p>
            Descarga únicamente los archivos nuevos o modificados compilados manualmente en GitHub Actions
            (motor Rust <span className="font-mono-tabular text-amber-300">.wasm</span>, interfaz React{' '}
            <span className="font-mono-tabular text-amber-300">.js/.css</span>, scripts{' '}
            <span className="font-mono-tabular text-amber-300">.lua/.json</span>, modelos{' '}
            <span className="font-mono-tabular text-amber-300">.glb</span> y audio{' '}
            <span className="font-mono-tabular text-amber-300">.ogg</span>) desde{' '}
            <a
              href={ALPHA_RELEASE_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-sky-300 hover:text-sky-200"
            >
              releases/tag/alpha-latest
            </a>
            .
          </p>
          {!nativeDownloadReady && (
            <p className="text-amber-300/90 mt-1.5 text-xs">
              Modo navegador web detectado: puedes consultar la disponibilidad del Release aquí; la descarga
              directa de binarios sin bloqueos CORS funciona nativamente dentro del APK de Android.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-slate-900/70 border border-white/10 p-3.5">
        <div>
          <span className="text-slate-400 block uppercase tracking-wider">Estado binario</span>
          <span className="font-semibold text-slate-100">{activeModeLabel}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase tracking-wider">Última descarga Release</span>
          <span className="font-mono-tabular text-slate-100">
            {releaseState.lastSyncIso
              ? `${new Date(releaseState.lastSyncIso).toLocaleString('es-ES')}${
                  releaseState.lastCommitSha ? ` · ${releaseState.lastCommitSha}` : ''
                }`
              : 'Sin descargas todavía'}
          </span>
        </div>
        <div>
          <span className="text-slate-400 flex items-center gap-1 uppercase tracking-wider">
            <HardDrive className="w-3.5 h-3.5 text-sky-400" />
            <span>Paquete instalado</span>
          </span>
          <span className="font-mono-tabular text-slate-100">
            {releaseState.installedFiles.length > 0
              ? `${releaseState.installedFiles.length} arch. (${formatBytesLabel(releaseState.installedBytes)})`
              : storageStats
                ? `${storageStats.backend === 'tauri-fs' ? 'Nativo APK' : 'Web Local'} · 0 binarios`
                : 'Sin binarios'}
          </span>
        </div>
      </div>

      {/* Selector de paquetes a descargar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <label className="flex items-center gap-2.5 p-3 bg-slate-900/60 border border-white/10 cursor-pointer select-none text-xs">
          <input
            type="checkbox"
            checked={selectedCategories.wasm}
            onChange={() => toggleCategory('wasm')}
            className="w-4 h-4 accent-amber-500 cursor-pointer"
          />
          <Cpu className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-slate-200 font-semibold">Núcleo Rust (.wasm)</span>
        </label>

        <label className="flex items-center gap-2.5 p-3 bg-slate-900/60 border border-white/10 cursor-pointer select-none text-xs">
          <input
            type="checkbox"
            checked={selectedCategories.web}
            onChange={() => toggleCategory('web')}
            className="w-4 h-4 accent-amber-500 cursor-pointer"
          />
          <Code2 className="w-4 h-4 text-violet-400 shrink-0" />
          <span className="text-slate-200 font-semibold">React / UI (.js/.css)</span>
        </label>

        <label className="flex items-center gap-2.5 p-3 bg-slate-900/60 border border-white/10 cursor-pointer select-none text-xs">
          <input
            type="checkbox"
            checked={selectedCategories.scripts}
            onChange={() => toggleCategory('scripts')}
            className="w-4 h-4 accent-amber-500 cursor-pointer"
          />
          <FileCode className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="text-slate-200 font-semibold">Scripts Lua &amp; Mapa</span>
        </label>

        <label className="flex items-center gap-2.5 p-3 bg-slate-900/60 border border-white/10 cursor-pointer select-none text-xs">
          <input
            type="checkbox"
            checked={selectedCategories.models}
            onChange={() => toggleCategory('models')}
            className="w-4 h-4 accent-amber-500 cursor-pointer"
          />
          <Box className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="text-slate-200 font-semibold">Modelos 3D (.glb)</span>
        </label>

        <label className="flex items-center gap-2.5 p-3 bg-slate-900/60 border border-white/10 cursor-pointer select-none text-xs">
          <input
            type="checkbox"
            checked={selectedCategories.audio}
            onChange={() => toggleCategory('audio')}
            className="w-4 h-4 accent-amber-500 cursor-pointer"
          />
          <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-slate-200 font-semibold">Audio Táctico (.ogg)</span>
        </label>
      </div>

      <label className="flex items-start gap-3 p-3 bg-slate-900/60 border border-white/10 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={releaseState.acceptedTerms}
          onChange={(e) => handleAcceptTerms(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-amber-500 cursor-pointer"
        />
        <span className="text-xs sm:text-sm text-slate-200">
          Acepto descargar compilaciones experimentales desde el Pre-release alpha-latest (
          <span className="font-mono-tabular">.wasm</span>, React{' '}
          <span className="font-mono-tabular">.js/.css</span>, <span className="font-mono-tabular">.glb</span>{' '}
          y <span className="font-mono-tabular">.ogg</span>) sabiendo que pueden contener fallos antes de la
          versión estable.
        </span>
      </label>

      <label
        className={`flex items-start gap-3 p-3 bg-slate-900/40 border border-white/10 select-none ${
          releaseState.acceptedTerms ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
        }`}
      >
        <input
          type="checkbox"
          disabled={!releaseState.acceptedTerms}
          checked={releaseState.enabled}
          onChange={(e) => handleToggleEnabled(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-sky-400"
        />
        <span className="text-xs sm:text-sm text-slate-300">
          Activar Alpha automático al arrancar: busca y descarga lo último de{' '}
          <span className="font-mono-tabular text-sky-300">alpha-latest</span> antes de iniciar la app y
          reinicia el motor automáticamente si hubo cambios en WebAssembly (.wasm).
        </span>
      </label>

      {progress && (
        <div className="p-3 border border-sky-500/30 bg-slate-900/80 text-xs flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-slate-200 font-mono-tabular">
            <span>Descargando: {progress.currentFile}</span>
            <span>
              {progress.completed}/{progress.total}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all"
              style={{ width: `${Math.round((progress.completed / Math.max(1, progress.total)) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {remoteInfo && !statusMsg && (
        <div className="p-3 text-xs border border-sky-500/30 bg-sky-950/20 text-sky-200">
          {remoteInfo.title} · {remoteInfo.assetCount} archivos ({formatBytesLabel(remoteInfo.totalBytes)})
        </div>
      )}

      {statusMsg && (
        <div
          className={`p-3 text-xs border flex flex-wrap items-center justify-between gap-2 ${
            statusIsError
              ? 'border-red-500/40 bg-red-950/35 text-red-200'
              : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
          }`}
        >
          <span>{statusMsg}</span>
          {needsRestartHint && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="engine-btn px-3 py-1.5 text-xs font-bold text-amber-300 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reiniciar motor</span>
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRestoreBundled()}
            className="engine-btn px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-200 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4 text-sky-400" />
            <span>RESTAURAR ESTABLES</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCheckRemote()}
            className="engine-btn px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-200 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-4 h-4 text-amber-400" />
            <span>VERIFICAR RELEASE</span>
          </button>
        </div>

        <button
          type="button"
          disabled={!releaseState.acceptedTerms || busy}
          onClick={() => void handleDownloadRelease()}
          className="engine-btn-primary px-5 py-2.5 flex items-center gap-2 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Download className="w-4 h-4" />
          <span>{busy ? 'DESCARGANDO RELEASE...' : 'DESCARGAR ALPHA-LATEST'}</span>
        </button>
      </div>
    </div>
  );
};
