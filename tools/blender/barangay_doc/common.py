"""Shared helpers for the Barangay Doc build scripts: a clean scene, simple shapes, glTF export and the contract check
against contract.json (spec 2026-12-03-barangay-doc-design.md, section 5)."""
import json
import os
import struct
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
MODELS = os.path.join(ROOT, 'assets', 'games', 'barangay-doc', 'models')
CONTRACT = json.load(open(os.path.join(HERE, 'contract.json'), encoding='utf-8'))


def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def lin(hex_colour):
    h = hex_colour.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c], 1.0)


_materials = {}


def material(hex_colour):
    if hex_colour not in _materials:
        mat = bpy.data.materials.new(hex_colour)
        mat.use_nodes = True
        mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(hex_colour)
        _materials[hex_colour] = mat
    return _materials[hex_colour]


def _finish(obj, name, colour, props):
    obj.name = name
    if colour:
        obj.data.materials.append(material(colour))
    for key, value in (props or {}).items():
        obj[key] = value
    return obj


def box(name, size, loc, colour=None, props=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.active_object
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)   # keep the origin where the shape is
    return _finish(obj, name, colour, props)


def rod(name, a, b, r, colour=None, props=None, vertices=12):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=r, depth=(b - a).length, location=(a + b) / 2)
    obj = bpy.context.active_object
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = (b - a).normalized().to_track_quat('Z', 'Y')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return _finish(obj, name, colour, props)


def ball(name, loc, r, colour=None, props=None, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=r, location=loc)
    obj = bpy.context.active_object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)   # keep the origin where the shape is
    return _finish(obj, name, colour, props)


def empty(name, loc, props=None):
    obj = bpy.data.objects.new(name, None)
    obj.location = loc
    bpy.context.scene.collection.objects.link(obj)
    for key, value in (props or {}).items():
        obj[key] = value
    return obj


def camera(name, eye, target, lens=40):
    cam = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    cam.data.lens = lens
    cam.data.clip_start = 0.01
    bpy.context.scene.collection.objects.link(cam)
    cam.location = eye
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y')
    return cam


def join(name, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    objects[0].name = name
    objects[0].data.name = f'{name}_mesh'   # not the node's own name: three.js would rename the node to keep names unique
    return objects[0]


def export(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_draco_mesh_compression_enable=True,
                              export_cameras=True, export_extras=True, export_morph=True, export_apply=True,
                              export_yup=True)


def read_glb(path):
    data = open(path, 'rb').read()
    length = struct.unpack_from('<I', data, 12)[0]
    return len(data), json.loads(data[20:20 + length])


def check(path, wanted, budget, morphs=None):
    """Problems with an exported GLB against its contract entry and budget; [] when it passes."""
    size, gltf = read_glb(path)
    nodes = {n.get('name'): n for n in gltf.get('nodes', [])}
    tris = lambda mesh: sum((gltf['accessors'][p['indices']]['count'] if 'indices' in p else gltf['accessors'][p['attributes']['POSITION']]['count']) // 3
                            for p in gltf['meshes'][mesh]['primitives'])
    problems = []
    for name, extras in wanted.items():
        if name not in nodes:
            problems.append(f'missing node {name}')
            continue
        for key, value in extras.items():
            if nodes[name].get('extras', {}).get(key) != value:
                problems.append(f'{name}.extras.{key} should be {value}')
    for node, names in (morphs or {}).items():
        mesh = gltf['meshes'][nodes[node]['mesh']] if node in nodes and 'mesh' in nodes[node] else {}
        for name in names:
            if name not in mesh.get('extras', {}).get('targetNames', []):
                problems.append(f'{node} has no morph {name}')
    total = sum(tris(n['mesh']) for n in nodes.values() if 'mesh' in n)
    if size > budget['bytes']:
        problems.append(f'{size} bytes is over {budget["bytes"]}')
    if total > budget['triangles']:
        problems.append(f'{total} triangles is over {budget["triangles"]}')
    for part, test in (('patient', lambda n: n == 'patient'), ('inner', lambda n: n.startswith('inner_'))):
        if part in budget:
            count = sum(tris(n['mesh']) for name, n in nodes.items() if 'mesh' in n and test(name))
            if count > budget[part]:
                problems.append(f'{part}: {count} triangles is over {budget[part]}')
    return problems


def finish(path, problems):
    for problem in problems:
        print('CONTRACT:', problem)
    print(('FAILED ' if problems else 'OK ') + path)
    if problems:
        sys.exit(1)
