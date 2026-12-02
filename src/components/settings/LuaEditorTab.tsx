/**
 * Pestaña de edición y compilación en caliente de scripts Lua 5.5 (`weapons.lua` y `match_rules.lua`).
 */

import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';

interface LuaEditorTabProps {
  weaponsCode: string;
  rulesCode: string;
  onWeaponsCodeChange: (value: string) => void;
  onRulesCodeChange: (value: string) => void;
  onApplyLua: (weaponsCode: string, rulesCode: string) => Promise<string | null>;
}

export const LuaEditorTab: React.FC<LuaEditorTabProps> = ({
  weaponsCode,
  rulesCode,
  onWeaponsCodeChange,
  onRulesCodeChange,
  onApplyLua,
}) => {
  const [luaMessage, setLuaMessage] = useState<string | null>(null);

  const handleApplyLua = async () => {
    soundEngine.playUiClick(true);
    const err = await onApplyLua(weaponsCode, rulesCode);
    if (err) {
      setLuaMessage(`Error Lua: ${err}`);
    } else {
      setLuaMessage('Scripts Lua 5.5 compilados y aplicados en el motor.');
    }
  };

  return (
    <div className="engine-panel p-5 flex flex-col gap-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="lua-weapons-editor"
            className="block text-xs font-semibold text-amber-400 mb-1.5"
          >
            /scripts/weapons.lua
          </label>
          <textarea
            id="lua-weapons-editor"
            value={weaponsCode}
            onChange={(e) => onWeaponsCodeChange(e.target.value)}
            spellCheck={false}
            className="w-full h-56 bg-slate-950 border border-white/15 p-3 text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-400"
          />
        </div>
        <div>
          <label
            htmlFor="lua-rules-editor"
            className="block text-xs font-semibold text-sky-400 mb-1.5"
          >
            /scripts/match_rules.lua
          </label>
          <textarea
            id="lua-rules-editor"
            value={rulesCode}
            onChange={(e) => onRulesCodeChange(e.target.value)}
            spellCheck={false}
            className="w-full h-56 bg-slate-950 border border-white/15 p-3 text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-sky-400"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-300">
          {luaMessage ?? 'Puedes editar daño, cadencia o reglas de partida y aplicarlas al instante.'}
        </div>
        <button
          type="button"
          onClick={() => void handleApplyLua()}
          className="engine-btn-primary px-5 py-2.5 flex items-center gap-2 text-sm font-extrabold cursor-pointer"
        >
          <Check className="w-4 h-4" />
          <span>APLICAR SCRIPTS LUA</span>
        </button>
      </div>
    </div>
  );
};
