"""
Registro modular de cajas de colisión AABB sincronizadas entre Blender (Z-up)
y Three.js / Rust WebAssembly (Y-up). Permite construir varios mapas sin estado global.
"""

import json
import os


class ColliderRegistry:
    """Acumula y exporta las cajas AABB registradas al generar geometría del mapa."""

    def __init__(self):
        self.items = []

    def clear(self):
        self.items.clear()

    def register(self, cx, cy, cz, sx, sy, sz, tag="cover"):
        """Convierte caja centrada de Blender (X,Y,Z) a AABB de Three.js (X,Z,-Y) para Rust WASM."""
        self.items.append({
            "minX": round(cx - sx * 0.5, 3),
            "minY": round(cz - sz * 0.5, 3),
            "minZ": round(-(cy + sy * 0.5), 3),
            "maxX": round(cx + sx * 0.5, 3),
            "maxY": round(cz + sz * 0.5, 3),
            "maxZ": round(-(cy - sy * 0.5), 3),
            "tag": tag,
        })

    def export_json(self, filepath):
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(self.items, f, indent=2)
        print(f"[COLLIDERS EXPORT OK] -> {filepath} ({len(self.items)} AABBs)")
        return len(self.items)
