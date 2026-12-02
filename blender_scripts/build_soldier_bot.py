"""
Generador en Blender del modelo 3D articulado de soldado táctico (public/models/soldier_bot.glb).
Se utiliza tanto para bots aliados como para bots enemigos (el motor Three.js tiñe los materiales
ArmorMat y UniformMat por equipo). Incluye animaciones NLA: Idle, Run, Shoot y Death.
"""

import os
import sys
import math
import bpy
import bmesh

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from common_utils import (
    reset_scene,
    make_pbr_material,
    create_mesh_object,
    create_empty,
    add_box,
    add_cylinder,
    record_nla_clip,
    export_glb,
)

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "models"))


def build_soldier_bot():
    reset_scene()

    mat_uniform = make_pbr_material("UniformMat", (0.24, 0.27, 0.30), metallic=0.0, roughness=0.85)
    mat_armor = make_pbr_material("ArmorMat", (0.16, 0.22, 0.30), metallic=0.15, roughness=0.55)
    mat_gear = make_pbr_material("GearMat", (0.09, 0.10, 0.11), metallic=0.25, roughness=0.65)
    mat_skin = make_pbr_material("SkinMat", (0.64, 0.46, 0.36), metallic=0.0, roughness=0.68)
    mat_visor = make_pbr_material("VisorMat", (0.12, 0.16, 0.22), metallic=0.85, roughness=0.15, emission=(0.15, 0.35, 0.55), emission_strength=0.35)
    mat_gun = make_pbr_material("BotGunMat", (0.10, 0.11, 0.12), metallic=0.85, roughness=0.36)
    mat_wood = make_pbr_material("BotGunWood", (0.32, 0.14, 0.06), metallic=0.0, roughness=0.55)

    # Pivote en el suelo (0,0,0), mirando hacia +Y (en Three.js -Z)
    root = create_empty("BotRoot")
    pelvis = create_empty("Pelvis", parent=root, location=(0.0, 0.0, 0.94))

    # Cinturón táctico con cartucheras laterales
    bm_pelvis = bmesh.new()
    add_box(bm_pelvis, (0.34, 0.22, 0.16), center=(0, 0, 0), bevel_width=0.025)
    add_box(bm_pelvis, (0.37, 0.25, 0.065), center=(0, 0, 0.05), bevel_width=0.01)
    add_box(bm_pelvis, (0.06, 0.10, 0.10), center=(-0.19, 0, 0.02), bevel_width=0.01)
    add_box(bm_pelvis, (0.06, 0.10, 0.10), center=(0.19, 0, 0.02), bevel_width=0.01)
    create_mesh_object("PelvisMesh", bm_pelvis, mat_gear, parent=pelvis, smooth=True)

    # Torso + chaleco balístico con placas, hombreras y porta-cargadores
    torso = create_empty("Torso", parent=pelvis, location=(0.0, 0.0, 0.10))
    bm_torso = bmesh.new()
    add_box(bm_torso, (0.38, 0.23, 0.44), center=(0, 0, 0.22), bevel_width=0.03)
    create_mesh_object("TorsoUniform", bm_torso, mat_uniform, parent=torso, smooth=True)

    bm_vest = bmesh.new()
    add_box(bm_vest, (0.41, 0.27, 0.36), center=(0, 0.01, 0.23), bevel_width=0.025)
    # Bolsillos de cargadores frontales y hombreras tácticas
    for dx in (-0.10, 0.0, 0.10):
        add_box(bm_vest, (0.075, 0.045, 0.13), center=(dx, 0.145, 0.14), bevel_width=0.008)
    add_box(bm_vest, (0.10, 0.16, 0.12), center=(-0.22, 0.0, 0.36), bevel_width=0.018)
    add_box(bm_vest, (0.10, 0.16, 0.12), center=(0.22, 0.0, 0.36), bevel_width=0.018)
    # Mochila trasera compacta
    add_box(bm_vest, (0.26, 0.11, 0.30), center=(0, -0.17, 0.24), bevel_width=0.02)
    create_mesh_object("PlateCarrier", bm_vest, mat_armor, parent=torso, smooth=True)

    # Cabeza con pasamontañas, piel visible en rostro, casco balístico con montura NVG y visor
    head = create_empty("Head", parent=torso, location=(0.0, 0.0, 0.48))
    bm_head = bmesh.new()
    add_box(bm_head, (0.19, 0.21, 0.22), center=(0, 0, 0.11), bevel_width=0.04)
    create_mesh_object("HeadBase", bm_head, mat_gear, parent=head, smooth=True)

    bm_face = bmesh.new()
    add_box(bm_face, (0.13, 0.03, 0.06), center=(0, 0.095, 0.115), bevel_width=0.008)
    create_mesh_object("FaceSkin", bm_face, mat_skin, parent=head, smooth=True)

    bm_helmet = bmesh.new()
    add_box(bm_helmet, (0.24, 0.26, 0.15), center=(0, -0.01, 0.17), bevel_width=0.045)
    add_box(bm_helmet, (0.055, 0.035, 0.045), center=(0, 0.125, 0.185), bevel_width=0.006)
    create_mesh_object("Helmet", bm_helmet, mat_armor, parent=head, smooth=True)

    bm_visor = bmesh.new()
    add_box(bm_visor, (0.18, 0.05, 0.07), center=(0, 0.105, 0.125), bevel_width=0.012)
    create_mesh_object("Visor", bm_visor, mat_visor, parent=head, smooth=True)

    # Piernas articuladas con rodilleras tácticas y botas de combate
    leg_l = create_empty("LegL", parent=pelvis, location=(-0.11, 0.0, -0.04))
    bm_ll = bmesh.new()
    add_box(bm_ll, (0.14, 0.16, 0.44), center=(0, 0, -0.22), bevel_width=0.025)
    add_box(bm_ll, (0.13, 0.14, 0.36), center=(0, 0, -0.60), bevel_width=0.02)
    create_mesh_object("LegLMesh", bm_ll, mat_uniform, parent=leg_l, smooth=True)
    bm_bl = bmesh.new()
    add_box(bm_bl, (0.14, 0.24, 0.14), center=(0, 0.04, -0.83), bevel_width=0.02)
    add_box(bm_bl, (0.12, 0.05, 0.11), center=(0, 0.08, -0.44), bevel_width=0.015)
    create_mesh_object("BootL", bm_bl, mat_gear, parent=leg_l, smooth=True)

    leg_r = create_empty("LegR", parent=pelvis, location=(0.11, 0.0, -0.04))
    bm_lr = bmesh.new()
    add_box(bm_lr, (0.14, 0.16, 0.44), center=(0, 0, -0.22), bevel_width=0.025)
    add_box(bm_lr, (0.13, 0.14, 0.36), center=(0, 0, -0.60), bevel_width=0.02)
    create_mesh_object("LegRMesh", bm_lr, mat_uniform, parent=leg_r, smooth=True)
    bm_br = bmesh.new()
    add_box(bm_br, (0.14, 0.24, 0.14), center=(0, 0.04, -0.83), bevel_width=0.02)
    add_box(bm_br, (0.12, 0.05, 0.11), center=(0, 0.08, -0.44), bevel_width=0.015)
    create_mesh_object("BootR", bm_br, mat_gear, parent=leg_r, smooth=True)

    # Brazos articulados sosteniendo rifle táctico
    arm_l = create_empty("ArmL", parent=torso, location=(-0.24, 0.02, 0.38))
    bm_al = bmesh.new()
    add_box(bm_al, (0.11, 0.26, 0.11), center=(0.06, 0.16, -0.10), bevel_width=0.02)
    create_mesh_object("ArmLMesh", bm_al, mat_uniform, parent=arm_l, smooth=True)

    arm_r = create_empty("ArmR", parent=torso, location=(0.24, 0.02, 0.38))
    bm_ar = bmesh.new()
    add_box(bm_ar, (0.11, 0.28, 0.11), center=(-0.06, 0.16, -0.10), bevel_width=0.02)
    create_mesh_object("ArmRMesh", bm_ar, mat_uniform, parent=arm_r, smooth=True)

    # Rifle de servicio del bot en tercera persona
    bot_rifle = create_empty("BotRifle", parent=torso, location=(0.08, 0.34, 0.24))
    bm_r = bmesh.new()
    add_box(bm_r, (0.045, 0.34, 0.075), center=(0, 0.0, 0), bevel_width=0.006)
    add_cylinder(bm_r, 0.012, 0.34, segments=10, center=(0, 0.30, 0.01), axis='Y')
    add_box(bm_r, (0.032, 0.07, 0.16), center=(0, 0.06, -0.10), bevel_width=0.004)
    create_mesh_object("BotRifleSteel", bm_r, mat_gun, parent=bot_rifle, smooth=True)

    bm_rw = bmesh.new()
    add_box(bm_rw, (0.042, 0.22, 0.075), center=(0, -0.24, -0.02), bevel_width=0.006)
    add_box(bm_rw, (0.046, 0.16, 0.050), center=(0, 0.20, 0.0), bevel_width=0.006)
    create_mesh_object("BotRifleWood", bm_rw, mat_wood, parent=bot_rifle, smooth=True)

    create_empty("BotMuzzle", parent=bot_rifle, location=(0.0, 0.48, 0.01))

    # === Animaciones NLA ===
    # Idle
    record_nla_clip("Idle", {
        pelvis: [(0, (0, 0, 0.94), (0, 0, 0)), (25, (0, 0, 0.925), (0, 0, 0)), (50, (0, 0, 0.94), (0, 0, 0))],
        torso: [(0, (0, 0, 0.10), (0, 0, -8)), (25, (0, 0, 0.10), (2, 0, -6)), (50, (0, 0, 0.10), (0, 0, -8))],
        leg_l: [(0, (-0.11, 0, -0.04), (4, 0, 0)), (50, (-0.11, 0, -0.04), (4, 0, 0))],
        leg_r: [(0, (0.11, 0, -0.04), (-4, 0, 0)), (50, (0.11, 0, -0.04), (-4, 0, 0))],
    }, fps=30)

    # Run (ciclo de zancada militar)
    record_nla_clip("Run", {
        pelvis: [
            (0, (0, 0, 0.94), (0, 0, 0)),
            (6, (0, 0, 0.90), (0, 0, 0)),
            (12, (0, 0, 0.94), (0, 0, 0)),
            (18, (0, 0, 0.90), (0, 0, 0)),
            (24, (0, 0, 0.94), (0, 0, 0)),
        ],
        torso: [
            (0, (0, 0, 0.10), (-10, 0, -6)),
            (12, (0, 0, 0.10), (-12, 0, 4)),
            (24, (0, 0, 0.10), (-10, 0, -6)),
        ],
        leg_l: [
            (0, (-0.11, 0, -0.04), (36, 0, 0)),
            (12, (-0.11, 0, -0.04), (-36, 0, 0)),
            (24, (-0.11, 0, -0.04), (36, 0, 0)),
        ],
        leg_r: [
            (0, (0.11, 0, -0.04), (-36, 0, 0)),
            (12, (0.11, 0, -0.04), (36, 0, 0)),
            (24, (0.11, 0, -0.04), (-36, 0, 0)),
        ],
    }, fps=30)

    # Shoot
    record_nla_clip("Shoot", {
        torso: [
            (0, (0, 0, 0.10), (0, 0, -10)),
            (3, (0, 0, 0.10), (5, 0, -10)),
            (8, (0, 0, 0.10), (0, 0, -10)),
        ],
        bot_rifle: [
            (0, (0.08, 0.34, 0.24), (0, 0, 0)),
            (3, (0.08, 0.30, 0.25), (4, 0, 0)),
            (8, (0.08, 0.34, 0.24), (0, 0, 0)),
        ],
    }, fps=30)

    # Crouch (agachado en cobertura)
    record_nla_clip("Crouch", {
        pelvis: [(0, (0, 0, 0.94), (0, 0, 0)), (10, (0, -0.04, 0.56), (0, 0, 0)), (30, (0, -0.04, 0.55), (0, 0, 0))],
        torso: [(0, (0, 0, 0.10), (0, 0, -8)), (10, (0, 0.04, 0.10), (-14, 0, -8)), (30, (0, 0.04, 0.10), (-14, 0, -8))],
        leg_l: [(0, (-0.11, 0, -0.04), (4, 0, 0)), (10, (-0.12, 0.06, -0.04), (48, 0, 0)), (30, (-0.12, 0.06, -0.04), (48, 0, 0))],
        leg_r: [(0, (0.11, 0, -0.04), (-4, 0, 0)), (10, (0.12, -0.04, -0.04), (-52, 0, 0)), (30, (0.12, -0.04, -0.04), (-52, 0, 0))],
    }, fps=30)

    # Prone (cuerpo a tierra apuntando)
    record_nla_clip("Prone", {
        root: [(0, (0, 0, 0), (0, 0, 0)), (14, (0, -0.10, 0.20), (-78, 0, 0)), (34, (0, -0.10, 0.20), (-78, 0, 0))],
        head: [(0, (0, 0, 0.48), (0, 0, 0)), (14, (0, 0, 0.48), (58, 0, 0)), (34, (0, 0, 0.48), (58, 0, 0))],
    }, fps=30)

    # StandUp (levantarse desde agachado/acostado a postura de combate)
    record_nla_clip("StandUp", {
        root: [(0, (0, -0.06, 0.14), (-46, 0, 0)), (10, (0, 0, 0.02), (-10, 0, 0)), (16, (0, 0, 0), (0, 0, 0))],
        pelvis: [(0, (0, -0.03, 0.62), (0, 0, 0)), (10, (0, 0, 0.88), (0, 0, 0)), (16, (0, 0, 0.94), (0, 0, 0))],
        torso: [(0, (0, 0.03, 0.10), (-12, 0, -8)), (16, (0, 0, 0.10), (0, 0, -8))],
    }, fps=30)

    # Death (caída hacia atrás al ser eliminado)
    record_nla_clip("Death", {
        root: [
            (0, (0, 0, 0), (0, 0, 0)),
            (10, (0, -0.18, 0.02), (45, 0, 8)),
            (18, (0, -0.45, 0.10), (88, 0, 14)),
        ],
    }, fps=30)

    export_glb(os.path.join(OUT_DIR, "soldier_bot.glb"), export_animations=True)


if __name__ == "__main__":
    build_soldier_bot()
