/**
 * Componente raíz del juego "Metropolitano: Operación Táctica 3D".
 * Orquesta el ciclo de vida estable del motor Three.js/WebGL en un contenedor aislado,
 * la inicialización de Rust WebAssembly, Lua 5.5 y modelos Blender .glb,
 * y las distintas pantallas del motor (Título, Carga, Armería, Ajustes, Combate, Pausa y Resultado).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { FpsEngine } from './game/fpsEngine';
import type {
  GameSettings,
  HudSnapshot,
  LoadProgressState,
  ScreenState,
  VirtualInputState,
} from './game/types';
import type { WeaponId, WeaponSpec } from './lua/luaRuntime';
import { TitleScreen } from './components/TitleScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { ArmoryScreen } from './components/ArmoryScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { ControlsModal } from './components/ControlsModal';
import { PlayingHUD } from './components/PlayingHUD';
import { MatchEndModal, PauseModal } from './components/GameModals';
import {
  hydrateSettingsFromNativeDisk,
  loadSettingsSync,
  savePersistedSettings,
} from './game/settingsStorage';
import { soundEngine } from './audio/soundEngine';

const INITIAL_SETTINGS: GameSettings = {
  sensitivity: 1.0,
  fov: 74,
  botsPerTeam: 4,
  targetScore: 20,
  volume: 0.75,
  touchMode: 'auto',
  graphicsQuality: 'medium',
  fpsLimit: 60,
};

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  maxHp: 100,
  alive: true,
  respawnRemaining: 0,
  activeWeapon: 'ak47',
  weapons: {
    ak47: { mag: 30, reserve: 150 },
    glock18: { mag: 20, reserve: 120 },
  },
  reloading: false,
  reloadProgress: 0,
  ads: false,
  crosshairSpread: 0.012,
  hitmarkerKind: 'none',
  damageFlash: 0,
  alliedScore: 0,
  hostileScore: 0,
  targetScore: 20,
  matchTime: 0,
  kills: 0,
  deaths: 0,
  headshots: 0,
  shotsFired: 0,
  shotsHit: 0,
  playerX: 0,
  playerZ: 27.5,
  playerYaw: 0,
  blips: [],
  killFeed: [],
  pointerLocked: false,
  winnerTeam: null,
  matchRating: 0,
};

const FALLBACK_WEAPONS: Record<WeaponId, WeaponSpec> = {
  ak47: {
    id: 'ak47',
    name: 'AK-47',
    category: 'Fusil de Asalto · 7.62x39mm',
    modelUrl: '/models/rifle_762.glb',
    damage: 34,
    headshotMultiplier: 2.4,
    rpm: 600,
    magSize: 30,
    reserveMax: 150,
    reloadDuration: 2.13,
    automatic: true,
    baseSpread: 0.012,
    adsSpread: 0.003,
    moveSpread: 0.028,
    recoilPitch: 0.032,
    recoilYaw: 0.014,
    adsFov: 54,
    drawTime: 0.45,
    shellVelocity: { x: 2.6, y: 2.2, z: 0.35 },
    soundProfile: 'rifle_762',
    dps: 340,
  },
  glock18: {
    id: 'glock18',
    name: 'Glock 18',
    category: 'Pistola Automática · 9x19mm',
    modelUrl: '/models/pistol_9mm.glb',
    damage: 21,
    headshotMultiplier: 2.1,
    rpm: 950,
    magSize: 20,
    reserveMax: 120,
    reloadDuration: 1.6,
    automatic: true,
    baseSpread: 0.016,
    adsSpread: 0.005,
    moveSpread: 0.024,
    recoilPitch: 0.022,
    recoilYaw: 0.011,
    adsFov: 62,
    drawTime: 0.32,
    shellVelocity: { x: 2.1, y: 1.9, z: 0.2 },
    soundProfile: 'pistol_9mm',
    dps: 332,
  },
};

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
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [portraitDismissed, setPortraitDismissed] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Detectar dispositivo táctil y orientación horizontal
  useEffect(() => {
    const checkEnv = () => {
      const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      setIsTouchDevice(hasTouch);
      setIsPortrait(window.innerHeight > window.innerWidth * 1.1 && window.innerWidth < 768);
    };
    checkEnv();
    window.addEventListener('resize', checkEnv);
    return () => window.removeEventListener('resize', checkEnv);
  }, []);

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
      const resolved = forceTouch ? { ...diskSettings, touchMode: 'always' as const } : diskSettings;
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
        percent: 55,
        stageLabel: 'Preparando Despliegue en Metropolitano',
        detailLabel: 'Sincronizando modelos Blender, Rust WASM y Lua 5.5...',
      });
      await readyPromiseRef.current;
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
  }, [assetsReady]);

  // Atajo Enter / Space desde la pantalla de Título
  useEffect(() => {
    if (screenState !== 'title' || showControlsModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        void handlePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screenState, showControlsModal, handlePlay]);

  // Puente nativo Android APK: botón Atrás y ciclo de vida (onPause / onResume)
  useEffect(() => {
    const win = window as Window & {
      __METROPOLITANO_HANDLE_BACK__?: () => 'handled' | 'exit';
    };

    win.__METROPOLITANO_HANDLE_BACK__ = () => {
      if (showControlsModal) {
        setShowControlsModal(false);
        return 'handled';
      }
      if (screenState === 'playing') {
        engineRef.current?.setScreenState('paused');
        return 'handled';
      }
      if (screenState === 'paused') {
        engineRef.current?.setScreenState('playing');
        return 'handled';
      }
      if (screenState === 'armory' || screenState === 'settings' || screenState === 'gameover') {
        engineRef.current?.setScreenState('title');
        return 'handled';
      }
      return 'exit';
    };

    const onLifecycle = (event: Event) => {
      const detail = (event as CustomEvent<{ state?: 'pause' | 'resume' }>).detail;
      if (detail?.state === 'pause') {
        soundEngine.suspendForBackground();
        if (screenState === 'playing') {
          engineRef.current?.setScreenState('paused');
        }
      } else if (detail?.state === 'resume') {
        soundEngine.resumeFromBackground();
      }
    };

    window.addEventListener('metropolitano-lifecycle', onLifecycle);
    return () => {
      window.removeEventListener('metropolitano-lifecycle', onLifecycle);
      delete win.__METROPOLITANO_HANDLE_BACK__;
    };
  }, [screenState, showControlsModal]);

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
          onPlay={() => void handlePlay()}
          onOpenArmory={() => void handleOpenArmory()}
          onOpenSettings={() => engineRef.current?.setScreenState('settings')}
          onOpenControls={() => setShowControlsModal(true)}
        />
      )}

      {screenState === 'loading' && <LoadingScreen progress={loadProgress} />}

      {screenState === 'armory' && (
        <ArmoryScreen
          selectedWeapon={armoryWeapon}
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

      {showControlsModal && <ControlsModal onClose={() => setShowControlsModal(false)} />}

      {/* Sugerencia discreta de rotación a horizontal en móviles verticales */}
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
