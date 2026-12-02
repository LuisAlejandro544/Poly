"""
Generador modular en Blender de la ametralladora ligera MG42 (public/models/lmg_mg42.glb)
con camisa perforada de cañón, bípode plegado, tambor de cinta Gurttrommel (100 balas),
culata clásica, brazos tácticos y animaciones NLA (Idle, Fire, Reload, Draw, Holster).
"""

import math
import os
import bmesh
from mathutils import Matrix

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


def build_mg42(out_dir=None):
    """Construye la ametralladora MG42 con animaciones NLA en Blender y exporta a lmg_mg42.glb."""
    target_dir = out_dir or DEFAULT_OUT_DIR
    reset_scene()

    mat_steel = make_pbr_material("MG42_Steel", (0.09, 0.10, 0.12), metallic=0.90, roughness=0.30)
    mat_dark_steel = make_pbr_material("MG42_DarkSteel", (0.05, 0.055, 0.065), metallic=0.84, roughness=0.40)
    mat_bakelite = make_pbr_material("MG42_Bakelite", (0.24, 0.10, 0.05), metallic=0.06, roughness=0.40)
    mat_brass = make_pbr_material("MG42_BrassBelt", (0.78, 0.62, 0.22), metallic=0.92, roughness=0.22)
    mat_sleeve = make_pbr_material("TacticalSleeve", (0.08, 0.09, 0.10), metallic=0.0, roughness=0.88)
    mat_glove = make_pbr_material("TacticalGlove", (0.04, 0.045, 0.05), metallic=0.05, roughness=0.76)

    root = create_empty("WeaponRoot")

    # Receptor pesado rectangular MG42 + tapa superior de alimentación
    bm_rec = bmesh.new()
    add_box(bm_rec, (0.048, 0.29, 0.062), center=(0.0, 0.02, 0.0), bevel_width=0.004)
    add_box(bm_rec, (0.052, 0.15, 0.020), center=(0.0, 0.05, 0.036), bevel_width=0.003)
    # Alza abatible trasera
    add_box(bm_rec, (0.022, 0.032, 0.018), center=(0.0, -0.05, 0.052), bevel_width=0.002)
    receiver = create_mesh_object("Receiver", bm_rec, mat_steel, parent=root, smooth=True)

    # Culata clásica de madera/baquelita
    bm_stock = bmesh.new()
    add_box(bm_stock, (0.040, 0.24, 0.072), center=(0.0, -0.22, -0.018), bevel_width=0.008)
    add_box(bm_stock, (0.042, 0.030, 0.092), center=(0.0, -0.33, -0.026), bevel_width=0.005)
    create_mesh_object("Buttstock", bm_stock, mat_bakelite, parent=receiver, smooth=True)

    # Pistolete + guardamonte
    bm_grip = bmesh.new()
    verts_g = add_box(bm_grip, (0.030, 0.040, 0.102), center=(0.0, 0.0, 0.0), bevel_width=0.005)
    bmesh.ops.rotate(bm_grip, verts=verts_g, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-18), 3, 'X'))
    bmesh.ops.translate(bm_grip, verts=verts_g, vec=(0.0, -0.065, -0.068))
    create_mesh_object("PistolGrip", bm_grip, mat_bakelite, parent=receiver, smooth=True)

    # Camisa perforada ventilada de cañón + bípode plegado + bocacha cónica
    bm_barrel = bmesh.new()
    add_box(bm_barrel, (0.042, 0.42, 0.044), center=(0.0, 0.37, 0.006), bevel_width=0.005)
    add_cylinder(bm_barrel, 0.011, 0.46, segments=16, center=(0.0, 0.39, 0.008), axis='Y')
    # Bocacha apagallamas cónica característica
    add_tapered_cylinder(bm_barrel, 0.015, 0.020, 0.065, segments=16, center=(0.0, 0.62, 0.008), axis='Y')
    # Mira delantera AA abatible
    add_box(bm_barrel, (0.005, 0.006, 0.026), center=(0.0, 0.56, 0.038), bevel_width=0.001)
    # Patas del bípode plegado hacia atrás bajo la camisa
    add_cylinder(bm_barrel, 0.007, 0.25, segments=10, center=(-0.024, 0.41, -0.022), axis='Y')
    add_cylinder(bm_barrel, 0.007, 0.25, segments=10, center=(0.024, 0.41, -0.022), axis='Y')
    create_mesh_object("BarrelAssembly", bm_barrel, mat_dark_steel, parent=receiver, smooth=True)

    # Maneta de carga lateral derecha y cerrojo móvil
    bm_bolt = bmesh.new()
    add_box(bm_bolt, (0.014, 0.08, 0.020), center=(0.024, 0.02, 0.012), bevel_width=0.002)
    add_box(bm_bolt, (0.030, 0.016, 0.014), center=(0.038, 0.045, 0.012), bevel_width=0.002)
    bolt = create_mesh_object("BoltCarrier", bm_bolt, mat_steel, parent=receiver, smooth=True)

    # Gatillo
    bm_trig = bmesh.new()
    add_box(bm_trig, (0.006, 0.014, 0.028), center=(0.0, -0.035, -0.038), bevel_width=0.001)
    trigger = create_mesh_object("Trigger", bm_trig, mat_dark_steel, parent=receiver, smooth=True)

    # Tambor Gurttrommel (izquierda) + eslabones de cinta 7.92mm de latón
    mag_pivot = create_empty("MagazinePivot", parent=receiver, location=(-0.042, 0.055, -0.012))
    bm_mag = bmesh.new()
    add_cylinder(bm_mag, 0.068, 0.048, segments=24, center=(-0.034, 0.0, -0.024), axis='Y')
    add_box(bm_mag, (0.045, 0.056, 0.022), center=(-0.005, 0.0, 0.028), bevel_width=0.002)
    create_mesh_object("Magazine", bm_mag, mat_dark_steel, parent=mag_pivot, smooth=True)

    bm_belt = bmesh.new()
    for i in range(6):
        add_cylinder(bm_belt, 0.004, 0.034, segments=8, center=(-0.032 + i * 0.006, 0.0, 0.030 + i * 0.004), axis='Y')
    create_mesh_object("AmmoBelt", bm_belt, mat_brass, parent=mag_pivot, smooth=True)

    create_empty("MuzzlePoint", parent=receiver, location=(0.0, 0.66, 0.008))
    create_empty("EjectionPort", parent=receiver, location=(0.028, 0.040, -0.008))

    left_arm, right_arm = build_tactical_arms(mat_sleeve, mat_glove, root, style="rifle")

    record_nla_clip("Idle", {
        root: [(0, (0, 0, 0), (0, 0, 0)), (30, (0, 0, -0.003), (-0.35, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        bolt: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        mag_pivot: [(0, (-0.042, 0.055, -0.012), (0, 0, 0)), (60, (-0.042, 0.055, -0.012), (0, 0, 0))],
    }, fps=30)

    record_nla_clip("Fire", {
        root: [(0, (0, 0, 0), (0, 0, 0)), (2, (0, -0.022, 0.006), (2.4, 0.25, -0.35)), (6, (0, 0, 0), (0, 0, 0))],
        bolt: [(0, (0, 0, 0), (0, 0, 0)), (2, (0, -0.075, 0), (0, 0, 0)), (5, (0, 0, 0), (0, 0, 0))],
        trigger: [(0, (0, 0, 0), (0, 0, 0)), (2, (0, -0.005, 0), (-14, 0, 0)), (6, (0, 0, 0), (0, 0, 0))],
    }, fps=60)

    record_nla_clip("Reload", {
        root: [(0, (0, 0, 0), (0, 0, 0)), (16, (-0.06, -0.01, -0.03), (12, 22, -10)), (68, (-0.05, -0.01, -0.02), (8, 18, -8)), (96, (0, 0, 0), (0, 0, 0))],
        mag_pivot: [
            (0, (-0.042, 0.055, -0.012), (0, 0, 0)),
            (22, (-0.08, 0.055, -0.22), (0, 0, -24)),
            (58, (-0.08, 0.055, -0.22), (0, 0, -24)),
            (78, (-0.042, 0.055, -0.012), (0, 0, 0)),
            (96, (-0.042, 0.055, -0.012), (0, 0, 0)),
        ],
        left_arm: [
            (0, (0, 0, 0), (0, 0, 0)),
            (20, (0.04, -0.08, -0.18), (15, 0, -14)),
            (60, (0.04, -0.08, -0.16), (15, 0, -14)),
            (96, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Draw", {
        root: [(0, (0.05, -0.07, -0.20), (-34, 12, -10)), (10, (0.01, -0.01, -0.02), (3, 0, 0)), (16, (0, 0, 0), (0, 0, 0))],
    }, fps=30)

    record_nla_clip("Holster", {
        root: [(0, (0, 0, 0), (0, 0, 0)), (8, (0.05, -0.07, -0.20), (-34, 12, -10))],
    }, fps=30)

    export_glb(os.path.join(target_dir, "lmg_mg42.glb"), export_animations=True)
