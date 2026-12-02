"""
Ensamblador modular del mapa urbano destruido "Metropolitano": combina materiales PBR,
suelo, aceras, 4 edificios con acceso interior, pabellón central del Metro, perímetro,
coberturas tácticas y horizonte lejano, exportando GLB y metropolitanoColliders.json.
Sincronizado en tiempo real con `src/game/engine/mapDestructionAndClimb.ts` (rampa de
paso elevado hacia el techo del Metro, pasarelas metálicas a 2.65m, rampas de 2ª planta,
cajas escalonadas, cráteres de impacto y postes quebrados).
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
    reset_scene,
)
from .collider_registry import ColliderRegistry
from .props import (
    add_solid_box,
    build_burned_car,
    build_jersey_barrier,
    build_ruined_building,
    build_sandbags,
    build_shipping_container,
)

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEFAULT_OUT_GLB = os.path.join(ROOT_DIR, "public", "models", "metropolitano.glb")
DEFAULT_OUT_JSON = os.path.join(ROOT_DIR, "src", "game", "metropolitanoColliders.json")


def build_metropolitano(out_glb=None, out_json=None):
    """Construye la escena Metropolitano en Blender y exporta GLB + JSON de colisiones."""
    glb_path = out_glb or DEFAULT_OUT_GLB
    json_path = out_json or DEFAULT_OUT_JSON

    reset_scene()
    registry = ColliderRegistry()

    mat_asphalt = make_pbr_material("Metro_Asphalt", (0.08, 0.088, 0.10), metallic=0.06, roughness=0.86)
    mat_sidewalk = make_pbr_material("Metro_Sidewalk", (0.28, 0.26, 0.23), metallic=0.02, roughness=0.88)
    mat_lane = make_pbr_material("Metro_LanePaint", (0.82, 0.66, 0.24), metallic=0.0, roughness=0.76)
    mat_concrete = make_pbr_material("Metro_RuinedConcrete", (0.42, 0.38, 0.34), metallic=0.04, roughness=0.86)
    mat_dark_int = make_pbr_material("Metro_DarkInterior", (0.04, 0.045, 0.055), metallic=0.0, roughness=0.95)
    mat_rebar = make_pbr_material("Metro_RustSteel", (0.34, 0.14, 0.08), metallic=0.75, roughness=0.44)
    mat_olive_cont = make_pbr_material("Metro_OliveContainer", (0.18, 0.29, 0.14), metallic=0.52, roughness=0.48)
    mat_red_cont = make_pbr_material("Metro_RustContainer", (0.52, 0.14, 0.09), metallic=0.52, roughness=0.50)
    mat_sandbag = make_pbr_material("Metro_Sandbag", (0.56, 0.46, 0.30), metallic=0.0, roughness=0.92)
    mat_car_body = make_pbr_material("Metro_CharredCar", (0.42, 0.14, 0.11), metallic=0.62, roughness=0.34)
    mat_metro_sign = make_pbr_material(
        "Metro_AccentTile",
        (0.09, 0.28, 0.48),
        metallic=0.15,
        roughness=0.40,
        emission=(0.14, 0.45, 0.80),
        emission_strength=0.65,
    )

    root = create_empty("MetropolitanoMap")

    # 1. Suelo extenso urbano (sin vacío flotante en el horizonte)
    bm_ground = bmesh.new()
    add_box(bm_ground, (220.0, 220.0, 0.4), center=(0, 0, -0.22))
    create_mesh_object("UrbanGround", bm_ground, mat_asphalt, parent=root)

    # 2. Aceras elevadas +0.04m y plaza central del Metro
    bm_sidewalk = bmesh.new()
    add_box(bm_sidewalk, (22.0, 74.0, 0.16), center=(-24.0, 0, 0.04))
    add_box(bm_sidewalk, (22.0, 74.0, 0.16), center=(24.0, 0, 0.04))
    add_box(bm_sidewalk, (14.0, 14.0, 0.18), center=(0.0, 0.0, 0.05))
    create_mesh_object("SidewalksAndPlaza", bm_sidewalk, mat_sidewalk, parent=root)

    # Marcas viales desgastadas en la avenida central
    bm_lanes = bmesh.new()
    for iy in range(-32, 33, 6):
        if abs(iy) > 8:
            add_box(bm_lanes, (0.28, 2.8, 0.02), center=(0.0, float(iy), 0.02))
    create_mesh_object("RoadMarkings", bm_lanes, mat_lane, parent=root)

    # 3. Edificios destruidos de Metropolitano (con accesos y flancos)
    bm_conc = bmesh.new()
    bm_dark = bmesh.new()
    bm_rebar = bmesh.new()

    build_ruined_building(bm_conc, bm_dark, bm_rebar, registry, -22.0, -14.0, 11.0, 12.0, floors=3, door_side="east")
    build_ruined_building(bm_conc, bm_dark, bm_rebar, registry, 22.0, -14.0, 11.0, 12.0, floors=4, door_side="west")
    build_ruined_building(bm_conc, bm_dark, bm_rebar, registry, -22.0, 14.0, 11.0, 12.0, floors=4, door_side="east")
    build_ruined_building(bm_conc, bm_dark, bm_rebar, registry, 22.0, 14.0, 11.0, 12.0, floors=3, door_side="west")

    # Monumento central destruido: Pabellón de Estación Metro Central (abierto a los lados)
    add_solid_box(bm_conc, registry, -4.6, 0.0, 2.1, 1.1, 7.2, 4.2, bevel=0.05, tag="metro_pillar")
    add_solid_box(bm_conc, registry, 4.6, 0.0, 2.1, 1.1, 7.2, 4.2, bevel=0.05, tag="metro_pillar")
    v_roof = add_box(bm_conc, (11.2, 8.2, 0.55), center=(0, 0, 0))
    bmesh.ops.rotate(bm_conc, verts=v_roof, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-8), 3, 'Y'))
    bmesh.ops.translate(bm_conc, verts=v_roof, vec=(0, 0, 4.4))

    bm_sign = bmesh.new()
    add_box(bm_sign, (8.6, 0.35, 0.65), center=(0, -3.9, 3.8))
    add_box(bm_sign, (8.6, 0.35, 0.65), center=(0, 3.9, 3.8))
    create_mesh_object("MetroStationSign", bm_sign, mat_metro_sign, parent=root)

    # 4. Muros perimetrales dañados + barricadas de límite del área jugable (±37m)
    add_solid_box(bm_conc, registry, 0.0, -37.5, 1.8, 76.0, 1.4, 3.6, tag="perimeter")
    add_solid_box(bm_conc, registry, 0.0, 37.5, 1.8, 76.0, 1.4, 3.6, tag="perimeter")
    add_solid_box(bm_conc, registry, -37.5, 0.0, 1.8, 1.4, 76.0, 3.6, tag="perimeter")
    add_solid_box(bm_conc, registry, 37.5, 0.0, 1.8, 1.4, 76.0, 3.6, tag="perimeter")

    # 5. Coberturas tácticas en la avenida (Barreras New Jersey y Sacos de arena)
    build_jersey_barrier(bm_conc, registry, -4.2, -19.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, registry, 4.2, -19.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, registry, -8.5, -10.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, registry, 8.5, -10.5, length=3.4, axis='X')

    build_jersey_barrier(bm_conc, registry, -4.2, 19.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, registry, 4.2, 19.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, registry, -8.5, 10.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, registry, 8.5, 10.5, length=3.4, axis='X')

    bm_sand = bmesh.new()
    build_sandbags(bm_sand, registry, 0.0, -5.8, length=3.2, axis='X')
    build_sandbags(bm_sand, registry, 0.0, 5.8, length=3.2, axis='X')
    build_sandbags(bm_sand, registry, -13.0, 0.0, length=3.2, axis='Y')
    build_sandbags(bm_sand, registry, 13.0, 0.0, length=3.2, axis='Y')
    create_mesh_object("SandbagBunkers", bm_sand, mat_sandbag, parent=root, smooth=True)

    # 6. Contenedores de carga militares en flancos y medio campo
    bm_oliv = bmesh.new()
    build_shipping_container(bm_oliv, registry, -11.5, -22.5, length=5.8, axis='Y')
    build_shipping_container(bm_oliv, registry, 11.5, 22.5, length=5.8, axis='Y')
    create_mesh_object("OliveContainers", bm_oliv, mat_olive_cont, parent=root)

    bm_red = bmesh.new()
    build_shipping_container(bm_red, registry, 11.5, -22.5, length=5.8, axis='Y')
    build_shipping_container(bm_red, registry, -11.5, 22.5, length=5.8, axis='Y')
    create_mesh_object("RustContainers", bm_red, mat_red_cont, parent=root)

    # 7. Vehículos abandonados/calcinados en puntos estratégicos de la avenida
    bm_car = bmesh.new()
    bm_car_trim = bmesh.new()
    build_burned_car(bm_car, bm_car_trim, registry, -4.8, -12.8, yaw_deg=18)
    build_burned_car(bm_car, bm_car_trim, registry, 4.8, 12.8, yaw_deg=-162)
    build_burned_car(bm_car, bm_car_trim, registry, -29.0, 0.0, yaw_deg=90)
    build_burned_car(bm_car, bm_car_trim, registry, 29.0, 0.0, yaw_deg=-90)
    create_mesh_object("AbandonedVehicles", bm_car, mat_car_body, parent=root, smooth=True)
    create_mesh_object("VehicleWheels", bm_car_trim, mat_dark_int, parent=root, smooth=True)

    # 8. Horizonte lejano: Rascacielos en ruinas fuera del perímetro (sin colisión)
    skyline_coords = [
        (-58, -50, 18, 16, 36), (56, -54, 20, 18, 42), (-62, 48, 18, 18, 34), (58, 52, 22, 16, 46),
        (0, -68, 24, 14, 32), (0, 68, 26, 14, 38), (-66, 0, 16, 22, 28), (66, 0, 16, 22, 30),
        (-48, -82, 20, 18, 48), (44, 84, 22, 20, 52),
    ]
    for sx, sy, sw, sd, sh in skyline_coords:
        add_box(bm_conc, (sw, sd, sh), center=(sx, sy, sh * 0.5))
        add_box(bm_dark, (sw * 0.7, sd * 0.7, sh * 0.85), center=(sx, sy, sh * 0.45))

    # Postes de luz doblados / señales destruidas
    for lx in (-8.2, 8.2):
        for ly in (-24.0, 0.0, 24.0):
            add_cylinder(bm_rebar, 0.11, 5.2, segments=8, center=(lx, ly, 2.6), axis='Z')

    create_mesh_object("MetroConcreteStructures", bm_conc, mat_concrete, parent=root)
    create_mesh_object("MetroDarkInteriors", bm_dark, mat_dark_int, parent=root)
    create_mesh_object("MetroSteelRebar", bm_rebar, mat_rebar, parent=root)

    # Guardar GLB y JSON de colisiones
    export_glb(glb_path, export_animations=False)
    registry.export_json(json_path)
