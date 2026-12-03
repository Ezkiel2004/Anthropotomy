"""Barangay Doc, Gate B (slice 1 plan, Task 9): blockout renders with the real proportions, before the final models.
Migo (from patients.blend) is posed sitting on the examination bed with his legs out (his mesh is bent at the hips and
the shoulders; the model has no rig), the real right-knee parts from the skeletal layer are fitted inside his right
leg, and every planned camera shot is rendered. Nothing is saved; only PNGs are written.

    D:/blender.exe -b --factory-startup --python tools/blender/barangay_doc/blockout_b.py

Writes docs/superpowers/specs/assets/barangay-doc/3d-b/{intro,scan-skin,scan-xray,treat,case-file}.png.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as c  # noqa: E402

PATIENTS = 'D:/Capstone_Model_Backup/barangay-doc/patients.blend'
OUT = os.path.join(c.ROOT, 'docs', 'superpowers', 'specs', 'assets', 'barangay-doc', '3d-b')
SKELETAL = os.path.join(c.ROOT, 'system_model', 'layers', 'skeletal.glb')
os.makedirs(OUT, exist_ok=True)
KNEE = {'za_femur_r': 'bone', 'za_tibia_r': 'bone', 'za_fibula_r': 'bone', 'za_patella_r': 'bone',
        'za_posterior_cruciate_ligament_r': 'ok', 'za_fibular_collateral_ligament_r': 'ok',
        'za_superficial_part_of_tibial_collateral_ligament_r': 'ok', 'za_medial_meniscus_r': 'ok', 'za_lateral_meniscus_r': 'ok',
        'za_anterior_cruciate_ligament_r': 'hurt'}
SCAN = {'bone': '#DCE9F5', 'ok': '#5DCAA5', 'hurt': '#E24B4A'}
BED_TOP = 0.62

# ── Migo, with every modifier applied and every transform baked in ──
bpy.ops.wm.open_mainfile(filepath=PATIENTS)
for obj in list(bpy.data.objects):
    if not obj.name.startswith('Migo') or obj.type != 'MESH':
        bpy.data.objects.remove(obj, do_unlink=True)
migo = [o for o in bpy.data.objects]
bpy.ops.object.select_all(action='DESELECT')
for obj in migo:
    obj.select_set(True)
bpy.context.view_layer.objects.active = migo[0]
bpy.ops.object.convert(target='MESH')
for obj in migo:
    obj.data.transform(obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    obj.location.x = 0
everything = [v.co.copy() for o in migo for v in o.data.vertices]
shift_x = -(min(p.x for p in everything) + max(p.x for p in everything)) / 2
for obj in migo:
    obj.data.transform(Matrix.Translation((shift_x, 0, 0)))

pant = next(o for o in migo if o.name == 'Migo_Pant')
crotch_z = min(v.co.z for v in pant.data.vertices if abs(v.co.x) < 0.02)
hip_z = crotch_z + 0.06
right = [v.co for o in migo if o.name.startswith('Migo_Thigh_-1') for v in o.data.vertices]
leg_x = sum(p.x for p in right) / len(right)
leg_y = sum(p.y for p in right) / len(right)
foot_z = min(p.z for p in everything)
shoulder_z = 1.38 * 1.04


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def pose(p):
    """Bend the legs forward at the hips (a long sit) and bring the A-pose arms down to the sides."""
    arm = smooth((abs(p.x) - 0.19) / 0.05) if p.z > 0.75 else 0.0
    if arm > 0:
        side = 1 if p.x > 0 else -1
        pivot = Vector((side * 0.18, p.y, shoulder_z))
        a = math.radians(30) * side * arm
        d = p - pivot
        return pivot + Vector((d.x * math.cos(a) + d.z * math.sin(a), d.y, -d.x * math.sin(a) + d.z * math.cos(a)))
    leg = smooth((hip_z + 0.04 - p.z) / 0.1)
    if leg > 0:
        a = math.radians(-90) * leg
        d = Vector((p.x, p.y - leg_y, p.z - hip_z))
        return Vector((p.x, leg_y + d.y * math.cos(a) - d.z * math.sin(a), hip_z + d.y * math.sin(a) + d.z * math.cos(a)))
    return p


for obj in migo:
    for v in obj.data.vertices:
        v.co = pose(v.co)
    obj.data.update()

# Turn him so the legs run along +X down the bed, and sit him on it.
seat = Matrix.Translation((0.18, 0, BED_TOP + 0.085 - hip_z)) @ Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Translation((0, -leg_y, 0))
for obj in migo:
    obj.data.transform(seat)
    obj.data.update()
hip_w = seat @ Vector((leg_x, leg_y, hip_z))
ankle_w = seat @ Vector((leg_x, leg_y - (hip_z - foot_z - 0.07), hip_z))
leg_len = (ankle_w - hip_w).length

# ── The real right-knee parts, fitted into his right leg ──
bpy.ops.import_scene.gltf(filepath=SKELETAL)
inner = {}
for obj in list(bpy.data.objects):
    if obj.type == 'MESH' and obj.name in KNEE:
        inner[obj.name] = obj
    elif obj.name not in [m.name for m in migo]:
        bpy.data.objects.remove(obj, do_unlink=True)
for obj in inner.values():
    obj.parent = None
bpy.context.view_layer.update()


def points(obj):
    return [obj.matrix_world @ v.co for v in obj.data.vertices]


fem, tib = points(inner['za_femur_r']), points(inner['za_tibia_r'])
za_hip = Vector((sum(p.x for p in fem) / len(fem), sum(p.y for p in fem) / len(fem), max(p.z for p in fem)))
za_ankle = Vector((sum(p.x for p in tib) / len(tib), sum(p.y for p in tib) / len(tib), min(p.z for p in tib)))
pat = points(inner['za_patella_r'])
za_front = sum(pat, Vector()) / len(pat) - (za_hip + za_ankle) / 2
down = (za_ankle - za_hip).normalized()
front = (za_front - down * za_front.dot(down)).normalized()
basis = Matrix((down, front.cross(down), front))   # rows: down -> +X, side -> +Y, front -> +Z
scale = leg_len / (za_ankle - za_hip).length
fit = Matrix.Translation(hip_w) @ basis.to_4x4() @ Matrix.Scale(scale, 4) @ Matrix.Translation(-za_hip)
for name, obj in inner.items():
    obj.matrix_world = fit @ obj.matrix_world
    kind = KNEE[name]
    mat = bpy.data.materials.new(f'scan_{kind}')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out, emit = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeEmission')
    emit.inputs['Color'].default_value = c.lin(SCAN[kind])
    emit.inputs['Strength'].default_value = 1.3 if kind == 'hurt' else 0.9
    if kind == 'bone':
        mix, clear = nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeBsdfTransparent')
        mix.inputs['Fac'].default_value = 0.4
        nt.links.new(clear.outputs[0], mix.inputs[1])
        nt.links.new(emit.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
        if hasattr(mat, 'surface_render_method'):
            mat.surface_render_method = 'BLENDED'
    else:
        nt.links.new(emit.outputs[0], out.inputs['Surface'])
    obj.data.materials.clear()
    obj.data.materials.append(mat)
bpy.context.view_layer.update()
knee_pts = points(inner['za_patella_r']) + points(inner['za_anterior_cruciate_ligament_r'])
knee_w = sum(points(inner['za_anterior_cruciate_ligament_r']), Vector()) / len(inner['za_anterior_cruciate_ligament_r'].data.vertices)

# ── The clinic and the tools (simple shapes, real sizes) ──
room = [
    c.box('floor', (7, 6, 0.02), (0.8, 0.4, -0.01), '#D9D2C3'), c.box('wall_back', (0.05, 6, 3), (-1.0, 0.4, 1.5), '#DDEEE6'),
    c.box('wall_side', (7, 0.05, 3), (0.8, 2.2, 1.5), '#DDEEE6'), c.box('wainscot_back', (0.06, 6, 1.0), (-0.99, 0.4, 0.5), '#9CCFBE'),
    c.box('wainscot_side', (7, 0.06, 1.0), (0.8, 2.19, 0.5), '#9CCFBE'), c.box('window', (1.4, 0.06, 1.0), (1.6, 2.18, 1.75), '#EAF6FF'),
    c.box('bed_mattress', (1.95, 0.86, 0.14), (0.55, 0, 0.55), '#2F6F9F'), c.box('bed_sheet', (1.6, 0.87, 0.02), (0.72, 0, BED_TOP), '#F4F1EA'),
    c.box('bed_backrest', (0.12, 0.86, 0.5), (-0.38, 0, 0.82), '#2F6F9F'), c.box('bed_frame', (2.0, 0.9, 0.42), (0.55, 0, 0.24), '#B9BEC4'),
    c.box('cabinet', (0.5, 0.45, 1.6), (-0.65, 1.85, 0.8), '#F7F7F4'), c.box('poster_a', (0.02, 0.6, 0.8), (-0.97, -0.95, 1.75), '#1D9E75'),
    c.box('poster_b', (0.02, 0.6, 0.8), (-0.97, 0.05, 1.75), '#D85A30'), c.box('desk', (1.1, 0.6, 0.05), (2.6, 1.8, 0.75), '#A9764A'),
]
tools = [c.box('tool_ice', (0.15, 0.11, 0.03), knee_w + Vector((0, 0, 0.1)), '#85B7EB')]
for i, dx in enumerate((-0.055, 0.0, 0.055)):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.075, minor_radius=0.016, location=knee_w + Vector((dx, 0, 0)), rotation=(0, math.radians(90), 0))
    ring = bpy.context.active_object
    ring.data.materials.append(c.material('#E9DCC3'))
    tools.append(ring)
tools.append(c.ball('tool_pillow', Vector((ankle_w.x - 0.05, ankle_w.y, BED_TOP + 0.03)), 0.14, '#FFFFFF', scale=(1.25, 1.1, 0.32)))
for dy in (-0.07, 0.07):
    tools.append(c.rod('tool_crutch', (1.72, -0.2 + dy, 0.02), (1.58, -0.12 + dy, 1.3), 0.014, '#8E9AA6'))

# ── Lights, world and the shots ──
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
world = bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
background = world.node_tree.nodes['Background']
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy = 3.0
sun.rotation_euler = (math.radians(55), 0, math.radians(200))
area = bpy.data.objects.new('ceiling', bpy.data.lights.new('ceiling', 'AREA'))
area.data.energy = 250
area.data.size = 2.5
area.location = (0.8, 0.4, 2.9)
for light in (sun, area):
    scene.collection.objects.link(light)
cams = {
    'intro': c.camera('cam_intro', (2.75, -2.05, 1.45), (0.55, 0.05, 0.85), 32),
    'scan': c.camera('cam_scan', knee_w + Vector((0, 0, 0.62)), knee_w, 50),
    'treat': c.camera('cam_treat', (knee_w.x + 0.15, -1.9, 1.2), (knee_w.x + 0.2, 0, BED_TOP + 0.12), 35),
    'file': c.camera('cam_file', knee_w + Vector((0.28, -0.3, 0.22)), knee_w, 55),
}
cams['scan'].rotation_quaternion = (1, 0, 0, 0)


def visible(skin, xray, with_tools):
    for obj in migo + room:
        obj.hide_render = not skin
    for obj in inner.values():
        obj.hide_render = not xray
    for obj in tools:
        obj.hide_render = not with_tools
    background.inputs[0].default_value = c.lin('#0C2A44' if xray and not skin else '#B9C7CF')
    background.inputs[1].default_value = 1.0 if xray and not skin else 0.6
    scene.view_settings.view_transform = 'Standard' if xray and not skin else 'AgX'
    sun.hide_render = area.hide_render = xray and not skin


def shoot(cam, name):
    scene.camera = cams[cam]
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print('wrote', name)


visible(True, False, False)
shoot('intro', 'intro.png')
shoot('scan', 'scan-skin.png')
visible(True, False, True)
shoot('treat', 'treat.png')
visible(False, True, False)
shoot('scan', 'scan-xray.png')
shoot('file', 'case-file.png')
print('leg length', round(leg_len, 3), 'knee fit scale', round(scale, 3))
