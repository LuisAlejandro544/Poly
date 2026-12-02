"""
Constructor modular de antebrazos y manos enguantadas tácticas en Blender
para vista en primera persona (soporta postura de rifle largo y pistola).
"""

import bmesh
from common_utils import add_box, create_mesh_object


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
