/**
 * Hooks personalizados de ciclo de vida Android APK y entorno de pantalla.
 * - `useAndroidBridge`: conecta el botón físico Atrás y eventos onPause/onResume de MainActivity.kt.
 * - `useViewportEnv`: detecta capacidades táctiles y orientación horizontal/vertical.
 */

import { useEffect, useState, type MutableRefObject } from 'react';
import { soundEngine } from '../audio/soundEngine';
import type { FpsEngine } from '../game/fpsEngine';
import type { ScreenState } from '../game/types';

export function useAndroidBridge(
  engineRef: MutableRefObject<FpsEngine | null>,
  screenState: ScreenState,
  showControlsModal: boolean,
  onCloseControlsModal: () => void
): void {
  useEffect(() => {
    const win = window as Window & {
      __METROPOLITANO_HANDLE_BACK__?: () => 'handled' | 'exit';
    };

    win.__METROPOLITANO_HANDLE_BACK__ = () => {
      if (showControlsModal) {
        onCloseControlsModal();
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
      if (
        screenState === 'match-setup' ||
        screenState === 'armory' ||
        screenState === 'settings' ||
        screenState === 'gameover'
      ) {
        engineRef.current?.setScreenState('title');
        return 'handled';
      }
      return 'exit';
    };

    const onLifecycle = (event: Event) => {
      const detail = (event as CustomEvent<{ state?: 'pause' | 'resume' }>).detail;
      if (detail?.state === 'pause') {
        soundEngine.suspendForBackground();
        engineRef.current?.setAppSuspended(true);
        if (screenState === 'playing') {
          engineRef.current?.setScreenState('paused');
        }
      } else if (detail?.state === 'resume') {
        engineRef.current?.setAppSuspended(false);
        soundEngine.resumeFromBackground();
      }
    };

    window.addEventListener('metropolitano-lifecycle', onLifecycle);
    return () => {
      window.removeEventListener('metropolitano-lifecycle', onLifecycle);
      delete win.__METROPOLITANO_HANDLE_BACK__;
    };
  }, [engineRef, screenState, showControlsModal, onCloseControlsModal]);
}

export function useViewportEnv(): { isTouchDevice: boolean; isPortrait: boolean } {
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);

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

  return { isTouchDevice, isPortrait };
}
