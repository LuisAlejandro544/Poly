"""
Generador modular en Blender del campo de batalla "Trincheras" (public/models/trincheras.glb):
playa anfibia con 6 lanchas de desembarco Higgins LCVP con rampa abatible, erizos checos,
alambradas, trincheras excavadas con pasarelas de madera, búnkeres de hormigón, cráteres
de artillería y aldea fortificada al norte con casas transitables (D1/D2).
"""

import os
import bmesh

from common_utils import (
    add_box,
    create_empty,
    create_mesh_object,
    export_glb,
    make_pbr_material,
    reset_scene,
)
from .collider_registry import ColliderRegistry

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEFAULT_OUT_GLB = os.path.join(ROOT_DIR, "public", "models", "trincheras.glb")
DEFAULT_OUT_JSON = os.path.join(ROOT_DIR, "src", "game", "trincherasColliders.json")


def build_trincheras(out_glb=None, out_json=None):
    """Construye la escena Trincheras en Blender y exporta GLB + colliders JSON."""
    glb_path = out_glb or DEFAULT_OUT_GLB
    json_path = out_json or DEFAULT_OUT_JSON

    reset_scene()
    registry = ColliderRegistry()

    mat_mud = make_pbr_material("Trench_Mud", (0.24, 0.19, 0.14), metallic=0.0, roughness=0.92)
    mat_sand = make_pbr_material("Trench_BeachSand", (0.58, 0.50, 0.36), metallic=0.0, roughness=0.90)
    mat_water = make_pbr_material("Trench_Ocean", (0.06, 0.18, 0.28), metallic=0.12, roughness=0.18)
    mat_timber = make_pbr_material("Trench_Timber", (0.28, 0.18, 0.10), metallic=0.0, roughness=0.84)
    mat_concrete = make_pbr_material("Trench_Concrete", (0.42, 0.41, 0.38), metallic=0.04, roughness=0.88)
    mat_steel = make_pbr_material("Trench_HigginsSteel", (0.18, 0.21, 0.23), metallic=0.72, roughness=0.46)
    mat_house_wall = make_pbr_material("Trench_HouseStone", (0.55, 0.48, 0.40), metallic=0.0, roughness=0.88)
    mat_house_roof = make_pbr_material("Trench_HouseRoof", (0.44, 0.18, 0.12), metallic=0.05, roughness=0.72)

    root = create_empty("TrincherasMap")

    # Suelo base de tierra y playa
    bm_mud = bmesh.new()
    add_box(bm_mud, (280.0, 220.0, 0.4), center=(0, -30.0, -0.25))
    create_mesh_object("BattlefieldMud", bm_mud, mat_mud, parent=root)

    bm_sand = bmesh.new()
    add_box(bm_sand, (280.0, 44.0, 0.4), center=(0, 98.0, -0.35))
    create_mesh_object("BeachSand", bm_sand, mat_sand, parent=root)

    bm_water = bmesh.new()
    add_box(bm_water, (340.0, 90.0, 0.2), center=(0, 145.0, -0.68))
    create_mesh_object("OceanWater", bm_water, mat_water, parent=root)

    # Lanchas Higgins en la costa
    for idx, hx in enumerate((-78.0, -46.0, -16.0, 16.0, 46.0, 78.0)):
        bm_craft = bmesh.new()
        add_box(bm_craft, (3.8, 10.6, 1.5), center=(hx, 112.0, 0.6))
        create_mesh_object(f"HigginsHull_{idx}", bm_craft, mat_steel, parent=root)

    # Casas de la aldea fortificada D1/D2
    bm_walls = bmesh.new()
    bm_roofs = bmesh.new()
    for cx, cz in ((-78, -92), (-48, -108), (0, -112), (48, -108), (78, -92)):
        add_box(bm_walls, (12.0, 10.0, 3.8), center=(cx, cz, 1.9))
        add_box(bm_roofs, (12.8, 10.8, 1.2), center=(cx, cz, 4.4))
        registry.add_box(cx - 6, 0, cz - 5, cx + 6, 3.8, cz + 5, "village_house")
    create_mesh_object("VillageHousesWalls", bm_walls, mat_house_wall, parent=root)
    create_mesh_object("VillageHousesRoofs", bm_roofs, mat_house_roof, parent=root)

    # Búnkeres costeros y centrales
    bm_bunkers = bmesh.new()
    for bx, bz in ((-76, 74), (76, 74), (0, 46), (-32, 22), (32, 22)):
        add_box(bm_bunkers, (8.6, 6.2, 2.9), center=(bx, bz, 1.45))
        registry.add_box(bx - 4.3, 0, bz - 3.1, bx + 4.3, 2.9, bz + 3.1, "bunker")
    create_mesh_object("ConcreteBunkers", bm_bunkers, mat_concrete, parent=root)

    bm_timber = bmesh.new()
    add_box(bm_timber, (188.0, 3.6, 0.14), center=(0, 61.0, -0.92))
    create_mesh_object("TrenchDuckboards", bm_timber, mat_timber, parent=root)

    export_glb(glb_path, export_animations=False)
    registry.save_json(json_path)
