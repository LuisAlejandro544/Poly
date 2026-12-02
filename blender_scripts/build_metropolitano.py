"""
Punto de entrada CLI en Blender para generar el mapa urbano destruido "Metropolitano"
(public/models/metropolitano.glb) y su archivo sincronizado de colisiones AABB
(src/game/metropolitanoColliders.json) usando los módulos de blender_scripts/maps/.
"""

import os
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from maps import build_metropolitano  # noqa: E402

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_GLB = os.path.join(ROOT_DIR, "public", "models", "metropolitano.glb")
OUT_JSON = os.path.join(ROOT_DIR, "src", "game", "metropolitanoColliders.json")

if __name__ == "__main__":
    build_metropolitano(OUT_GLB, OUT_JSON)
