"""
Utilidades compartidas para los scripts de Blender 4.2.
Proporciona limpieza de escena, creación de materiales PBR, primitivas bmesh con biselado,
organización de pistas NLA para múltiples animaciones y exportación a formato binario GLB.
"""

import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix, Euler


def reset_scene():
    """Elimina todos los objetos, mallas, materiales y acciones previas de Blender."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for collection in list(bpy.data.collections):
        bpy.data.collections.remove(collection)


def make_pbr_material(name, base_color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0):
    """Crea un material Principled BSDF compatible con Blender 4.2 y glTF 2.0."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nodes.new(type="ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (base_color[0], base_color[1], base_color[2], 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (emission[0], emission[1], emission[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def create_mesh_object(name, bm, material, parent=None, location=(0, 0, 0), rotation=(0, 0, 0), smooth=False):
    """Convierte un BMesh en un objeto de Blender, asigna material y jerarquía."""
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if material is not None:
        obj.data.materials.append(material)
    obj.location = location
    obj.rotation_euler = rotation
    if parent is not None:
        obj.parent = parent
    return obj


def create_empty(name, parent=None, location=(0, 0, 0), rotation=(0, 0, 0)):
    """Crea un nodo Empty (pivote o marcador de boca/expulsión) dentro de la jerarquía."""
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = 'PLAIN_AXES'
    obj.empty_display_size = 0.02
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    if parent is not None:
        obj.parent = parent
    return obj


def add_box(bm, size, center=(0, 0, 0), bevel_width=0.0, bevel_segments=1):
    """Agrega una caja centrada en 'center' con bisel opcional."""
    sx, sy, sz = size
    mat = Matrix.Translation(center) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = ret["verts"]
    if bevel_width > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bev = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel_width,
            segments=bevel_segments,
            affect='EDGES',
            clamp_overlap=True,
        )
        # Bevel replaces corner verts with new verts in bev['verts']
        verts = [v for v in bev["verts"] if v.is_valid]
    return verts


def add_cylinder(bm, radius, depth, segments=16, center=(0, 0, 0), axis='Y', cap_ends=True):
    """Agrega un cilindro orientado en el eje X, Y o Z."""
    rot = Matrix.Identity(4)
    if axis == 'Y':
        rot = Matrix.Rotation(math.radians(90), 4, 'X')
    elif axis == 'X':
        rot = Matrix.Rotation(math.radians(90), 4, 'Y')
    mat = Matrix.Translation(center) @ rot
    ret = bmesh.ops.create_cone(
        bm,
        cap_ends=cap_ends,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=depth,
        matrix=mat,
    )
    return ret["verts"]


def add_tapered_cylinder(bm, r1, r2, depth, segments=16, center=(0, 0, 0), axis='Y', cap_ends=True):
    """Agrega un cilindro cónico orientado en el eje indicado."""
    rot = Matrix.Identity(4)
    if axis == 'Y':
        rot = Matrix.Rotation(math.radians(90), 4, 'X')
    elif axis == 'X':
        rot = Matrix.Rotation(math.radians(90), 4, 'Y')
    mat = Matrix.Translation(center) @ rot
    ret = bmesh.ops.create_cone(
        bm,
        cap_ends=cap_ends,
        cap_tris=False,
        segments=segments,
        radius1=r1,
        radius2=r2,
        depth=depth,
        matrix=mat,
    )
    return ret["verts"]


def record_nla_clip(clip_name, obj_keyframes, fps=30):
    """
    Graba keyframes de posición y rotación para múltiples objetos bajo una pista NLA común.
    Esto permite que glTF exporte un AnimationClip unificado por nombre (Idle, Fire, Reload, Draw).
    """
    bpy.context.scene.render.fps = fps
    for obj, frames in obj_keyframes.items():
        if obj.animation_data is None:
            obj.animation_data_create()
        action = bpy.data.actions.new(name=f"{obj.name}_{clip_name}")
        obj.animation_data.action = action

        for frame, loc, rot_deg in frames:
            obj.location = loc
            obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
            obj.keyframe_insert(data_path="location", frame=frame)
            obj.keyframe_insert(data_path="rotation_euler", frame=frame)

        # Asegurar interpolación suave Bezier y empujar a pista NLA con el nombre del clip
        for fcurve in action.fcurves:
            for kp in fcurve.keyframe_points:
                kp.interpolation = 'BEZIER'

        track = obj.animation_data.nla_tracks.new()
        track.name = clip_name
        start_frame = min(f[0] for f in frames)
        strip = track.strips.new(clip_name, start_frame, action)
        strip.name = clip_name
        obj.animation_data.action = None

        # Restaurar pose base del frame 0
        first_loc = frames[0][1]
        first_rot = frames[0][2]
        obj.location = first_loc
        obj.rotation_euler = tuple(math.radians(a) for a in first_rot)


def export_glb(filepath, export_animations=True):
    """Exporta la escena actual a un archivo .glb optimizado para Three.js."""
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        export_yup=True,
        export_materials='EXPORT',
        export_normals=True,
        export_texcoords=True,
        export_animations=export_animations,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_force_sampling=True,
        export_frame_step=1,
        export_optimize_animation_size=True,
    )
    print(f"[BLENDER EXPORT OK] -> {filepath} ({os.path.getsize(filepath)} bytes)")
