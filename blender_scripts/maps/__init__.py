"""
Paquete modular para la construcción en Blender de mapas tácticos y exportación
sincronizada de sus cajas de colisión AABB (Three.js / Rust WebAssembly).
"""

from .collider_registry import ColliderRegistry
from .metropolitano import build_metropolitano
from .props import (
    add_solid_box,
    build_burned_car,
    build_jersey_barrier,
    build_ruined_building,
    build_sandbags,
    build_shipping_container,
)

__all__ = [
    "ColliderRegistry",
    "add_solid_box",
    "build_ruined_building",
    "build_burned_car",
    "build_shipping_container",
    "build_jersey_barrier",
    "build_sandbags",
    "build_metropolitano",
]
