/**
 * Componente raíz del juego "Metropolitano: Operación Táctica 3D".
 * Orquesta el contenedor WebGL aislado de `FpsEngine`, los hooks de entorno/Android
 * (`useAndroidBridge`, `useViewportEnv`) y la navegación entre pantallas.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { FpsEngine } from './game/fpsEngine';
import { FALLBACK_WEAPONS, INITIAL_HUD, INITIAL_SETTINGS } from './game/defaults';
import type {
  GameSettings,
  HudSnapshot,
  LoadProgressState,
  ScreenState,
  SectorId,
  VirtualInputState,
} from './game/types';
import type { WeaponId } from './lua/luaRuntime';
import { TitleScreen } from './components/TitleScreen';
import { MatchSetupScreen } from './components/MatchSetupScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { ArmoryScreen } from './components/ArmoryScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { ControlsModal } from './components/ControlsModal';
import { PlayingHUD } from './components/PlayingHUD';
import { MatchEndModal, PauseModal } from './components/GameModals';
import { getBotDifficultyProfile } from './game/rules';
import {
  hydrateSettingsFromNativeDisk,
  loadSettingsSync,
  savePersistedSettings,
} from './game/settingsStorage';
import { useAndroidBridge, useViewportEnv } from './hooks/useAndroidBridge';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FpsEngine | null>(null);
  const readyPromiseRef = useRef<Promise<void> | null>(null);

  const [screenState, setScreenState] = useState<ScreenState>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettingsSync(INITIAL_SETTINGS));
  const [loadProgress, setLoadProgress] = useState<LoadProgressState>({
    percent: 5,
    stageLabel: 'Preparando Motor 3D',
    detailLabel: 'Inicializando WebGL y recursos...',
  });
  const [showControlsModal, setShowControlsModal] = useState(false);
  const [armoryWeapon, setArmoryWeapon] = useState<WeaponId>('ak47');
  const [assetsReady, setAssetsReady] = useState(false);
  const [portraitDismissed, setPortraitDismissed] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const { isTouchDevice, isPortrait } = useViewportEnv();

  const closeControlsModal = useCallback(() => {
    setShowControlsModal(false);
  }, []);

  useAndroidBridge(engineRef, screenState, showControlsModal, closeControlsModal);

  // Montar motor WebGL una sola vez
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const forceTouch = params.get('touch') === '1';
    const loadedSync = loadSettingsSync(INITIAL_SETTINGS);
    const bootSettings: GameSettings = forceTouch
      ? { ...loadedSync, touchMode: 'always' }
      : loadedSync;
    setSettings(bootSettings);
    document.body.dataset.state = autostart ? 'loading' : 'title';

    const engine = new FpsEngine(mount, bootSettings, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onScreenStateChange: (next) => setScreenState(next),
      onLoadProgress: (p) => setLoadProgress(p),
    });
    engineRef.current = engine;

    void hydrateSettingsFromNativeDisk(INITIAL_SETTINGS).then((diskSettings) => {
      const resolved = forceTouch
        ? { ...diskSettings, touchMode: 'always' as const }
        : diskSettings;
      setSettings(resolved);
      engine.updateSettings(resolved);
    });

    const bootPromise = engine
      .initializeCoreAssets()
      .then(() => {
        setAssetsReady(true);
        if (autostart) {
          engine.startNewMatch();
        }
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : String(err));
      });
    readyPromiseRef.current = bootPromise;

    if (autostart) {
      engine.setScreenState('loading');
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handlePlay = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    engine.setScreenState('loading');
    if (!assetsReady && readyPromiseRef.current) {
      setLoadProgress({
        percent: 45,
        stageLabel: 'Preparando Despliegue',
        detailLabel: 'Sincronizando modelos Blender, Rust WASM y Lua 5.5...',
      });
      await readyPromiseRef.current;
    }

    if (settings.gameMode === 'conquest64') {
      await engine.ensureConquestMapLoaded();
      await new Promise((r) => window.setTimeout(r, 150));
    } else {
      setLoadProgress({
        percent: 65,
        stageLabel: 'Desplegando Escuadrones en Metropolitano',
        detailLabel: 'Inicializando bots aliados, bots enemigos y balística Rust...',
      });
      await new Promise((r) => window.setTimeout(r, 420));
      setLoadProgress({
        percent: 100,
        stageLabel: 'Despliegue Confirmado',
        detailLabel: 'Entrando al sector Metropolitano...',
      });
      await new Promise((r) => window.setTimeout(r, 140));
    }

    engine.startNewMatch();
  }, [assetsReady, settings.gameMode]);

  // Atajos de teclado en Título y Configuración previa
  useEffect(() => {
    if ((screenState !== 'title' && screenState !== 'match-setup') || showControlsModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (screenState === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        engineRef.current?.setScreenState('match-setup');
      } else if (screenState === 'match-setup') {
        if (e.code === 'Escape') {
          e.preventDefault();
          engineRef.current?.setScreenState('title');
        } else if (e.code === 'Enter') {
          e.preventDefault();
          void handlePlay();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screenState, showControlsModal, handlePlay]);

  const handleOpenArmory = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (!assetsReady && readyPromiseRef.current) {
      engine.setScreenState('loading');
      await readyPromiseRef.current;
    }
    engine.selectArmoryWeapon(armoryWeapon);
    engine.setScreenState('armory');
  };

  const handleUpdateSettings = (next: GameSettings) => {
    setSettings(next);
    savePersistedSettings(next);
    engineRef.current?.updateSettings(next);
  };

  const handleToggleTouchControls = () => {
    const currentlyShown =
      settings.touchMode === 'always' || (settings.touchMode === 'auto' && isTouchDevice);
    const nextMode = currentlyShown ? 'off' : 'always';
    handleUpdateSettings({ ...settings, touchMode: nextMode });
  };

  const showTouchControls =
    settings.touchMode === 'always' || (settings.touchMode === 'auto' && isTouchDevice);

  const luaRuntime = engineRef.current?.getLuaRuntime();
  const weaponsSpec = luaRuntime?.weapons ?? FALLBACK_WEAPONS;
  const resolvedArmoryWeapon = weaponsSpec[armoryWeapon]
    ? armoryWeapon
    : Object.keys(weaponsSpec)[0] ?? 'ak47';

  return (
    <main className="relative w-full h-full overflow-hidden bg-slate-950">
      {/* Contenedor aislado del lienzo WebGL Three.js */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {loadError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-950/95">
          <div className="engine-panel max-w-md w-full p-6 text-center">
            <h2 className="font-display text-2xl font-bold text-red-400">
              Error al inicializar el motor 3D
            </h2>
            <p className="text-sm text-slate-300 mt-2">{loadError}</p>
          </div>
        </div>
      )}

      {screenState === 'title' && (
        <TitleScreen
          alliesCount={settings.alliesCount}
          hostilesCount={settings.hostilesCount}
          difficultyLabel={getBotDifficultyProfile(settings.botDifficulty).label}
          onPlay={() => engineRef.current?.setScreenState('match-setup')}
          onOpenArmory={() => void handleOpenArmory()}
          onOpenSettings={() => engineRef.current?.setScreenState('settings')}
          onOpenControls={() => setShowControlsModal(true)}
        />
      )}

      {screenState === 'match-setup' && (
        <MatchSetupScreen
          settings={settings}
          weapons={weaponsSpec}
          onUpdateSettings={handleUpdateSettings}
          onBack={() => engineRef.current?.setScreenState('title')}
          onDeploy={() => void handlePlay()}
        />
      )}

      {screenState === 'loading' && <LoadingScreen progress={loadProgress} />}

      {screenState === 'armory' && (
        <ArmoryScreen
          selectedWeapon={resolvedArmoryWeapon}
          weapons={weaponsSpec}
          onSelectWeapon={(id) => {
            setArmoryWeapon(id);
            engineRef.current?.selectArmoryWeapon(id);
          }}
          onTestFire={() => engineRef.current?.triggerArmoryFire()}
          onTestReload={() => engineRef.current?.triggerArmoryReload()}
          onBack={() => engineRef.current?.setScreenState('title')}
        />
      )}

      {screenState === 'settings' && (
        <SettingsScreen
          settings={settings}
          weaponsLua={luaRuntime?.weaponsSource ?? ''}
          rulesLua={luaRuntime?.rulesSource ?? ''}
          luaSourceMode={luaRuntime?.sourceMode ?? 'bundled'}
          alphaWarning={luaRuntime?.alphaWarning ?? null}
          alphaReleaseWarning={engineRef.current?.getAlphaReleaseWarning() ?? null}
          usingAlphaReleaseWasm={engineRef.current?.isUsingAlphaReleaseWasm() ?? false}
          onUpdateSettings={handleUpdateSettings}
          onApplyLua={async (wCode, rCode) => {
            try {
              await luaRuntime?.applyLiveLuaPatch(wCode, rCode);
              return null;
            } catch (e) {
              return e instanceof Error ? e.message : String(e);
            }
          }}
          onApplyAlphaColliders={(collidersJson) => {
            engineRef.current?.updateCollidersFromJson(collidersJson);
          }}
          onRestoreBundledLua={async () => {
            if (!luaRuntime) return null;
            return await luaRuntime.reloadBundledLua();
          }}
          onBack={() => engineRef.current?.setScreenState('title')}
        />
      )}

      {screenState === 'playing' && (
        <PlayingHUD
          hud={hud}
          showTouchControls={showTouchControls}
          onToggleTouchControls={handleToggleTouchControls}
          onPause={() => engineRef.current?.setScreenState('paused')}
          onRestart={() => engineRef.current?.startNewMatch()}
          onSelectConquestSector={(sectorId: SectorId) =>
            engineRef.current?.selectConquestSpawnSector(sectorId)
          }
          onVirtualInput={(patch: Partial<VirtualInputState>) =>
            engineRef.current?.setVirtualInput(patch)
          }
          onLookDelta={(dx, dy) => engineRef.current?.applyLookDelta(dx, dy)}
        />
      )}

      {screenState === 'paused' && (
        <PauseModal
          onResume={() => engineRef.current?.setScreenState('playing')}
          onRestart={() => engineRef.current?.startNewMatch()}
          onMainMenu={() => engineRef.current?.setScreenState('title')}
        />
      )}

      {screenState === 'gameover' && (
        <MatchEndModal
          hud={hud}
          onPlayAgain={() => engineRef.current?.startNewMatch()}
          onMainMenu={() => engineRef.current?.setScreenState('title')}
        />
      )}

      {showControlsModal && <ControlsModal onClose={closeControlsModal} />}

      {isPortrait && !portraitDismissed && (
        <div className="fixed bottom-3 inset-x-3 z-50 engine-panel-tight px-4 py-2.5 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-200">
            Gira tu teléfono a formato horizontal para disfrutar los controles táctiles completos.
          </span>
          <button
            type="button"
            onClick={() => setPortraitDismissed(true)}
            className="engine-btn px-3 py-1 text-xs font-bold text-amber-400 shrink-0 cursor-pointer"
          >
            Ocultar
          </button>
        </div>
      )}
    </main>
  );
}
