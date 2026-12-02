"""
Generador modular en Blender del subfusil MP40 9mm (public/models/smg_mp40.glb)
con receptor tubular estampado, empuñadura de baquelita marrón, culata plegable metálica,
cargador recto vertical de 32 tiros, cerrojo lateral, brazos tácticos y pistas NLA
(Idle, Fire, Reload, Draw, Holster).
"""

import os
import bmesh
from mathutils import Matrix
import math

from common_utils import (
    add_box,
    add_cylinder,
    create_empty,
    create_mesh_object,
    export_glb,
    make_pbr_material,
    record_nla_clip,
    reset_scene,
)
from .arms import build_tactical_arms

DEFAULT_OUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "public", "models")
)


def build_mp40(out_dir=None):
    """Construye el subfusil MP40 con animaciones NLA en Blender."""
    target_dir = out_dir or DEFAULT_OUT_DIR
    reset_scene()

    mat_steel = make_pbr_material("MP40_Steel", (0.10, 0.11, 0.13), metallic=0.86, roughness=0.34)
    mat_dark = make_pbr_material("MP40_DarkSteel", (0.055, 0.06, 0.07), metallic=0.84, roughness=0.42)
    mat_bakelite = make_pbr_material("MP40_Bakelite", (0.28, 0.12, 0.07), metallic=0.04, roughness=0.42)
    mat_bolt = make_pbr_material("MP40_Bolt", (0.50, 0.52, 0.56), metallic=0.92, roughness=0.24)
    mat_sleeve = make_pbr_material("TacticalSleeve", (0.08, 0.09, 0.10), metallic=0.0, roughness=0.88)
    mat_glove = make_pbr_material("TacticalGlove", (0.04, 0.045, 0.05), metallic=0.05, roughness=0.76)

    root = create_empty("WeaponRoot")

    # Receptor tubular superior
    bm_rec = bmesh.new()
    add_cylinder(bm_rec, 0.020, 0.29, segments=16, center=(0.0, 0.03, 0.012), axis='Y')
    add_box(bm_rec, (0.032, 0.018, 0.018), center=(0.0, -0.09, 0.032), bevel_width=0.002)
    receiver = create_mesh_object("Receiver", bm_rec, mat_steel, parent=root, smooth=True)

    # Guardamanos y empuñadura inferior de baquelita
    bm_lower = bmesh.new()
    add_box(bm_lower, (0.034, 0.18, 0.026), center=(0.0, 0.08, -0.016), bevel_width=0.005)
    v_grip = add_box(bm_lower, (0.026, 0.036, 0.105), center=(0, 0, 0), bevel_width=0.005)
    bmesh.ops.rotate(bm_lower, verts=v_grip, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-18), 3, 'X'))
    bmesh.ops.translate(bm_lower, verts=v_grip, vec=(0.0, -0.065, -0.066))
    create_mesh_object("BakeliteFrame", bm_lower, mat_bakelite, parent=receiver, smooth=True)

    # Cañón, barra inferior característica y mira frontal encapuchada
    bm_bar = bmesh.new()
    add_cylinder(bm_bar, 0.009, 0.25, segments=14, center=(0.0, 0.29, 0.012), axis='Y')
    add_box(bm_bar, (0.014, 0.18, 0.010), center=(0.0, 0.26, -0.008), bevel_width=0.002)
    add_cylinder(bm_bar, 0.012, 0.022, segments=12, center=(0.0, 0.39, 0.025), axis='Y')
    # Culata plegable bajo el receptor
    add_cylinder(bm_bar, 0.005, 0.22, segments=10, center=(-0.018, -0.15, -0.022), axis='Y')
    add_cylinder(bm_bar, 0.005, 0.22, segments=10, center=(0.018, -0.15, -0.022), axis='Y')
    add_box(bm_bar, (0.042, 0.014, 0.065), center=(0.0, -0.26, -0.035), bevel_width=0.002)
    create_mesh_object("BarrelAssembly", bm_bar, mat_dark, parent=receiver, smooth=True)

    # Cerrojo móvil izquierdo
    bm_bolt = bmesh.new()
    add_box(bm_bolt, (0.012, 0.055, 0.016), center=(-0.018, 0.02, 0.014), bevel_width=0.002)
    add_cylinder(bm_bolt, 0.006, 0.022, segments=10, center=(-0.028, 0.02, 0.014), axis='X')
    bolt = create_mesh_object("BoltCarrier", bm_bolt, mat_bolt, parent=receiver, smooth=True)

    # Cargador vertical recto de 32 rondas
    mag_pivot = create_empty("MagazinePivot", parent=receiver, location=(0.0, 0.115, -0.025))
    bm_mag = bmesh.new()
    add_box(bm_mag, (0.022, 0.038, 0.21), center=(0.0, 0.0, -0.105), bevel_width=0.003)
    add_box(bm_mag, (0.034, 0.046, 0.045), center=(0.0, 0.0, -0.005), bevel_width=0.003)
    create_mesh_object("Magazine", bm_mag, mat_dark, parent=mag_pivot, smooth=True)

    create_empty("MuzzlePoint", parent=receiver, location=(0.0, 0.42, 0.012))
    create_empty("EjectionPort", parent=receiver, location=(0.022, 0.04, 0.016))

    left_arm, right_arm = build_tactical_arms(mat_sleeve, mat_glove, root, style="rifle")

    # === Animaciones NLA ===
    record_nla_clip("Idle", {
        root: [(0, (0, 0, 0), (0, 0, 0)), (30, (0, 0, -0.0025), (-0.35, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        bolt: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        mag_pivot: [(0, (0, 0.115, -0.025), (0, 0, 0)), (60, (0, 0.115, -0.025), (0, 0, 0))],
        left_arm: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        right_arm: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
    }, fps=30)

    record_nla_clip("Fire", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (2, (0, -0.018, 0.005), (2.4, 0.2, -0.4)),
            (6, (0, 0, 0), (0, 0, 0)),
        ],
        bolt: [
            (0, (0, 0, 0), (0, 0, 0)),
            (2, (0, -0.048, 0), (0, 0, 0)),
            (5, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=60)

    record_nla_clip("Reload", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (8, (-0.05, -0.01, -0.02), (10, 22, -10)),
            (28, (-0.06, -0.01, -0.025), (13, 26, -12)),
            (46, (-0.03, 0.0, -0.01), (6, 12, -5)),
            (58, (0, 0, 0), (0, 0, 0)),
        ],
        mag_pivot: [
            (0, (0, 0.115, -0.025), (0, 0, 0)),
            (10, (0, 0.115, -0.025), (0, 0, 0)),
            (22, (0, 0.115, -0.27), (-8, 0, 0)),
            (32, (0, 0.115, -0.24), (-4, 0, 0)),
            (42, (0, 0.115, -0.025), (0, 0, 0)),
            (58, (0, 0.115, -0.025), (0, 0, 0)),
        ],
        left_arm: [
            (0, (0, 0, 0), (0, 0, 0)),
            (12, (0.04, -0.08, -0.06), (8, 0, -10)),
            (24, (0.03, -0.08, -0.22), (16, 0, -14)),
            (44, (0.03, -0.07, -0.04), (6, 0, -8)),
            (58, (0, 0, 0), (0, 0, 0)),
        ],
        bolt: [
            (0, (0, 0, 0), (0, 0, 0)),
            (44, (0, 0, 0), (0, 0, 0)),
            (50, (0, -0.055, 0), (0, 0, 0)),
            (55, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Draw", {
        root: [
            (0, (0.035, -0.05, -0.16), (-32, 10, -10)),
            (7, (0.01, -0.01, -0.02), (3, 0, 0)),
            (12, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Holster", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (7, (0.035, -0.06, -0.18), (-34, 10, -10)),
        ],
    }, fps=30)

    export_glb(os.path.join(target_dir, "smg_mp40.glb"), export_animations=True)
