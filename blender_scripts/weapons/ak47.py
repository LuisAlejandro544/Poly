"""
Generador modular en Blender del rifle de asalto AK-47 (public/models/rifle_762.glb)
con receptor estampado, culata y guardamanos de madera, cargador curvo desmontable,
cerrojo cromado móvil, brazos tácticos y animaciones NLA (Idle, Fire, Reload, Draw).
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


def build_ak47(out_dir=None):
    """Construye la AK-47 clásica con animaciones NLA en Blender y exporta a rifle_762.glb."""
    target_dir = out_dir or DEFAULT_OUT_DIR
    reset_scene()

    mat_steel = make_pbr_material("AK_Steel", (0.11, 0.12, 0.14), metallic=0.88, roughness=0.34)
    mat_dark_steel = make_pbr_material("AK_DarkSteel", (0.06, 0.065, 0.075), metallic=0.82, roughness=0.44)
    mat_chrome = make_pbr_material("AK_BoltChrome", (0.62, 0.64, 0.67), metallic=0.95, roughness=0.20)
    mat_wood = make_pbr_material("AK_Wood", (0.34, 0.14, 0.06), metallic=0.0, roughness=0.52)
    mat_bakelite = make_pbr_material("AK_Bakelite", (0.28, 0.09, 0.04), metallic=0.05, roughness=0.38)
    mat_sleeve = make_pbr_material("TacticalSleeve", (0.08, 0.09, 0.10), metallic=0.0, roughness=0.88)
    mat_glove = make_pbr_material("TacticalGlove", (0.04, 0.045, 0.05), metallic=0.05, roughness=0.76)

    root = create_empty("WeaponRoot")

    # Receptor estampado y cubierta superior acanalada
    bm_rec = bmesh.new()
    add_box(bm_rec, (0.036, 0.25, 0.052), center=(0.0, 0.01, 0.0), bevel_width=0.004)
    add_box(bm_rec, (0.033, 0.23, 0.024), center=(0.0, 0.005, 0.032), bevel_width=0.006)
    # Guardamonte
    add_box(bm_rec, (0.012, 0.045, 0.004), center=(0.0, -0.045, -0.050), bevel_width=0.001)
    add_box(bm_rec, (0.012, 0.005, 0.026), center=(0.0, -0.023, -0.038), bevel_width=0.001)
    # Alza trasera
    add_box(bm_rec, (0.020, 0.048, 0.016), center=(0.0, 0.115, 0.048), bevel_width=0.002)
    receiver = create_mesh_object("Receiver", bm_rec, mat_steel, parent=root, smooth=True)

    # Culata de madera laminada (inclinación clásica AKM)
    bm_stock = bmesh.new()
    add_box(bm_stock, (0.034, 0.24, 0.068), center=(0.0, -0.22, -0.025), bevel_width=0.007)
    add_box(bm_stock, (0.035, 0.025, 0.092), center=(0.0, -0.33, -0.036), bevel_width=0.004)
    create_mesh_object("Buttstock", bm_stock, mat_wood, parent=receiver, smooth=True)

    # Pistolete de baquelita
    bm_grip = bmesh.new()
    verts_g = add_box(bm_grip, (0.028, 0.038, 0.105), center=(0.0, 0.0, 0.0), bevel_width=0.005)
    bmesh.ops.rotate(
        bm_grip,
        verts=verts_g,
        cent=(0, 0, 0),
        matrix=Matrix.Rotation(math.radians(-22), 3, 'X'),
    )
    bmesh.ops.translate(bm_grip, verts=verts_g, vec=(0.0, -0.075, -0.068))
    create_mesh_object("PistolGrip", bm_grip, mat_bakelite, parent=receiver, smooth=True)

    # Guardamanos superior e inferior de madera
    bm_hg = bmesh.new()
    add_box(bm_hg, (0.038, 0.175, 0.034), center=(0.0, 0.225, -0.004), bevel_width=0.007)
    add_box(bm_hg, (0.032, 0.145, 0.024), center=(0.0, 0.215, 0.025), bevel_width=0.006)
    create_mesh_object("Handguard", bm_hg, mat_wood, parent=receiver, smooth=True)

    # Cañón, tubo de gases, baqueta y compensador inclinado clásico
    bm_barrel = bmesh.new()
    add_cylinder(bm_barrel, 0.010, 0.36, segments=16, center=(0.0, 0.315, 0.006), axis='Y')
    add_cylinder(bm_barrel, 0.009, 0.16, segments=14, center=(0.0, 0.23, 0.026), axis='Y')
    # Bloque de gas y mira delantera con orejas protectoras
    add_box(bm_barrel, (0.020, 0.026, 0.038), center=(0.0, 0.34, 0.016), bevel_width=0.002)
    add_box(bm_barrel, (0.020, 0.024, 0.044), center=(0.0, 0.455, 0.022), bevel_width=0.002)
    add_box(bm_barrel, (0.004, 0.006, 0.018), center=(-0.008, 0.455, 0.048), bevel_width=0.001)
    add_box(bm_barrel, (0.004, 0.006, 0.018), center=(0.008, 0.455, 0.048), bevel_width=0.001)
    add_cylinder(bm_barrel, 0.002, 0.014, segments=8, center=(0.0, 0.455, 0.047), axis='Z')
    # Baqueta inferior
    add_cylinder(bm_barrel, 0.003, 0.28, segments=8, center=(0.0, 0.31, -0.012), axis='Y')
    # Freno de boca inclinado
    add_tapered_cylinder(bm_barrel, 0.012, 0.013, 0.038, segments=14, center=(0.0, 0.505, 0.006), axis='Y')
    create_mesh_object("BarrelAssembly", bm_barrel, mat_dark_steel, parent=receiver, smooth=True)

    # Gatillo
    bm_trig = bmesh.new()
    add_box(bm_trig, (0.006, 0.012, 0.028), center=(0.0, -0.042, -0.036), bevel_width=0.001)
    trigger = create_mesh_object("Trigger", bm_trig, mat_dark_steel, parent=receiver, smooth=True)

    # Cerrojo móvil con maneta de carga en el lado derecho (+X)
    bm_bolt = bmesh.new()
    add_box(bm_bolt, (0.010, 0.075, 0.018), center=(0.016, 0.035, 0.015), bevel_width=0.002)
    add_box(bm_bolt, (0.024, 0.012, 0.010), center=(0.028, 0.060, 0.014), bevel_width=0.002)
    bolt = create_mesh_object("BoltCarrier", bm_bolt, mat_chrome, parent=receiver, smooth=True)

    # Cargador curvo banana 7.62x39 bajo pivote para extracción/inserción realista
    mag_pivot = create_empty("MagazinePivot", parent=receiver, location=(0.0, 0.075, -0.022))
    bm_mag = bmesh.new()
    segs = 5
    for i in range(segs):
        t = i / (segs - 1)
        angle = math.radians(t * 28.0)
        dy = math.sin(angle) * 0.145
        dz = -0.035 - t * 0.16
        v = add_box(bm_mag, (0.026, 0.068, 0.046), center=(0, 0, 0), bevel_width=0.003)
        bmesh.ops.rotate(bm_mag, verts=v, cent=(0, 0, 0), matrix=Matrix.Rotation(-angle, 3, 'X'))
        bmesh.ops.translate(bm_mag, verts=v, vec=(0.0, dy, dz))
    create_mesh_object("Magazine", bm_mag, mat_dark_steel, parent=mag_pivot, smooth=True)

    # Marcadores de boca de cañón y ventana de expulsión
    create_empty("MuzzlePoint", parent=receiver, location=(0.0, 0.53, 0.006))
    create_empty("EjectionPort", parent=receiver, location=(0.024, 0.042, 0.018))

    left_arm, right_arm = build_tactical_arms(mat_sleeve, mat_glove, root, style="rifle")

    # === Animaciones NLA en Blender ===
    record_nla_clip("Idle", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (30, (0, 0, -0.003), (-0.4, 0, 0)),
            (60, (0, 0, 0), (0, 0, 0)),
        ],
        bolt: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        mag_pivot: [(0, (0, 0.075, -0.022), (0, 0, 0)), (60, (0, 0.075, -0.022), (0, 0, 0))],
        left_arm: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        right_arm: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
    }, fps=30)

    record_nla_clip("Fire", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (2, (0, -0.028, 0.008), (3.6, 0.3, -0.5)),
            (6, (0, -0.008, 0.002), (0.8, 0, 0)),
            (9, (0, 0, 0), (0, 0, 0)),
        ],
        bolt: [
            (0, (0, 0, 0), (0, 0, 0)),
            (2, (0, -0.068, 0), (0, 0, 0)),
            (5, (0, 0, 0), (0, 0, 0)),
            (9, (0, 0, 0), (0, 0, 0)),
        ],
        trigger: [
            (0, (0, 0, 0), (0, 0, 0)),
            (2, (0, -0.006, 0), (-15, 0, 0)),
            (6, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=60)

    record_nla_clip("Reload", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (8, (-0.06, -0.01, -0.02), (10, 26, -12)),
            (26, (-0.07, -0.01, -0.03), (14, 30, -14)),
            (40, (-0.05, 0.0, -0.015), (8, 20, -8)),
            (52, (-0.02, 0.01, -0.005), (4, 10, -4)),
            (64, (0, 0, 0), (0, 0, 0)),
        ],
        mag_pivot: [
            (0, (0, 0.075, -0.022), (0, 0, 0)),
            (10, (0, 0.075, -0.022), (0, 0, 0)),
            (18, (0, 0.11, -0.11), (-24, 0, 0)),
            (26, (-0.04, 0.09, -0.28), (-35, 0, 0)),
            (32, (-0.04, 0.09, -0.26), (-22, 0, 0)),
            (40, (0, 0.10, -0.08), (-18, 0, 0)),
            (45, (0, 0.075, -0.022), (0, 0, 0)),
            (64, (0, 0.075, -0.022), (0, 0, 0)),
        ],
        left_arm: [
            (0, (0, 0, 0), (0, 0, 0)),
            (10, (0.04, -0.10, -0.06), (8, 0, -12)),
            (24, (0.02, -0.12, -0.22), (18, 0, -18)),
            (42, (0.03, -0.10, -0.05), (8, 0, -10)),
            (49, (0.09, -0.12, 0.02), (12, -10, -15)),
            (57, (0.09, -0.19, 0.02), (12, -10, -15)),
            (64, (0, 0, 0), (0, 0, 0)),
        ],
        bolt: [
            (0, (0, 0, 0), (0, 0, 0)),
            (49, (0, 0, 0), (0, 0, 0)),
            (55, (0, -0.072, 0), (0, 0, 0)),
            (59, (0, 0, 0), (0, 0, 0)),
            (64, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Draw", {
        root: [
            (0, (0.04, -0.06, -0.18), (-32, 10, -10)),
            (8, (0.01, -0.01, -0.02), (4, 0, 0)),
            (14, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Holster", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (7, (0.04, -0.06, -0.18), (-34, 10, -10)),
        ],
    }, fps=30)

    export_glb(os.path.join(target_dir, "rifle_762.glb"), export_animations=True)
