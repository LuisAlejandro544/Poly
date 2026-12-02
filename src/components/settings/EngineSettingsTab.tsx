/**
 * Pestaña de parámetros del motor en Ajustes.
 * Gestiona sensibilidad, FOV, bots por escuadrón, objetivo de bajas, volumen,
 * controles táctiles, calidad gráfica 3D y límite de FPS.
 */

import React from 'react';
import { soundEngine } from '../../audio/soundEngine';
import type { FpsLimit, GameSettings, GraphicsQuality, TouchMode } from '../../game/types';
import { RangeControl } from './RangeControl';

interface EngineSettingsTabProps {
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
}

export const EngineSettingsTab: React.FC<EngineSettingsTabProps> = ({
  settings,
  onUpdateSettings,
}) => (
  <div className="engine-panel p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
    <RangeControl
      label="Sensibilidad de Mira"
      valueDisplay={settings.sensitivity.toFixed(2)}
      min={0.3}
      max={2.5}
      step={0.05}
      value={settings.sensitivity}
      onChange={(v) => onUpdateSettings({ ...settings, sensitivity: v })}
    />
    <RangeControl
      label="Campo de Visión (FOV)"
      valueDisplay={`${settings.fov}°`}
      min={60}
      max={95}
      step={1}
      value={settings.fov}
      onChange={(v) => onUpdateSettings({ ...settings, fov: v })}
    />
    <RangeControl
      label="Bots por Escuadrón"
      valueDisplay={`${settings.botsPerTeam} Aliados · ${settings.botsPerTeam + 1} Hostiles`}
      min={2}
      max={6}
      step={1}
      value={settings.botsPerTeam}
      onChange={(v) => onUpdateSettings({ ...settings, botsPerTeam: v })}
    />
    <RangeControl
      label="Objetivo de Bajas"
      valueDisplay={`${settings.targetScore} bajas`}
      min={10}
      max={40}
      step={5}
      value={settings.targetScore}
      onChange={(v) => onUpdateSettings({ ...settings, targetScore: v })}
    />
    <RangeControl
      label="Volumen de Audio WebAudio"
      valueDisplay={`${Math.round(settings.volume * 100)}%`}
      min={0}
      max={1}
      step={0.05}
      value={settings.volume}
      onChange={(v) => onUpdateSettings({ ...settings, volume: v })}
    />

    <div>
      <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
        Controles Táctiles en Pantalla
      </div>
      <div className="grid grid-cols-3 gap-2">
        {([
          { id: 'auto', label: 'Automático' },
          { id: 'always', label: 'Siempre' },
          { id: 'off', label: 'Ocultos' },
        ] as Array<{ id: TouchMode; label: string }>).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              soundEngine.playUiClick(false);
              onUpdateSettings({ ...settings, touchMode: opt.id });
            }}
            className={`py-2 px-2 text-xs font-bold cursor-pointer ${
              settings.touchMode === opt.id
                ? 'engine-btn-primary'
                : 'engine-btn text-slate-200'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>

    <div>
      <div className="flex items-center justify-between text-xs mb-2">
        <span className="font-semibold text-slate-300 uppercase tracking-wider">
          Calidad Gráfica 3D
        </span>
        <span className="font-mono-tabular font-bold text-amber-400">
          {settings.graphicsQuality === 'low'
            ? 'Sin sombras · Máx. fluidez'
            : settings.graphicsQuality === 'medium'
              ? 'Sombras 512px · Equilibrada'
              : 'Sombras 1024px · Máx. detalle'}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {([
          { id: 'low', label: 'Baja' },
          { id: 'medium', label: 'Media' },
          { id: 'high', label: 'Alta' },
        ] as Array<{ id: GraphicsQuality; label: string }>).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              soundEngine.playUiClick(false);
              onUpdateSettings({ ...settings, graphicsQuality: opt.id });
            }}
            className={`py-2 px-2 text-xs font-bold cursor-pointer ${
              settings.graphicsQuality === opt.id
                ? 'engine-btn-primary'
                : 'engine-btn text-slate-200'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>

    <div>
      <div className="flex items-center justify-between text-xs mb-2">
        <span className="font-semibold text-slate-300 uppercase tracking-wider">
          Límite de FPS
        </span>
        <span className="font-mono-tabular font-bold text-amber-400">
          {settings.fpsLimit === 30 ? '30 FPS · Ahorro batería' : '60 FPS · Fluido'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {([
          { id: 30, label: '30 FPS' },
          { id: 60, label: '60 FPS' },
        ] as Array<{ id: FpsLimit; label: string }>).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              soundEngine.playUiClick(false);
              onUpdateSettings({ ...settings, fpsLimit: opt.id });
            }}
            className={`py-2 px-2 text-xs font-bold cursor-pointer ${
              settings.fpsLimit === opt.id
                ? 'engine-btn-primary'
                : 'engine-btn text-slate-200'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  </div>
);
