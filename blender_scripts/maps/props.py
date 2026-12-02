"""
Librería modular de estructuras y coberturas tácticas en Blender para mapas urbanos:
edificios en ruinas accesibles, vehículos calcinados, contenedores, barreras New Jersey
y trincheras de sacos de arena, todas registradas automáticamente en ColliderRegistry.
"""

import math
import bmesh
from mathutils import Matrix

from common_utils import add_box


def add_solid_box(bm, registry, cx, cy, cz, sx, sy, sz, bevel=0.0, tag="cover", collide=True):
    """Agrega una caja a la malla bmesh y registra su AABB en el ColliderRegistry."""
    add_box(bm, (sx, sy, sz), center=(cx, cy, cz), bevel_width=bevel)
    if collide:
        registry.register(cx, cy, cz, sx, sy, sz, tag=tag)


def build_ruined_building(
    bm_conc,
    bm_dark,
    bm_rebar,
    registry,
    cx,
    cy,
    w,
    d,
    floors,
    door_side="south",
):
    """
    Construye un edificio de hormigón destruido por bombardeo con columnas,
    ventanas abiertas, losas colapsadas y acceso peatonal en planta baja.
    """
    floor_h = 3.6
    total_h = floors * floor_h
    wall_t = 0.55

    # Losa base
    add_box(bm_conc, (w + 0.4, d + 0.4, 0.25), center=(cx, cy, 0.125))

    half_w = w * 0.5
    half_d = d * 0.5
    door_w = 2.6

    # Muro Norte (+Y)
    if door_side == "north":
        seg = (w - door_w) * 0.5
        add_solid_box(bm_conc, registry, cx - (door_w * 0.5 + seg * 0.5), cy + half_d, floor_h * 0.5, seg, wall_t, floor_h, tag="building")
        add_solid_box(bm_conc, registry, cx + (door_w * 0.5 + seg * 0.5), cy + half_d, floor_h * 0.5, seg, wall_t, floor_h, tag="building")
        add_box(bm_conc, (door_w, wall_t, 0.8), center=(cx, cy + half_d, floor_h - 0.4))
    else:
        add_solid_box(bm_conc, registry, cx, cy + half_d, floor_h * 0.5, w, wall_t, floor_h, tag="building")

    # Muro Sur (-Y)
    if door_side == "south":
        seg = (w - door_w) * 0.5
        add_solid_box(bm_conc, registry, cx - (door_w * 0.5 + seg * 0.5), cy - half_d, floor_h * 0.5, seg, wall_t, floor_h, tag="building")
        add_solid_box(bm_conc, registry, cx + (door_w * 0.5 + seg * 0.5), cy - half_d, floor_h * 0.5, seg, wall_t, floor_h, tag="building")
        add_box(bm_conc, (door_w, wall_t, 0.8), center=(cx, cy - half_d, floor_h - 0.4))
    else:
        add_solid_box(bm_conc, registry, cx, cy - half_d, floor_h * 0.5, w, wall_t, floor_h, tag="building")

    # Muros Este y Oeste con paso lateral opcional
    if door_side == "east":
        seg = (d - door_w) * 0.5
        add_solid_box(bm_conc, registry, cx + half_w, cy - (door_w * 0.5 + seg * 0.5), floor_h * 0.5, wall_t, seg, floor_h, tag="building")
        add_solid_box(bm_conc, registry, cx + half_w, cy + (door_w * 0.5 + seg * 0.5), floor_h * 0.5, wall_t, seg, floor_h, tag="building")
        add_box(bm_conc, (wall_t, door_w, 0.8), center=(cx + half_w, cy, floor_h - 0.4))
    else:
        add_solid_box(bm_conc, registry, cx + half_w, cy, floor_h * 0.5, wall_t, d, floor_h, tag="building")

    if door_side == "west":
        seg = (d - door_w) * 0.5
        add_solid_box(bm_conc, registry, cx - half_w, cy - (door_w * 0.5 + seg * 0.5), floor_h * 0.5, wall_t, seg, floor_h, tag="building")
        add_solid_box(bm_conc, registry, cx - half_w, cy + (door_w * 0.5 + seg * 0.5), floor_h * 0.5, wall_t, seg, floor_h, tag="building")
        add_box(bm_conc, (wall_t, door_w, 0.8), center=(cx - half_w, cy, floor_h - 0.4))
    else:
        add_solid_box(bm_conc, registry, cx - half_w, cy, floor_h * 0.5, wall_t, d, floor_h, tag="building")

    # Pisos superiores destruidos con columnas y huecos de explosión
    for f in range(1, floors):
        z_base = f * floor_h
        add_box(bm_conc, (w * 0.72, d, 0.35), center=(cx - w * 0.14, cy, z_base))
        for sx in (-1, 1):
            for sy in (-1, 1):
                col_h = floor_h if (f < floors - 1 or sx == -1) else floor_h * 0.55
                add_box(
                    bm_conc,
                    (0.65, 0.65, col_h),
                    center=(cx + sx * (half_w - 0.2), cy + sy * (half_d - 0.2), z_base + col_h * 0.5),
                )
        add_box(bm_conc, (w, wall_t * 0.9, 1.1), center=(cx, cy - half_d, z_base + 0.55))
        add_box(bm_conc, (w * 0.65, wall_t * 0.9, 1.4), center=(cx - w * 0.17, cy + half_d, z_base + 0.7))
        add_box(bm_dark, (w * 0.6, d * 0.6, 2.2), center=(cx, cy, z_base + 1.2))
        for k in range(3):
            add_box(bm_rebar, (0.04, 0.04, 1.2), center=(cx + w * 0.22 + k * 0.35, cy + half_d, z_base + 1.6))

    # Losa colapsada inclinada como rampa/escombro
    v_slab = add_box(bm_conc, (w * 0.42, d * 0.45, 0.32), center=(0, 0, 0))
    bmesh.ops.rotate(bm_conc, verts=v_slab, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(24), 3, 'Y'))
    bmesh.ops.translate(bm_conc, verts=v_slab, vec=(cx + w * 0.18, cy, total_h - 1.2))


def build_burned_car(bm_body, bm_trim, registry, cx, cy, yaw_deg=0):
    """Construye un coche civil calcinado como cobertura táctica en la avenida."""
    angle = math.radians(yaw_deg)
    rot_m = Matrix.Rotation(angle, 3, 'Z')

    def add_car_part(bm, size, local_off):
        verts = add_box(bm, size, center=(0, 0, 0), bevel_width=0.05)
        bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=rot_m)
        off = rot_m @ Matrix.Translation(local_off).to_translation()
        bmesh.ops.translate(bm, verts=verts, vec=(cx + off.x, cy + off.y, off.z))

    add_car_part(bm_body, (1.85, 4.3, 0.75), (0, 0, 0.58))
    add_car_part(bm_body, (1.65, 2.1, 0.62), (0, -0.15, 1.22))
    for wx in (-0.88, 0.88):
        for wy in (-1.35, 1.35):
            add_car_part(bm_trim, (0.28, 0.68, 0.68), (wx, wy, 0.34))

    if abs(math.sin(angle)) > 0.7:
        registry.register(cx, cy, 0.75, 4.3, 1.9, 1.5, tag="vehicle")
    else:
        registry.register(cx, cy, 0.75, 1.9, 4.3, 1.5, tag="vehicle")


def build_shipping_container(bm, registry, cx, cy, length=6.0, width=2.45, height=2.6, axis='Y'):
    """Contenedor metálico militar/industrial con costillas verticales."""
    sx, sy = (width, length) if axis == 'Y' else (length, width)
    add_solid_box(bm, registry, cx, cy, height * 0.5, sx, sy, height, bevel=0.03, tag="container")
    steps = 7
    for i in range(steps):
        t = -0.42 + 0.84 * (i / (steps - 1))
        if axis == 'Y':
            add_box(bm, (sx + 0.08, 0.14, height - 0.2), center=(cx, cy + t * length, height * 0.5))
        else:
            add_box(bm, (0.14, sy + 0.08, height - 0.2), center=(cx + t * length, cy, height * 0.5))


def build_jersey_barrier(bm, registry, cx, cy, length=3.2, axis='X'):
    """Barrera New Jersey de hormigón de 1.15m de altura ideal para cobertura agachado/de pie."""
    if axis == 'X':
        add_solid_box(bm, registry, cx, cy, 0.58, length, 0.65, 1.16, bevel=0.06, tag="barrier")
    else:
        add_solid_box(bm, registry, cx, cy, 0.58, 0.65, length, 1.16, bevel=0.06, tag="barrier")


def build_sandbags(bm, registry, cx, cy, length=3.0, axis='X'):
    """Trinchera de sacos de arena militares."""
    rows = 3
    if axis == 'X':
        registry.register(cx, cy, 0.52, length, 0.85, 1.05, tag="sandbags")
        for r in range(rows):
            n = max(3, int(length / 0.55))
            for i in range(n):
                ox = -length * 0.5 + 0.28 + i * (length - 0.56) / max(1, n - 1)
                add_box(bm, (0.52, 0.72 - r * 0.08, 0.34), center=(cx + ox, cy, 0.17 + r * 0.31), bevel_width=0.07)
    else:
        registry.register(cx, cy, 0.52, 0.85, length, 1.05, tag="sandbags")
        for r in range(rows):
            n = max(3, int(length / 0.55))
            for i in range(n):
                oy = -length * 0.5 + 0.28 + i * (length - 0.56) / max(1, n - 1)
                add_box(bm, (0.72 - r * 0.08, 0.52, 0.34), center=(cx, cy + oy, 0.17 + r * 0.31), bevel_width=0.07)
