"""
Generador en Blender de los modelos 3D de armas y casquillo para el FPS:
1. public/models/rifle_762.glb (AK-47 clásica con culata/guardamanos de madera,
   cargador curvo desmontable, cerrojo móvil, brazos tácticos y clips Idle/Fire/Reload/Draw).
2. public/models/pistol_9mm.glb (Glock 18 automática con corredera móvil, selector de fuego,
   cargador extendido, brazos tácticos y clips Idle/Fire/Reload/Draw).
3. public/models/shell_casing.glb (casquillo de latón con reborde y boca hueca).
"""

import os
import sys
import math
import bpy
import bmesh
from mathutils import Matrix

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from common_utils import (
    reset_scene,
    make_pbr_material,
    create_mesh_object,
    create_empty,
    add_box,
    add_cylinder,
    add_tapered_cylinder,
    record_nla_clip,
    export_glb,
)

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "models"))


def build_tactical_arms(mat_sleeve, mat_glove, parent, style="rifle"):
    """
    Construye antebrazos y manos enguantadas en Blender para vista en primera persona.
    Retorna (left_arm, right_arm) para animar recarga, retroceso y desenfunde.
    """
    if style == "rifle":
        # Brazo derecho sujetando el pistolete del AK-47
        bm_r = bmesh.new()
        add_box(bm_r, (0.056, 0.22, 0.056), center=(0.032, -0.21, -0.095), bevel_width=0.010)
        add_box(bm_r, (0.048, 0.075, 0.052), center=(0.0, -0.078, -0.072), bevel_width=0.008)
        right_arm = create_mesh_object("RightArm", bm_r, mat_glove, parent=parent, smooth=True)

        # Manga táctica derecha
        bm_rs = bmesh.new()
        add_box(bm_rs, (0.064, 0.18, 0.064), center=(0.045, -0.27, -0.11), bevel_width=0.01)
        create_mesh_object("RightSleeve", bm_rs, mat_sleeve, parent=right_arm, smooth=True)

        # Brazo izquierdo sujetando el guardamanos (se anima al recargar)
        bm_l = bmesh.new()
        add_box(bm_l, (0.054, 0.24, 0.054), center=(-0.085, -0.01, -0.082), bevel_width=0.010)
        add_box(bm_l, (0.046, 0.075, 0.044), center=(-0.012, 0.195, -0.018), bevel_width=0.008)
        left_arm = create_mesh_object("LeftArm", bm_l, mat_glove, parent=parent, smooth=True)

        bm_ls = bmesh.new()
        add_box(bm_ls, (0.062, 0.19, 0.062), center=(-0.105, -0.08, -0.10), bevel_width=0.01)
        create_mesh_object("LeftSleeve", bm_ls, mat_sleeve, parent=left_arm, smooth=True)
        return left_arm, right_arm
    else:
        # Agarre de pistola a dos manos
        bm_r = bmesh.new()
        add_box(bm_r, (0.052, 0.21, 0.052), center=(0.030, -0.18, -0.092), bevel_width=0.010)
        add_box(bm_r, (0.044, 0.070, 0.056), center=(0.0, -0.032, -0.054), bevel_width=0.008)
        right_arm = create_mesh_object("RightArm", bm_r, mat_glove, parent=parent, smooth=True)

        bm_rs = bmesh.new()
        add_box(bm_rs, (0.060, 0.17, 0.060), center=(0.042, -0.24, -0.108), bevel_width=0.01)
        create_mesh_object("RightSleeve", bm_rs, mat_sleeve, parent=right_arm, smooth=True)

        bm_l = bmesh.new()
        add_box(bm_l, (0.050, 0.21, 0.050), center=(-0.050, -0.16, -0.096), bevel_width=0.010)
        add_box(bm_l, (0.048, 0.070, 0.052), center=(-0.010, -0.025, -0.056), bevel_width=0.008)
        left_arm = create_mesh_object("LeftArm", bm_l, mat_glove, parent=parent, smooth=True)

        bm_ls = bmesh.new()
        add_box(bm_ls, (0.058, 0.17, 0.058), center=(-0.062, -0.22, -0.112), bevel_width=0.01)
        create_mesh_object("LeftSleeve", bm_ls, mat_sleeve, parent=left_arm, smooth=True)
        return left_arm, right_arm


def build_ak47():
    """Construye la AK-47 clásica con animaciones NLA en Blender y exporta a rifle_762.glb."""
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
    # 1. Idle (respiración sutil)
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

    # 2. Fire (retroceso rápido + golpe del cerrojo hacia atrás)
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

    # 3. Reload (inclinación táctica hacia el centro, extracción de cargador curvo, inserción nueva y cerrojo)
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

    # 4. Draw (desenfunde rápido desde abajo)
    record_nla_clip("Draw", {
        root: [
            (0, (0.04, -0.06, -0.18), (-32, 10, -10)),
            (8, (0.01, -0.01, -0.02), (4, 0, 0)),
            (14, (0, 0, 0), (0, 0, 0)),
        ],
    }, fps=30)

    export_glb(os.path.join(OUT_DIR, "rifle_762.glb"), export_animations=True)


def build_glock18():
    """Construye la Glock 18 táctica con corredera móvil y animaciones NLA en Blender."""
    reset_scene()

    mat_poly = make_pbr_material("G18_Polymer", (0.08, 0.085, 0.095), metallic=0.08, roughness=0.72)
    mat_slide = make_pbr_material("G18_NitrideSlide", (0.14, 0.15, 0.17), metallic=0.86, roughness=0.30)
    mat_barrel = make_pbr_material("G18_SteelBarrel", (0.28, 0.29, 0.32), metallic=0.92, roughness=0.24)
    mat_sight = make_pbr_material("G18_WhiteSight", (0.90, 0.92, 0.94), metallic=0.0, roughness=0.30, emission=(0.4, 0.9, 0.5), emission_strength=0.4)
    mat_sleeve = make_pbr_material("TacticalSleeve", (0.08, 0.09, 0.10), metallic=0.0, roughness=0.88)
    mat_glove = make_pbr_material("TacticalGlove", (0.04, 0.045, 0.05), metallic=0.05, roughness=0.76)

    root = create_empty("WeaponRoot")

    # Armazón de polímero con riel Picatinny y guardamonte cuadrado clásico
    bm_frame = bmesh.new()
    add_box(bm_frame, (0.028, 0.175, 0.020), center=(0.0, 0.022, -0.008), bevel_width=0.003)
    # Riel inferior
    add_box(bm_frame, (0.024, 0.060, 0.008), center=(0.0, 0.075, -0.020), bevel_width=0.001)
    # Guardamonte
    add_box(bm_frame, (0.014, 0.044, 0.004), center=(0.0, 0.002, -0.042), bevel_width=0.001)
    add_box(bm_frame, (0.014, 0.005, 0.024), center=(0.0, 0.023, -0.030), bevel_width=0.001)
    # Empuñadura ergonómica inclinada
    v_grip = add_box(bm_frame, (0.028, 0.044, 0.108), center=(0, 0, 0), bevel_width=0.005)
    bmesh.ops.rotate(bm_frame, verts=v_grip, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-18), 3, 'X'))
    bmesh.ops.translate(bm_frame, verts=v_grip, vec=(0.0, -0.046, -0.062))
    frame = create_mesh_object("Frame", bm_frame, mat_poly, parent=root, smooth=True)

    # Gatillo
    bm_trig = bmesh.new()
    add_box(bm_trig, (0.006, 0.010, 0.022), center=(0.0, 0.004, -0.028), bevel_width=0.001)
    trigger = create_mesh_object("Trigger", bm_trig, mat_poly, parent=frame, smooth=True)

    # Cañón de acero visible en ventana de expulsión
    bm_bar = bmesh.new()
    add_cylinder(bm_bar, 0.007, 0.115, segments=14, center=(0.0, 0.056, 0.012), axis='Y')
    add_box(bm_bar, (0.018, 0.034, 0.014), center=(0.0, 0.022, 0.015), bevel_width=0.002)
    create_mesh_object("Barrel", bm_bar, mat_barrel, parent=frame, smooth=True)

    # Corredera cuadrada con estrías y selector de ráfaga Glock 18 en el lateral izquierdo
    bm_slide = bmesh.new()
    add_box(bm_slide, (0.028, 0.184, 0.026), center=(0.0, 0.018, 0.015), bevel_width=0.003)
    # Selector de fuego G18
    add_box(bm_slide, (0.006, 0.016, 0.012), center=(-0.016, -0.056, 0.015), bevel_width=0.001)
    # Alza y punto de mira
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
    create_mesh_object("Magazine", bm_mag, mat_poly, parent=mag_pivot, smooth=True)

    create_empty("MuzzlePoint", parent=frame, location=(0.0, 0.122, 0.014))
    create_empty("EjectionPort", parent=frame, location=(0.016, 0.022, 0.020))

    left_arm, right_arm = build_tactical_arms(mat_sleeve, mat_glove, root, style="pistol")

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

    export_glb(os.path.join(OUT_DIR, "pistol_9mm.glb"), export_animations=True)


def build_shell_casing():
    """Construye el casquillo de latón eyectado al disparar (public/models/shell_casing.glb)."""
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
    export_glb(os.path.join(OUT_DIR, "shell_casing.glb"), export_animations=False)


if __name__ == "__main__":
    build_ak47()
    build_glock18()
    build_shell_casing()
