"""
Punto de entrada CLI en Blender para exportar el mapa de Guerra de Trincheras (trincheras.glb)
y su archivo sincronizado de colisiones (src/game/trincherasColliders.json).
"""

import os
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from maps.trincheras import build_trincheras  # noqa: E402

if __name__ == "__main__":
    build_trincheras()
