/**
 * Pestaña del canal experimental Alpha Tester (GitHub Raw).
 * Permite descargar y aplicar en vivo Lua 5.5 y colisionadores desde la rama main de GitHub,
 * consultar uso en disco nativo y restaurar la versión estable empaquetada.
 */

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Download, HardDrive, RotateCcw } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';
import {
  clearAlphaRawOverrides,
  GITHUB_REPO_URL,
  loadAlphaRawState,
  saveAlphaRawState,
  syncAlphaRawFromGithub,
  type AlphaRawState,
} from '../../game/alphaRawUpdater';
import {
  fetchNativeStorageStats,
  type NativeStorageStats,
} from '../../game/nativeStorageBridge';
import type { LuaSourceMode } from '../../lua/luaRuntime';

interface AlphaRawTabProps {
  luaSourceMode: LuaSourceMode;
  alphaWarning: string | null;
  onApplyLua: (weaponsCode: string, rulesCode: string) => Promise<string | null>;
  onApplyAlphaColliders: (collidersJson: string | null) => void;
  onRestoreBundledLua: () => Promise<{ weaponsSource: string; rulesSource: string } | null>;
  onSyncedLuaSources: (weaponsCode: string, rulesCode: string) => void;
}

export const AlphaRawTab: React.FC<AlphaRawTabProps> = ({
  luaSourceMode,
  alphaWarning,
  onApplyLua,
  onApplyAlphaColliders,
  onRestoreBundledLua,
  onSyncedLuaSources,
}) => {
  const [alphaState, setAlphaState] = useState<AlphaRawState>(() => loadAlphaRawState());
  const [alphaBusy, setAlphaBusy] = useState(false);
  const [alphaStatusMsg, setAlphaStatusMsg] = useState<string | null>(alphaWarning);
  const [alphaStatusIsError, setAlphaStatusIsError] = useState(Boolean(alphaWarning));
  const [storageStats, setStorageStats] = useState<NativeStorageStats | null>(null);

  useEffect(() => {
    void fetchNativeStorageStats().then(setStorageStats);
  }, []);

  const handleAcceptTermsChange = (accepted: boolean) => {
    soundEngine.playUiClick(false);
    const next = saveAlphaRawState({
      ...alphaState,
      acceptedTerms: accepted,
      enabled: accepted ? alphaState.enabled : false,
    });
    setAlphaState(next);
  };

  const handleToggleAutoAlpha = (enabled: boolean) => {
    soundEngine.playUiClick(false);
    const next = saveAlphaRawState({
      ...alphaState,
      enabled: alphaState.acceptedTerms ? enabled : false,
    });
    setAlphaState(next);
  };

  const handleSyncAlphaRaw = async () => {
    if (!alphaState.acceptedTerms || alphaBusy) return;
    soundEngine.playUiClick(true);
    setAlphaBusy(true);
    setAlphaStatusMsg('Descargando últimos scripts desde GitHub Raw (rama main)...');
    setAlphaStatusIsError(false);

    try {
      const result = await syncAlphaRawFromGithub();
      const luaErr = await onApplyLua(result.weaponsLua, result.rulesLua);
      if (luaErr) {
        const updated = saveAlphaRawState({
          ...result.state,
          lastError: luaErr,
        });
        setAlphaState(updated);
        setAlphaStatusMsg(
          `Descargado, pero Lua 5.5 rechazó el script experimental: ${luaErr}. Puedes restaurar la versión estable.`
        );
        setAlphaStatusIsError(true);
      } else {
        onSyncedLuaSources(result.weaponsLua, result.rulesLua);
        onApplyAlphaColliders(result.collidersJson);
        setAlphaState(result.state);
        void fetchNativeStorageStats().then(setStorageStats);
        const shaLabel = result.commitSha ? ` · commit ${result.commitSha}` : '';
        const msgLabel = result.commitMessage ? ` ("${result.commitMessage}")` : '';
        setAlphaStatusMsg(
          `Parche Alpha Raw descargado y aplicado en caliente${shaLabel}${msgLabel}.`
        );
        setAlphaStatusIsError(false);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setAlphaState(loadAlphaRawState());
      setAlphaStatusMsg(message);
      setAlphaStatusIsError(true);
    } finally {
      setAlphaBusy(false);
    }
  };

  const handleRestoreStable = async () => {
    if (alphaBusy) return;
    soundEngine.playUiClick(false);
    setAlphaBusy(true);
    try {
      const next = await clearAlphaRawOverrides();
      setAlphaState(next);
      const bundled = await onRestoreBundledLua();
      onApplyAlphaColliders(null);
      if (bundled) {
        onSyncedLuaSources(bundled.weaponsSource, bundled.rulesSource);
      }
      void fetchNativeStorageStats().then(setStorageStats);
      setAlphaStatusMsg('Versión estable local restaurada correctamente.');
      setAlphaStatusIsError(false);
    } catch (err) {
      setAlphaStatusMsg(err instanceof Error ? err.message : String(err));
      setAlphaStatusIsError(true);
    } finally {
      setAlphaBusy(false);
    }
  };

  const activeSourceLabel =
    luaSourceMode === 'alpha-raw'
      ? 'Alpha Raw (GitHub main)'
      : luaSourceMode === 'alpha-fallback'
        ? 'Estable Local (respaldo tras fallo Alpha)'
        : 'Estable Empaquetada';

  return (
    <div className="engine-panel p-5 sm:p-6 flex flex-col gap-4">
      <div className="border border-amber-500/40 bg-amber-950/25 p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-slate-200 leading-relaxed">
          <div className="font-bold text-amber-300 uppercase tracking-wide mb-1">
            Canal Experimental Alpha Tester · GitHub Raw
          </div>
          <p>
            Al unirte como Alpha Tester puedes descargar archivos en vivo (scripts Lua 5.5 de armas,
            reglas de combate y colisiones del mapa) directamente desde la rama{' '}
            <span className="font-mono-tabular text-amber-300">main</span> de{' '}
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-sky-300 hover:text-sky-200"
            >
              github.com/LuisAlejandro544/Poly
            </a>{' '}
            sin reinstalar el APK.
          </p>
          <p className="text-slate-300 mt-1.5">
            Estás sujeto a cambios experimentales que pueden romper partidas o presentar errores antes
            de llegar a la versión estable, pero probarás las novedades primero que todos.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-slate-900/70 border border-white/10 p-3.5">
        <div>
          <span className="text-slate-400 block uppercase tracking-wider">Canal activo</span>
          <span className="font-semibold text-slate-100">{activeSourceLabel}</span>
        </div>
        <div>
          <span className="text-slate-400 block uppercase tracking-wider">Última sincronización Raw</span>
          <span className="font-mono-tabular text-slate-100">
            {alphaState.lastSyncIso
              ? `${new Date(alphaState.lastSyncIso).toLocaleString('es-ES')}${
                  alphaState.lastCommitSha ? ` · ${alphaState.lastCommitSha}` : ''
                }`
              : 'Sin descargas todavía'}
          </span>
        </div>
        <div>
          <span className="text-slate-400 flex items-center gap-1 uppercase tracking-wider">
            <HardDrive className="w-3.5 h-3.5 text-sky-400" />
            <span>Disco / Caché</span>
          </span>
          <span className="font-mono-tabular text-slate-100">
            {storageStats
              ? `${storageStats.backend === 'tauri-fs' ? 'Nativo APK' : 'Web Local'} · ${storageStats.fileCount} arch. (${Math.max(1, Math.round(storageStats.totalBytes / 1024))} KB)`
              : 'Calculando...'}
          </span>
        </div>
      </div>

      <label className="flex items-start gap-3 p-3 bg-slate-900/60 border border-white/10 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={alphaState.acceptedTerms}
          onChange={(e) => handleAcceptTermsChange(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-amber-500 cursor-pointer"
        />
        <span className="text-xs sm:text-sm text-slate-200">
          Acepto ser Alpha Tester y comprendo que descargar archivos en crudo (Raw) desde GitHub puede
          provocar fallos o cambios sin previo aviso.
        </span>
      </label>

      <label
        className={`flex items-start gap-3 p-3 bg-slate-900/40 border border-white/10 select-none ${
          alphaState.acceptedTerms ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
        }`}
      >
        <input
          type="checkbox"
          disabled={!alphaState.acceptedTerms}
          checked={alphaState.enabled}
          onChange={(e) => handleToggleAutoAlpha(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-sky-400"
        />
        <span className="text-xs sm:text-sm text-slate-300">
          Activar Alpha Raw al iniciar: descarga automáticamente los últimos scripts Lua y colisiones desde
          GitHub Raw antes de iniciar la app.
        </span>
      </label>

      {alphaStatusMsg && (
        <div
          className={`p-3 text-xs border ${
            alphaStatusIsError
              ? 'border-red-500/40 bg-red-950/35 text-red-200'
              : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
          }`}
        >
          {alphaStatusMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          disabled={alphaBusy}
          onClick={() => void handleRestoreStable()}
          className="engine-btn px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-200 cursor-pointer disabled:opacity-50"
        >
          <RotateCcw className="w-4 h-4 text-sky-400" />
          <span>RESTAURAR VERSIÓN ESTABLE</span>
        </button>

        <button
          type="button"
          disabled={!alphaState.acceptedTerms || alphaBusy}
          onClick={() => void handleSyncAlphaRaw()}
          className="engine-btn-primary px-5 py-2.5 flex items-center gap-2 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Download className="w-4 h-4" />
          <span>{alphaBusy ? 'DESCARGANDO RAW...' : 'DESCARGAR DESDE GITHUB RAW'}</span>
        </button>
      </div>
    </div>
  );
};
