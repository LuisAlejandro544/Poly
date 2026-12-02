"""
Paquete modular para generar los modelos 3D en Blender de las armas en primera
persona (AK-47 y Glock 18 con brazos tácticos y pistas NLA) y el casquillo de latón.
"""

from .arms import build_tactical_arms
from .ak47 import build_ak47
from .glock18 import build_glock18
from .shell_casing import build_shell_casing

__all__ = [
    "build_tactical_arms",
    "build_ak47",
    "build_glock18",
    "build_shell_casing",
]
