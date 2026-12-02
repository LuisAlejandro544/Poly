"""
Punto de entrada CLI en Blender para exportar los modelos 3D de armas y casquillo:
1. public/models/rifle_762.glb (AK-47 modular en weapons/ak47.py)
2. public/models/pistol_9mm.glb (Glock 18 modular en weapons/glock18.py)
3. public/models/sniper_338.glb (AWM .338 modular en weapons/awm.py)
4. public/models/smg_mp40.glb (MP40 modular en weapons/mp40.py)
5. public/models/shell_casing.glb (Casquillo modular en weapons/shell_casing.py)
"""

import os
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from weapons import build_ak47, build_awm, build_glock18, build_mg42, build_mp40, build_shell_casing  # noqa: E402

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "models"))

if __name__ == "__main__":
    build_ak47(OUT_DIR)
    build_glock18(OUT_DIR)
    build_awm(OUT_DIR)
    build_mp40(OUT_DIR)
    build_mg42(OUT_DIR)
    build_shell_casing(OUT_DIR)
