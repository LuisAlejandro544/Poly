"""
Generador en Blender del mapa urbano destruido "Metropolitano" (public/models/metropolitano.glb)
y exportador sincronizado de cajas de colisión exactas (src/game/metropolitanoColliders.json)
para que el motor de físicas y raycast en Rust WebAssembly coincida al milímetro con el modelo 3D.
"""

import os
import sys
import json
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
    export_glb,
)

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_GLB = os.path.join(ROOT_DIR, "public", "models", "metropolitano.glb")
OUT_JSON = os.path.join(ROOT_DIR, "src", "game", "metropolitanoColliders.json")

COLLIDERS = []


def register_collider(cx, cy, cz, sx, sy, sz, tag="cover"):
    """Convierte caja centrada de Blender (X,Y,Z) a AABB de Three.js (X,Z,-Y) para Rust WASM."""
    COLLIDERS.append({
        "minX": round(cx - sx * 0.5, 3),
        "minY": round(cz - sz * 0.5, 3),
        "minZ": round(-(cy + sy * 0.5), 3),
        "maxX": round(cx + sx * 0.5, 3),
        "maxY": round(cz + sz * 0.5, 3),
        "maxZ": round(-(cy - sy * 0.5), 3),
        "tag": tag,
    })


def add_solid_box(bm, cx, cy, cz, sx, sy, sz, bevel=0.0, tag="cover", collide=True):
    add_box(bm, (sx, sy, sz), center=(cx, cy, cz), bevel_width=bevel)
    if collide:
        register_collider(cx, cy, cz, sx, sy, sz, tag=tag)


def build_ruined_building(bm_conc, bm_dark, bm_rebar, cx, cy, w, d, floors, door_side="south"):
    """
    Construye un edificio de hormigón destruido por bombardeo con columnas,
    ventanas abiertas, losas colapsadas y acceso peatonal en planta baja.
    """
    floor_h = 3.6
    total_h = floors * floor_h
    wall_t = 0.55

    # Losa base
    add_box(bm_conc, (w + 0.4, d + 0.4, 0.25), center=(cx, cy, 0.125))

    # 4 muros perimetrales en planta baja con apertura de puerta
    half_w = w * 0.5
    half_d = d * 0.5
    door_w = 2.6

    # Muro Norte (+Y)
    if door_side == "north":
        seg = (w - door_w) * 0.5
        add_solid_box(bm_conc, cx - (door_w * 0.5 + seg * 0.5), cy + half_d, floor_h * 0.5, seg, wall_t, floor_h, tag="building")
        add_solid_box(bm_conc, cx + (door_w * 0.5 + seg * 0.5), cy + half_d, floor_h * 0.5, seg, wall_t, floor_h, tag="building")
        add_box(bm_conc, (door_w, wall_t, 0.8), center=(cx, cy + half_d, floor_h - 0.4))
    else:
        add_solid_box(bm_conc, cx, cy + half_d, floor_h * 0.5, w, wall_t, floor_h, tag="building")

    # Muro Sur (-Y)
    if door_side == "south":
        seg = (w - door_w) * 0.5
        add_solid_box(bm_conc, cx - (door_w * 0.5 + seg * 0.5), cy - half_d, floor_h * 0.5, seg, wall_t, floor_h, tag="building")
        add_solid_box(bm_conc, cx + (door_w * 0.5 + seg * 0.5), cy - half_d, floor_h * 0.5, seg, wall_t, floor_h, tag="building")
        add_box(bm_conc, (door_w, wall_t, 0.8), center=(cx, cy - half_d, floor_h - 0.4))
    else:
        add_solid_box(bm_conc, cx, cy - half_d, floor_h * 0.5, w, wall_t, floor_h, tag="building")

    # Muros Este y Oeste con paso lateral opcional
    if door_side == "east":
        seg = (d - door_w) * 0.5
        add_solid_box(bm_conc, cx + half_w, cy - (door_w * 0.5 + seg * 0.5), floor_h * 0.5, wall_t, seg, floor_h, tag="building")
        add_solid_box(bm_conc, cx + half_w, cy + (door_w * 0.5 + seg * 0.5), floor_h * 0.5, wall_t, seg, floor_h, tag="building")
        add_box(bm_conc, (wall_t, door_w, 0.8), center=(cx + half_w, cy, floor_h - 0.4))
    else:
        add_solid_box(bm_conc, cx + half_w, cy, floor_h * 0.5, wall_t, d, floor_h, tag="building")

    if door_side == "west":
        seg = (d - door_w) * 0.5
        add_solid_box(bm_conc, cx - half_w, cy - (door_w * 0.5 + seg * 0.5), floor_h * 0.5, wall_t, seg, floor_h, tag="building")
        add_solid_box(bm_conc, cx - half_w, cy + (door_w * 0.5 + seg * 0.5), floor_h * 0.5, wall_t, seg, floor_h, tag="building")
        add_box(bm_conc, (wall_t, door_w, 0.8), center=(cx - half_w, cy, floor_h - 0.4))
    else:
        add_solid_box(bm_conc, cx - half_w, cy, floor_h * 0.5, wall_t, d, floor_h, tag="building")

    # Pisos superiores destruidos con columnas y huecos de explosión
    for f in range(1, floors):
        z_base = f * floor_h
        # Losa parcial
        add_box(bm_conc, (w * 0.72, d, 0.35), center=(cx - w * 0.14, cy, z_base))
        # Columnas de esquina
        for sx in (-1, 1):
            for sy in (-1, 1):
                col_h = floor_h if (f < floors - 1 or sx == -1) else floor_h * 0.55
                add_box(bm_conc, (0.65, 0.65, col_h), center=(cx + sx * (half_w - 0.2), cy + sy * (half_d - 0.2), z_base + col_h * 0.5))
        # Antepechos destruidos
        add_box(bm_conc, (w, wall_t * 0.9, 1.1), center=(cx, cy - half_d, z_base + 0.55))
        add_box(bm_conc, (w * 0.65, wall_t * 0.9, 1.4), center=(cx - w * 0.17, cy + half_d, z_base + 0.7))
        # Interior oscuro de profundidad
        add_box(bm_dark, (w * 0.6, d * 0.6, 2.2), center=(cx, cy, z_base + 1.2))
        # Varillas de acero expuestas
        for k in range(3):
            add_box(bm_rebar, (0.04, 0.04, 1.2), center=(cx + w * 0.22 + k * 0.35, cy + half_d, z_base + 1.6))

    # Losa colapsada inclinada como rampa/escombro
    v_slab = add_box(bm_conc, (w * 0.42, d * 0.45, 0.32), center=(0, 0, 0))
    bmesh.ops.rotate(bm_conc, verts=v_slab, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(24), 3, 'Y'))
    bmesh.ops.translate(bm_conc, verts=v_slab, vec=(cx + w * 0.18, cy, total_h - 1.2))


def build_burned_car(bm_body, bm_trim, cx, cy, yaw_deg=0):
    """Construye un coche civil calcinado como cobertura táctica en la avenida."""
    angle = math.radians(yaw_deg)
    rot_m = Matrix.Rotation(angle, 3, 'Z')

    def add_car_part(bm, size, local_off):
        verts = add_box(bm, size, center=(0, 0, 0), bevel_width=0.05)
        bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=rot_m)
        off = rot_m @ Matrix.Translation(local_off).to_translation()
        bmesh.ops.translate(bm, verts=verts, vec=(cx + off.x, cy + off.y, off.z))

    # Chasis y cabina
    add_car_part(bm_body, (1.85, 4.3, 0.75), (0, 0, 0.58))
    add_car_part(bm_body, (1.65, 2.1, 0.62), (0, -0.15, 1.22))
    # Llantas quemadas
    for wx in (-0.88, 0.88):
        for wy in (-1.35, 1.35):
            add_car_part(bm_trim, (0.28, 0.68, 0.68), (wx, wy, 0.34))

    # Colisión aproximada alineada al eje predominante
    if abs(math.sin(angle)) > 0.7:
        register_collider(cx, cy, 0.75, 4.3, 1.9, 1.5, tag="vehicle")
    else:
        register_collider(cx, cy, 0.75, 1.9, 4.3, 1.5, tag="vehicle")


def build_shipping_container(bm, cx, cy, length=6.0, width=2.45, height=2.6, axis='Y'):
    """Contenedor metálico militar/industrial con costillas verticales."""
    sx, sy = (width, length) if axis == 'Y' else (length, width)
    add_solid_box(bm, cx, cy, height * 0.5, sx, sy, height, bevel=0.03, tag="container")
    # Costillas exteriores decorativas
    steps = 7
    for i in range(steps):
        t = -0.42 + 0.84 * (i / (steps - 1))
        if axis == 'Y':
            add_box(bm, (sx + 0.08, 0.14, height - 0.2), center=(cx, cy + t * length, height * 0.5))
        else:
            add_box(bm, (0.14, sy + 0.08, height - 0.2), center=(cx + t * length, cy, height * 0.5))


def build_jersey_barrier(bm, cx, cy, length=3.2, axis='X'):
    """Barrera New Jersey de hormigón de 1.15m de altura ideal para cobertura agachado/de pie."""
    if axis == 'X':
        add_solid_box(bm, cx, cy, 0.58, length, 0.65, 1.16, bevel=0.06, tag="barrier")
    else:
        add_solid_box(bm, cx, cy, 0.58, 0.65, length, 1.16, bevel=0.06, tag="barrier")


def build_sandbags(bm, cx, cy, length=3.0, axis='X'):
    """Trinchera de sacos de arena militares."""
    rows = 3
    if axis == 'X':
        register_collider(cx, cy, 0.52, length, 0.85, 1.05, tag="sandbags")
        for r in range(rows):
            n = max(3, int(length / 0.55))
            for i in range(n):
                ox = -length * 0.5 + 0.28 + i * (length - 0.56) / max(1, n - 1)
                add_box(bm, (0.52, 0.72 - r * 0.08, 0.34), center=(cx + ox, cy, 0.17 + r * 0.31), bevel_width=0.07)
    else:
        register_collider(cx, cy, 0.52, 0.85, length, 1.05, tag="sandbags")
        for r in range(rows):
            n = max(3, int(length / 0.55))
            for i in range(n):
                oy = -length * 0.5 + 0.28 + i * (length - 0.56) / max(1, n - 1)
                add_box(bm, (0.72 - r * 0.08, 0.52, 0.34), center=(cx, cy + oy, 0.17 + r * 0.31), bevel_width=0.07)


def build_metropolitano():
    reset_scene()
    COLLIDERS.clear()

    mat_asphalt = make_pbr_material("Metro_Asphalt", (0.065, 0.070, 0.080), metallic=0.05, roughness=0.88)
    mat_sidewalk = make_pbr_material("Metro_Sidewalk", (0.21, 0.20, 0.185), metallic=0.0, roughness=0.88)
    mat_lane = make_pbr_material("Metro_LanePaint", (0.74, 0.62, 0.28), metallic=0.0, roughness=0.82)
    mat_concrete = make_pbr_material("Metro_RuinedConcrete", (0.26, 0.245, 0.225), metallic=0.0, roughness=0.90)
    mat_dark_int = make_pbr_material("Metro_DarkInterior", (0.04, 0.042, 0.05), metallic=0.0, roughness=0.95)
    mat_rebar = make_pbr_material("Metro_RustSteel", (0.24, 0.11, 0.07), metallic=0.72, roughness=0.65)
    mat_olive_cont = make_pbr_material("Metro_OliveContainer", (0.16, 0.23, 0.13), metallic=0.45, roughness=0.60)
    mat_red_cont = make_pbr_material("Metro_RustContainer", (0.42, 0.13, 0.09), metallic=0.45, roughness=0.62)
    mat_sandbag = make_pbr_material("Metro_Sandbag", (0.46, 0.39, 0.26), metallic=0.0, roughness=0.94)
    mat_car_body = make_pbr_material("Metro_CharredCar", (0.11, 0.12, 0.13), metallic=0.40, roughness=0.72)
    mat_metro_sign = make_pbr_material("Metro_AccentTile", (0.09, 0.28, 0.48), metallic=0.15, roughness=0.40, emission=(0.14, 0.45, 0.80), emission_strength=0.65)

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

    # Marcas viales desgastadas en la avenida central (+0.03m sobre el asfalto)
    bm_lanes = bmesh.new()
    for iy in range(-32, 33, 6):
        if abs(iy) > 8:
            add_box(bm_lanes, (0.28, 2.8, 0.02), center=(0.0, float(iy), 0.02))
    create_mesh_object("RoadMarkings", bm_lanes, mat_lane, parent=root)

    # 3. Edificios destruidos de Metropolitano (con accesos y flancos)
    bm_conc = bmesh.new()
    bm_dark = bmesh.new()
    bm_rebar = bmesh.new()

    # 4 bloques principales flanqueando la avenida (dejan pasillos laterales abiertos!)
    build_ruined_building(bm_conc, bm_dark, bm_rebar, -22.0, -14.0, 11.0, 12.0, floors=3, door_side="east")
    build_ruined_building(bm_conc, bm_dark, bm_rebar, 22.0, -14.0, 11.0, 12.0, floors=4, door_side="west")
    build_ruined_building(bm_conc, bm_dark, bm_rebar, -22.0, 14.0, 11.0, 12.0, floors=4, door_side="east")
    build_ruined_building(bm_conc, bm_dark, bm_rebar, 22.0, 14.0, 11.0, 12.0, floors=3, door_side="west")

    # Monumento central destruido: Pabellón de Estación Metro Central (abierto a los lados)
    add_solid_box(bm_conc, -4.6, 0.0, 2.1, 1.1, 7.2, 4.2, bevel=0.05, tag="metro_pillar")
    add_solid_box(bm_conc, 4.6, 0.0, 2.1, 1.1, 7.2, 4.2, bevel=0.05, tag="metro_pillar")
    # Techo inclinado destruido encima de los pilares
    v_roof = add_box(bm_conc, (11.2, 8.2, 0.55), center=(0, 0, 0))
    bmesh.ops.rotate(bm_conc, verts=v_roof, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-8), 3, 'Y'))
    bmesh.ops.translate(bm_conc, verts=v_roof, vec=(0, 0, 4.4))

    # Friso azul iluminado del Metro
    bm_sign = bmesh.new()
    add_box(bm_sign, (8.6, 0.35, 0.65), center=(0, -3.9, 3.8))
    add_box(bm_sign, (8.6, 0.35, 0.65), center=(0, 3.9, 3.8))
    create_mesh_object("MetroStationSign", bm_sign, mat_metro_sign, parent=root)

    # 4. Muros perimetrales dañados + barricadas de límite del área jugable (±37m)
    add_solid_box(bm_conc, 0.0, -37.5, 1.8, 76.0, 1.4, 3.6, tag="perimeter")
    add_solid_box(bm_conc, 0.0, 37.5, 1.8, 76.0, 1.4, 3.6, tag="perimeter")
    add_solid_box(bm_conc, -37.5, 0.0, 1.8, 1.4, 76.0, 3.6, tag="perimeter")
    add_solid_box(bm_conc, 37.5, 0.0, 1.8, 1.4, 76.0, 3.6, tag="perimeter")

    # 5. Coberturas tácticas en la avenida (Barreras New Jersey y Sacos de arena)
    # Lado Aliado (Blender Y < 0) - dejamos el centro de spawn (-28) completamente libre!
    build_jersey_barrier(bm_conc, -4.2, -19.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, 4.2, -19.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, -8.5, -10.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, 8.5, -10.5, length=3.4, axis='X')

    # Lado Hostil (Blender Y > 0)
    build_jersey_barrier(bm_conc, -4.2, 19.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, 4.2, 19.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, -8.5, 10.5, length=3.4, axis='X')
    build_jersey_barrier(bm_conc, 8.5, 10.5, length=3.4, axis='X')

    # Coberturas centrales frente al Metro
    bm_sand = bmesh.new()
    build_sandbags(bm_sand, 0.0, -5.8, length=3.2, axis='X')
    build_sandbags(bm_sand, 0.0, 5.8, length=3.2, axis='X')
    build_sandbags(bm_sand, -13.0, 0.0, length=3.2, axis='Y')
    build_sandbags(bm_sand, 13.0, 0.0, length=3.2, axis='Y')
    create_mesh_object("SandbagBunkers", bm_sand, mat_sandbag, parent=root, smooth=True)

    # 6. Contenedores de carga militares en flancos y medio campo
    bm_oliv = bmesh.new()
    build_shipping_container(bm_oliv, -11.5, -22.5, length=5.8, axis='Y')
    build_shipping_container(bm_oliv, 11.5, 22.5, length=5.8, axis='Y')
    create_mesh_object("OliveContainers", bm_oliv, mat_olive_cont, parent=root)

    bm_red = bmesh.new()
    build_shipping_container(bm_red, 11.5, -22.5, length=5.8, axis='Y')
    build_shipping_container(bm_red, -11.5, 22.5, length=5.8, axis='Y')
    create_mesh_object("RustContainers", bm_red, mat_red_cont, parent=root)

    # 7. Vehículos abandonados/calcinados en puntos estratégicos de la avenida
    bm_car = bmesh.new()
    bm_car_trim = bmesh.new()
    build_burned_car(bm_car, bm_car_trim, -4.8, -12.8, yaw_deg=18)
    build_burned_car(bm_car, bm_car_trim, 4.8, 12.8, yaw_deg=-162)
    build_burned_car(bm_car, bm_car_trim, -29.0, 0.0, yaw_deg=90)
    build_burned_car(bm_car, bm_car_trim, 29.0, 0.0, yaw_deg=-90)
    create_mesh_object("AbandonedVehicles", bm_car, mat_car_body, parent=root, smooth=True)
    create_mesh_object("VehicleWheels", bm_car_trim, mat_dark_int, parent=root, smooth=True)

    # 8. Horizonte lejano: Rascacielos en ruinas fuera del perímetro (sin colisión necesaria)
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
    export_glb(OUT_GLB, export_animations=False)

    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(COLLIDERS, f, indent=2)
    print(f"[COLLIDERS EXPORT OK] -> {OUT_JSON} ({len(COLLIDERS)} AABBs)")


if __name__ == "__main__":
    build_metropolitano()
