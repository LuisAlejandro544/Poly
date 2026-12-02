"""
Generador modular en Blender del casquillo de latón eyectado al disparar
(public/models/shell_casing.glb) con reborde de extracción y cuello agolletado.
"""

import os
import bmesh

from common_utils import (
    add_cylinder,
    add_tapered_cylinder,
    create_mesh_object,
    export_glb,
    make_pbr_material,
    reset_scene,
)

DEFAULT_OUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "public", "models")
)


def build_shell_casing(out_dir=None):
    """Construye el casquillo de latón eyectado al disparar (public/models/shell_casing.glb)."""
    target_dir = out_dir or DEFAULT_OUT_DIR
    reset_scene()
    mat_brass = make_pbr_material("BrassCasing", (0.83, 0.65, 0.25), metallic=0.94, roughness=0.22)

    bm = bmesh.new()
    # Base con reborde y ranura extractora
    add_cylinder(bm, 0.0058, 0.003, segments=14, center=(0, -0.018, 0), axis='Y')
    add_cylinder(bm, 0.0048, 0.002, segments=14, center=(0, -0.0155, 0), axis='Y')
    # Cuerpo principal
    add_cylinder(bm, 0.0056, 0.022, segments=14, center=(0, -0.0035, 0), axis='Y')
    # Cuello agolletado
    add_tapered_cylinder(bm, 0.0056, 0.0042, 0.006, segments=14, center=(0, 0.0105, 0), axis='Y')
    add_cylinder(bm, 0.0042, 0.007, segments=14, center=(0, 0.017, 0), axis='Y')

    create_mesh_object("ShellCasing", bm, mat_brass, smooth=True)
    export_glb(os.path.join(target_dir, "shell_casing.glb"), export_animations=False)
