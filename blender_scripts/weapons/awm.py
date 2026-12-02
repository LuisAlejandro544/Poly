"""
Generador modular en Blender del rifle francotirador AWM .338 (public/models/sniper_338.glb)
con chasis verde oliva Accuracy International, cañón acanalado con freno de boca,
mira telescópica táctica, cerrojo manual, cargador desmontable de 5 tiros, brazos tácticos
y animaciones NLA (Idle, Fire, Reload, Draw, Holster).
"""

import os
import bmesh

from common_utils import (
    add_box,
    add_cylinder,
    add_tapered_cylinder,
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


def build_awm(out_dir=None):
    """Construye el rifle francotirador AWM .338 Lapua con animaciones NLA."""
    target_dir = out_dir or DEFAULT_OUT_DIR
    reset_scene()

    mat_chassis = make_pbr_material("AWM_OliveChassis", (0.19, 0.24, 0.14), metallic=0.08, roughness=0.58)
    mat_steel = make_pbr_material("AWM_DarkSteel", (0.07, 0.08, 0.095), metallic=0.88, roughness=0.30)
    mat_bolt = make_pbr_material("AWM_BoltSteel", (0.58, 0.60, 0.64), metallic=0.94, roughness=0.20)
    mat_scope = make_pbr_material("AWM_ScopeMat", (0.05, 0.055, 0.065), metallic=0.72, roughness=0.28)
    mat_lens = make_pbr_material(
        "AWM_ScopeLens",
        (0.08, 0.34, 0.45),
        metallic=0.92,
        roughness=0.06,
        emission=(0.06, 0.28, 0.38),
        emission_strength=0.45,
    )
    mat_sleeve = make_pbr_material("TacticalSleeve", (0.08, 0.09, 0.10), metallic=0.0, roughness=0.88)
    mat_glove = make_pbr_material("TacticalGlove", (0.04, 0.045, 0.05), metallic=0.05, roughness=0.76)

    root = create_empty("WeaponRoot")

    # Chasis ergonómico verde oliva con culata thumbhole y carrillera
    bm_chassis = bmesh.new()
    add_box(bm_chassis, (0.044, 0.34, 0.064), center=(0.0, 0.06, -0.015), bevel_width=0.006)
    add_box(bm_chassis, (0.040, 0.22, 0.052), center=(0.0, 0.30, -0.008), bevel_width=0.005)
    add_box(bm_chassis, (0.036, 0.25, 0.032), center=(0.0, -0.22, -0.048), bevel_width=0.005)
    add_box(bm_chassis, (0.038, 0.028, 0.105), center=(0.0, -0.34, -0.025), bevel_width=0.004)
    add_box(bm_chassis, (0.040, 0.12, 0.026), center=(0.0, -0.24, 0.014), bevel_width=0.005)
    add_box(bm_chassis, (0.032, 0.040, 0.095), center=(0.0, -0.09, -0.052), bevel_width=0.005)
    chassis = create_mesh_object("Chassis", bm_chassis, mat_chassis, parent=root, smooth=True)

    # Receptor y riel Picatinny superior
    bm_rec = bmesh.new()
    add_box(bm_rec, (0.038, 0.22, 0.042), center=(0.0, 0.04, 0.022), bevel_width=0.004)
    add_box(bm_rec, (0.022, 0.20, 0.014), center=(0.0, 0.04, 0.048), bevel_width=0.002)
    receiver = create_mesh_object("Receiver", bm_rec, mat_steel, parent=chassis, smooth=True)

    # Cañón pesado flotante + freno de boca rectangular .338 + bípode plegado
    bm_bar = bmesh.new()
    add_tapered_cylinder(bm_bar, 0.015, 0.012, 0.56, segments=16, center=(0.0, 0.42, 0.024), axis='Y')
    add_box(bm_bar, (0.034, 0.068, 0.028), center=(0.0, 0.72, 0.024), bevel_width=0.003)
    # Bípode plegado hacia delante bajo el guardamanos
    add_cylinder(bm_bar, 0.007, 0.18, segments=10, center=(-0.026, 0.34, -0.035), axis='Y')
    add_cylinder(bm_bar, 0.007, 0.18, segments=10, center=(0.026, 0.34, -0.035), axis='Y')
    create_mesh_object("BarrelAssembly", bm_bar, mat_steel, parent=receiver, smooth=True)

    # Mira telescópica 10x con anillas y lentes
    bm_scope = bmesh.new()
    add_cylinder(bm_scope, 0.016, 0.26, segments=18, center=(0.0, 0.05, 0.088), axis='Y')
    add_tapered_cylinder(bm_scope, 0.016, 0.026, 0.07, segments=18, center=(0.0, 0.20, 0.088), axis='Y')
    add_tapered_cylinder(bm_scope, 0.022, 0.016, 0.055, segments=18, center=(0.0, -0.09, 0.088), axis='Y')
    add_box(bm_scope, (0.028, 0.024, 0.036), center=(0.0, -0.01, 0.064), bevel_width=0.002)
    add_box(bm_scope, (0.028, 0.024, 0.036), center=(0.0, 0.11, 0.064), bevel_width=0.002)
    add_cylinder(bm_scope, 0.010, 0.020, segments=12, center=(0.0, 0.05, 0.108), axis='Z')
    create_mesh_object("Scope", bm_scope, mat_scope, parent=receiver, smooth=True)

    bm_lens = bmesh.new()
    add_cylinder(bm_lens, 0.023, 0.006, segments=16, center=(0.0, 0.236, 0.088), axis='Y')
    add_cylinder(bm_lens, 0.019, 0.006, segments=16, center=(0.0, -0.118, 0.088), axis='Y')
    create_mesh_object("ScopeLens", bm_lens, mat_lens, parent=receiver, smooth=True)

    # Cerrojo manual de acción por perno
    bm_bolt = bmesh.new()
    add_cylinder(bm_bolt, 0.011, 0.12, segments=12, center=(0.0, 0.01, 0.026), axis='Y')
    add_box(bm_bolt, (0.036, 0.012, 0.010), center=(0.024, -0.02, 0.022), bevel_width=0.002)
    add_cylinder(bm_bolt, 0.010, 0.022, segments=12, center=(0.044, -0.02, 0.012), axis='Z')
    bolt = create_mesh_object("BoltCarrier", bm_bolt, mat_bolt, parent=receiver, smooth=True)

    # Cargador corto de 5 rondas .338
    mag_pivot = create_empty("MagazinePivot", parent=receiver, location=(0.0, 0.08, -0.045))
    bm_mag = bmesh.new()
    add_box(bm_mag, (0.026, 0.095, 0.075), center=(0.0, 0.0, -0.022), bevel_width=0.003)
    create_mesh_object("Magazine", bm_mag, mat_steel, parent=mag_pivot, smooth=True)

    create_empty("MuzzlePoint", parent=receiver, location=(0.0, 0.76, 0.024))
    create_empty("EjectionPort", parent=receiver, location=(0.024, 0.04, 0.028))

    left_arm, right_arm = build_tactical_arms(mat_sleeve, mat_glove, root, style="rifle")

    # === Animaciones NLA ===
    record_nla_clip("Idle", {
        root: [(0, (0, 0, 0), (0, 0, 0)), (30, (0, 0, -0.0025), (-0.35, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        bolt: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        mag_pivot: [(0, (0, 0.08, -0.045), (0, 0, 0)), (60, (0, 0.08, -0.045), (0, 0, 0))],
        left_arm: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        right_arm: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
    }, fps=30)

    record_nla_clip("Fire", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (3, (0, -0.045, 0.015), (7.5, 0.6, -1.2)),
            (10, (0, -0.015, 0.005), (2.2, 0.2, 0)),
            (22, (0, 0, 0), (0, 0, 0)),
        ],
        bolt: [
            (0, (0, 0, 0), (0, 0, 0)),
            (10, (0, 0, 0), (0, -45, 0)),
            (15, (0, -0.085, 0), (0, -45, 0)),
            (20, (0, 0, 0), (0, 0, 0)),
            (22, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Reload", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (10, (-0.05, -0.02, -0.02), (12, 22, -10)),
            (36, (-0.06, -0.02, -0.03), (15, 25, -12)),
            (62, (-0.03, 0.0, -0.01), (6, 12, -5)),
            (78, (0, 0, 0), (0, 0, 0)),
        ],
        mag_pivot: [
            (0, (0, 0.08, -0.045), (0, 0, 0)),
            (14, (0, 0.08, -0.045), (0, 0, 0)),
            (28, (0, 0.08, -0.26), (-12, 0, 0)),
            (46, (0, 0.08, -0.22), (-8, 0, 0)),
            (58, (0, 0.08, -0.045), (0, 0, 0)),
            (78, (0, 0.08, -0.045), (0, 0, 0)),
        ],
        left_arm: [
            (0, (0, 0, 0), (0, 0, 0)),
            (16, (0.04, -0.09, -0.08), (10, 0, -10)),
            (32, (0.03, -0.10, -0.22), (18, 0, -14)),
            (58, (0.03, -0.08, -0.06), (8, 0, -8)),
            (78, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Draw", {
        root: [
            (0, (0.05, -0.07, -0.22), (-36, 12, -12)),
            (10, (0.01, -0.01, -0.02), (4, 0, 0)),
            (17, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Holster", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (9, (0.04, -0.07, -0.22), (-38, 10, -12)),
        ],
    }, fps=30)

    export_glb(os.path.join(target_dir, "sniper_338.glb"), export_animations=True)
