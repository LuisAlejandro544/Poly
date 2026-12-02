"""
Generador modular en Blender de la pistola automática Glock 18 (public/models/pistol_9mm.glb)
con armazón de polímero, corredera móvil con selector de ráfaga, cargador extendido,
mira frontal iluminada, brazos tácticos y pistas NLA (Idle, Fire, Reload, Draw).
"""

import math
import os
import bmesh
from mathutils import Matrix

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


def build_glock18(out_dir=None):
    """Construye la Glock 18 táctica con corredera móvil y animaciones NLA en Blender."""
    target_dir = out_dir or DEFAULT_OUT_DIR
    reset_scene()

    mat_poly = make_pbr_material("G18_PolymerFDE", (0.40, 0.27, 0.14), metallic=0.06, roughness=0.66)
    mat_mag = make_pbr_material("G18_CarbonMag", (0.06, 0.07, 0.085), metallic=0.12, roughness=0.62)
    mat_trigger = make_pbr_material("G18_TacticalTrigger", (0.62, 0.12, 0.06), metallic=0.36, roughness=0.36)
    mat_slide = make_pbr_material("G18_NitrideSlide", (0.09, 0.12, 0.16), metallic=0.86, roughness=0.22)
    mat_barrel = make_pbr_material("G18_BronzeBarrel", (0.64, 0.42, 0.14), metallic=0.92, roughness=0.18)
    mat_sight = make_pbr_material(
        "G18_WhiteSight",
        (0.20, 0.85, 0.45),
        metallic=0.0,
        roughness=0.25,
        emission=(0.2, 0.9, 0.45),
        emission_strength=1.2,
    )
    mat_sleeve = make_pbr_material("TacticalSleeve", (0.08, 0.09, 0.10), metallic=0.0, roughness=0.88)
    mat_glove = make_pbr_material("TacticalGlove", (0.04, 0.045, 0.05), metallic=0.05, roughness=0.76)

    root = create_empty("WeaponRoot")

    # Armazón de polímero con riel Picatinny y guardamonte cuadrado clásico
    bm_frame = bmesh.new()
    add_box(bm_frame, (0.028, 0.175, 0.020), center=(0.0, 0.022, -0.008), bevel_width=0.003)
    add_box(bm_frame, (0.024, 0.060, 0.008), center=(0.0, 0.075, -0.020), bevel_width=0.001)
    add_box(bm_frame, (0.014, 0.044, 0.004), center=(0.0, 0.002, -0.042), bevel_width=0.001)
    add_box(bm_frame, (0.014, 0.005, 0.024), center=(0.0, 0.023, -0.030), bevel_width=0.001)
    v_grip = add_box(bm_frame, (0.028, 0.044, 0.108), center=(0, 0, 0), bevel_width=0.005)
    bmesh.ops.rotate(bm_frame, verts=v_grip, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-18), 3, 'X'))
    bmesh.ops.translate(bm_frame, verts=v_grip, vec=(0.0, -0.046, -0.062))
    frame = create_mesh_object("Frame", bm_frame, mat_poly, parent=root, smooth=True)

    # Gatillo táctico anodizado
    bm_trig = bmesh.new()
    add_box(bm_trig, (0.006, 0.010, 0.022), center=(0.0, 0.004, -0.028), bevel_width=0.001)
    trigger = create_mesh_object("Trigger", bm_trig, mat_trigger, parent=frame, smooth=True)

    # Cañón de acero/bronce titanio visible en ventana de expulsión
    bm_bar = bmesh.new()
    add_cylinder(bm_bar, 0.007, 0.115, segments=14, center=(0.0, 0.056, 0.012), axis='Y')
    add_box(bm_bar, (0.018, 0.034, 0.014), center=(0.0, 0.022, 0.015), bevel_width=0.002)
    create_mesh_object("Barrel", bm_bar, mat_barrel, parent=frame, smooth=True)

    # Corredera cuadrada con estrías y selector de ráfaga Glock 18 en el lateral izquierdo
    bm_slide = bmesh.new()
    add_box(bm_slide, (0.028, 0.184, 0.026), center=(0.0, 0.018, 0.015), bevel_width=0.003)
    add_box(bm_slide, (0.006, 0.016, 0.012), center=(-0.016, -0.056, 0.015), bevel_width=0.001)
    add_box(bm_slide, (0.018, 0.010, 0.007), center=(0.0, -0.064, 0.031), bevel_width=0.001)
    add_box(bm_slide, (0.005, 0.008, 0.007), center=(0.0, 0.098, 0.031), bevel_width=0.001)
    slide = create_mesh_object("Slide", bm_slide, mat_slide, parent=frame, smooth=True)

    # Punto brillante de mira frontal
    bm_sight = bmesh.new()
    add_box(bm_sight, (0.003, 0.003, 0.003), center=(0.0, 0.095, 0.032))
    create_mesh_object("FrontSightDot", bm_sight, mat_sight, parent=slide, smooth=False)

    # Cargador extendido (33 rondas estilo Glock 18) con pivote para recarga
    mag_pivot = create_empty("MagazinePivot", parent=frame, location=(0.0, -0.048, -0.065))
    bm_mag = bmesh.new()
    v_m = add_box(bm_mag, (0.021, 0.032, 0.145), center=(0, 0, 0), bevel_width=0.002)
    bmesh.ops.rotate(bm_mag, verts=v_m, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-18), 3, 'X'))
    bmesh.ops.translate(bm_mag, verts=v_m, vec=(0.0, -0.006, -0.018))
    create_mesh_object("Magazine", bm_mag, mat_mag, parent=mag_pivot, smooth=True)

    create_empty("MuzzlePoint", parent=frame, location=(0.0, 0.122, 0.014))
    create_empty("EjectionPort", parent=frame, location=(0.016, 0.022, 0.020))

    left_arm, _right_arm = build_tactical_arms(mat_sleeve, mat_glove, root, style="pistol")

    # === Animaciones NLA ===
    record_nla_clip("Idle", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (30, (0, 0, -0.002), (-0.3, 0, 0)),
            (60, (0, 0, 0), (0, 0, 0)),
        ],
        slide: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
        mag_pivot: [(0, (0, -0.048, -0.065), (0, 0, 0)), (60, (0, -0.048, -0.065), (0, 0, 0))],
        left_arm: [(0, (0, 0, 0), (0, 0, 0)), (60, (0, 0, 0), (0, 0, 0))],
    }, fps=30)

    record_nla_clip("Fire", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (2, (0, -0.018, 0.006), (5.0, 0.2, 0)),
            (6, (0, 0, 0), (0, 0, 0)),
        ],
        slide: [
            (0, (0, 0, 0), (0, 0, 0)),
            (2, (0, -0.038, 0), (0, 0, 0)),
            (5, (0, 0, 0), (0, 0, 0)),
        ],
        trigger: [
            (0, (0, 0, 0), (0, 0, 0)),
            (2, (0, -0.005, 0), (-14, 0, 0)),
            (5, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=60)

    record_nla_clip("Reload", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (7, (0.01, -0.01, -0.02), (16, -18, 12)),
            (24, (0.01, -0.01, -0.03), (20, -22, 14)),
            (38, (0.01, 0.0, -0.01), (10, -10, 6)),
            (48, (0, 0, 0), (0, 0, 0)),
        ],
        mag_pivot: [
            (0, (0, -0.048, -0.065), (0, 0, 0)),
            (8, (0, -0.048, -0.065), (0, 0, 0)),
            (18, (0, -0.08, -0.26), (0, 0, 0)),
            (26, (0, -0.08, -0.24), (0, 0, 0)),
            (35, (0, -0.048, -0.065), (0, 0, 0)),
            (48, (0, -0.048, -0.065), (0, 0, 0)),
        ],
        left_arm: [
            (0, (0, 0, 0), (0, 0, 0)),
            (10, (-0.02, -0.04, -0.10), (14, 0, 8)),
            (24, (-0.02, -0.06, -0.22), (20, 0, 12)),
            (35, (0.0, -0.02, -0.04), (6, 0, 0)),
            (40, (0.01, 0.02, 0.02), (4, 8, 0)),
            (48, (0, 0, 0), (0, 0, 0)),
        ],
        slide: [
            (0, (0, 0, 0), (0, 0, 0)),
            (37, (0, 0, 0), (0, 0, 0)),
            (41, (0, -0.038, 0), (0, 0, 0)),
            (45, (0, 0, 0), (0, 0, 0)),
            (48, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Draw", {
        root: [
            (0, (0.03, -0.04, -0.16), (-36, 8, -12)),
            (7, (0.0, 0.0, -0.01), (3, 0, 0)),
            (12, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    record_nla_clip("Holster", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (6, (0.03, -0.04, -0.16), (-36, 8, -12)),
        ],
    }, fps=30)

    export_glb(os.path.join(target_dir, "pistol_9mm.glb"), export_animations=True)
