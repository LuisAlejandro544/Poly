"""
Paquete modular para generar los modelos 3D en Blender de las armas en primera
persona (AK-47, Glock 18, AWM .338 y MP40 con brazos tácticos y pistas NLA) y el casquillo de latón.
"""

from .arms import build_tactical_arms
from .ak47 import build_ak47
from .glock18 import build_glock18
from .awm import build_awm
from .mp40 import build_mp40
from .mg42 import build_mg42
from .shell_casing import build_shell_casing

__all__ = [
    "build_tactical_arms",
    "build_ak47",
    "build_glock18",
    "build_awm",
    "build_mp40",
    "build_mg42",
    "build_shell_casing",
]
