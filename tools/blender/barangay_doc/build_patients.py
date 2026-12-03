"""Barangay Doc patients: two different people from one CC BY base.

Base: "Female cartoon character" by Raj_Kumar_Jadhav (https://sketchfab.com/3d-models/female-cartoon-character-1b048699a59b475f82c831b09e9c0ce8),
CC-BY-4.0. Credit it wherever the patients are shown.

  Migo (male, 16): taller, broader shoulders, flat chest, narrower hips, thicker neck and jaw, short hair,
                   thick brows, darker skin, sleeveless basketball jersey, shorts above the knee (bare knees
                   for the ACL case), socks and white sneakers.
  Bea (female, 14): shorter, slimmer, the base's ponytail (reduced), lighter skin, white PE shirt, green
                   jogging pants, dark sneakers.

Run (repository root):
    D:/blender.exe -b --factory-startup --python tools/blender/barangay_doc/build_patients.py -- <scene.gltf> [out_dir]
Writes D:/Capstone_Model_Backup/barangay-doc/patients.blend and renders patients-front.png, patients-side.png,
face-migo.png and face-bea.png to out_dir (default: the spec's 3d/ folder).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
args = sys.argv[sys.argv.index('--') + 1:]
SRC = args[0]
OUT = args[1] if len(args) > 1 else os.path.join(ROOT, 'docs', 'superpowers', 'specs', 'assets', 'barangay-doc', '3d')
BLEND = 'D:/Capstone_Model_Backup/barangay-doc/patients.blend'
os.makedirs(OUT, exist_ok=True)


def lin(hex_colour):
    h = hex_colour.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c], 1.0)


def material(name, hex_colour, rough=0.6):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = lin(hex_colour)
    bsdf.inputs['Roughness'].default_value = rough
    return mat


def paint(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def copy(obj, name, col):
    new = obj.copy()
    new.data = obj.data.copy()
    new.name = name
    col.objects.link(new)
    return new


def keep_faces(obj, keep):
    """Delete the faces whose centre fails keep(centre)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median())], context='FACES')
    bm.to_mesh(obj.data)
    bm.free()


def cut(obj, point, normal):
    """Clean straight cut: keep the side the normal points to."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=Vector(point),
                           plane_no=Vector(normal), clear_inner=True)
    bm.to_mesh(obj.data)
    bm.free()


def shrink(obj, d, weight=lambda p: 1.0):
    """Move every vertex inward along its normal (welded first, so seams don't split open)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.normal_update()
    for v in bm.verts:
        v.co -= v.normal * d * weight(v.co)
    bm.to_mesh(obj.data)
    bm.free()


def ring(obj, test):
    """Centre and mean horizontal radius of the vertices that pass test."""
    pts = [v.co for v in obj.data.vertices if test(v.co)]
    c = sum(pts, Vector()) / len(pts)
    return c, sum(math.hypot(p.x - c.x, p.y - c.y) for p in pts) / len(pts)


def deform(obj, fn):
    for v in obj.data.vertices:
        v.co = fn(v.co.copy())
    obj.data.update()


def window(t, a, b, soft):
    """1 inside [a, b], easing to 0 over `soft` outside."""
    if t < a - soft or t > b + soft:
        return 0.0
    if t < a:
        return 0.5 - 0.5 * math.cos(math.pi * (t - (a - soft)) / soft)
    if t > b:
        return 0.5 + 0.5 * math.cos(math.pi * (t - b) / soft)
    return 1.0


# ── Import the base and bake every transform into its mesh ───────────
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
bpy.context.view_layer.update()
base = {}
for obj in list(bpy.data.objects):
    if obj.type == 'MESH':
        obj.data.transform(obj.matrix_world)
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        base[obj.name.split('_')[0] if not obj.name.startswith(('L_', 'R_')) else '_'.join(obj.name.split('_')[:2])] = obj
for obj in list(bpy.data.objects):
    if obj.type != 'MESH':
        bpy.data.objects.remove(obj, do_unlink=True)
# Keys: Hair, Head, Mouth, T, Pant, L_Arm1, R_Arm1, L_leg1, R_leg1, L_shoe, R_shoe, L_Brows, R_Brows, Pupil_L/R as 'Pupil'
base['Shirt'] = base.pop('T')
base.pop('Pupil', None)   # both pupils share that key; they are kept as a list instead
pupils = [o for o in bpy.data.objects if o.name.startswith('Pupil')]

scene = bpy.context.scene
base_col = scene.collection


def person(name):
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    parts = {}
    for key, obj in base.items():
        parts[key] = copy(obj, f'{name}_{key}', col)
    for i, obj in enumerate(pupils):
        parts[f'Pupil{i}'] = copy(obj, f'{name}_Pupil{i}', col)
    return col, parts


# ── Migo ─────────────────────────────────────────────────────────────
migo_col, m = person('Migo')
skin_m = material('migo_skin', '#A86F4C', 0.5)
hair_m = material('migo_hair', '#17130F', 0.8)
jersey = material('migo_jersey', '#F2B134', 0.75)
shorts = material('migo_shorts', '#1F3B73', 0.8)
white = material('migo_white', '#F4F4F2', 0.7)

# Flat chest, narrower waist and hips before anything is copied from the shirt and pants.
deform(m['Shirt'], lambda p: Vector((p.x * (1 - 0.05 * window(p.z, 0.94, 1.06, 0.05)),
                                     p.y if p.y > -0.085 else -0.085 + (p.y + 0.085) * (1 - 0.85 * window(p.z, 1.1, 1.33, 0.06)),
                                     p.z)))
deform(m['Pant'], lambda p: Vector((p.x * (1 - 0.08 * window(p.z, 0.85, 1.02, 0.08)), p.y, p.z)))

def bare_sleeves(shirt, at, name, col):
    """Sleeves beyond |x| = at become skin; the shirt keeps only what is inside |x| = at + 0.015."""
    arms = []
    for sign in (1, -1):
        arm = copy(shirt, f'{name}_Arm_{sign}', col)
        cut(arm, (sign * (at - 0.02), 0, 0), (sign, 0, 0))
        shrink(arm, 0.006)
        arms.append(arm)
    for sign in (1, -1):
        cut(shirt, (sign * (at + 0.015), 0, 0), (-sign, 0, 0))
    return arms


# Bare arms (a sleeveless jersey). The jersey hangs a little loose.
arms = bare_sleeves(m['Shirt'], 0.165, 'Migo', migo_col)
deform(m['Shirt'], lambda p: Vector((p.x * 1.03, -0.01 + (p.y + 0.01) * 1.04, p.z)))

# Bare knees: the pant legs from just above the cuff to mid-thigh become skin, tapered at the bottom onto the
# lower-leg skin so there is no step; the pants become shorts.
legs = []
for sign, side in ((1, 'L_leg1'), (-1, 'R_leg1')):
    thigh = copy(m['Pant'], f'Migo_Thigh_{sign}', migo_col)
    cut(thigh, (0, 0, 0.345), (0, 0, 1))
    cut(thigh, (0, 0, 0.63), (0, 0, -1))
    cut(thigh, (0, 0, 0), (sign, 0, 0))
    shrink(thigh, 0.008)
    c_t, r_t = ring(thigh, lambda p: p.z < 0.35)
    c_l, r_l = ring(m[side], lambda p: p.z > 0.31)

    def taper(p, c_t=c_t, r_t=r_t, c_l=c_l, r_l=r_l):
        w = max(0.0, min(1.0, 1 - (p.z - 0.345) / 0.06))
        target = Vector((c_l.x + (p.x - c_t.x) * r_l / r_t, c_l.y + (p.y - c_t.y) * r_l / r_t, p.z - 0.027))
        return p.lerp(target, w)

    deform(thigh, taper)
    legs.append(thigh)
cut(m['Pant'], (0, 0, 0.6), (0, 0, 1))

socks = []
for side in ('L_leg1', 'R_leg1'):
    sock = copy(m[side], f'Migo_Sock_{side[0]}', migo_col)
    cut(sock, (0, 0, 0.07), (0, 0, 1))
    c, _ = ring(sock, lambda p: True)
    deform(sock, lambda p, c=c: Vector((c.x + (p.x - c.x) * 1.08, c.y + (p.y - c.y) * 1.08, p.z + (0.012 if p.z > 0.31 else 0))))
    socks.append(sock)   # up to mid-calf, over the seam where the knee skin meets the lower leg
for key in ('L_shoe', 'R_shoe'):   # chunkier sneakers
    c, _ = ring(m[key], lambda p: True)
    deform(m[key], lambda p, c=c: Vector((c.x + (p.x - c.x) * 1.15, c.y + (p.y - c.y) * 1.08, p.z * 1.35)))

# Short hair: the scalp above a tilted hairline, lifted off the head and thinning to nothing at the hairline.
del_hair = m.pop('Hair')
bpy.data.objects.remove(del_hair, do_unlink=True)
cap = copy(m['Head'], 'Migo_Hair', migo_col)
hair_at, hair_no = Vector((0, -0.09, 1.645)), Vector((0, 0.175, 0.21)).normalized()
cut(cap, hair_at, hair_no)
shrink(cap, -0.013, lambda p: 0.12 + 0.88 * min(1.0, (p - hair_at).dot(hair_no) / 0.025))
deform(cap, lambda p: Vector((p.x, p.y, p.z + 0.012 * window(p.y, -0.09, -0.03, 0.03) * window(p.z, 1.66, 1.8, 0.02))))
texture = bpy.data.textures.new('hair_tufts', 'CLOUDS')
texture.noise_scale = 0.018
tufts = cap.modifiers.new('Tufts', 'DISPLACE')
tufts.texture = texture
tufts.strength = 0.007
tufts.mid_level = 0.3
cap.modifiers.new('Smooth', 'SUBSURF').levels = 1

# Wider jaw, thick brows.
deform(m['Head'], lambda p: Vector((p.x * (1 + 0.05 * window(p.z, 1.44, 1.52, 0.03)), p.y, p.z)))
for key in ('L_Brows', 'R_Brows'):
    obj = m[key]
    cen = sum((v.co for v in obj.data.vertices), Vector()) / len(obj.data.vertices)
    deform(obj, lambda p, c=cen: Vector((c.x + (p.x - c.x) * 1.12, c.y + (p.y - c.y), c.z + (p.z - c.z) * 1.9)))

# Broader shoulders, taller.
for obj in [m['Shirt'], m['L_Arm1'], m['R_Arm1']] + arms:
    deform(obj, lambda p: Vector((p.x * 1.07, p.y, p.z)))
for obj in migo_col.objects:
    deform(obj, lambda p: p * 1.04)

for key, mat in (('Head', skin_m), ('L_Arm1', skin_m), ('R_Arm1', skin_m), ('L_leg1', skin_m), ('R_leg1', skin_m),
                 ('Shirt', jersey), ('Pant', shorts), ('L_shoe', white), ('R_shoe', white),
                 ('L_Brows', hair_m), ('R_Brows', hair_m)):
    paint(m[key], mat)
for obj in arms + legs:
    paint(obj, skin_m)
for obj in socks:
    paint(obj, white)
paint(cap, hair_m)

# ── Bea ──────────────────────────────────────────────────────────────
bea_col, b = person('Bea')
decimate = b['Hair'].modifiers.new('Decimate', 'DECIMATE')
decimate.ratio = 0.25
bea_arms = bare_sleeves(b['Shirt'], 0.3, 'Bea', bea_col)   # a short-sleeved PE shirt
# A younger face: the head a little bigger for the body, the eyes a little bigger.
def younger(p):   # the head grows 5% above the chin; the neck inside the collar stays as it is
    s = 1 + 0.05 * max(0.0, min(1.0, (p.z - 1.38) / 0.08))
    return Vector((p.x * s, p.y * s, 1.38 + (p.z - 1.38) * s))


for key in ('Head', 'Hair', 'Mouth', 'L_Brows', 'R_Brows', 'Pupil0', 'Pupil1'):
    deform(b[key], younger)
for key in ('Pupil0', 'Pupil1'):
    c, _ = ring(b[key], lambda p: True)
    deform(b[key], lambda p, c=c: c + (p - c) * 1.18)
for key, mat in (('Head', material('bea_skin', '#D9A47F', 0.5)), ('Hair', material('bea_hair', '#2A1D15', 0.8)),
                 ('Shirt', material('bea_shirt', '#F7F7F4', 0.8)), ('Pant', material('bea_pants', '#1D6B4F', 0.8)),
                 ('L_shoe', material('bea_shoes', '#2E3A4A', 0.6))):
    paint(b[key], mat)
for obj in [b[k] for k in ('L_Arm1', 'R_Arm1', 'L_leg1', 'R_leg1')] + bea_arms:
    paint(obj, b['Head'].data.materials[0])
paint(b['R_shoe'], b['L_shoe'].data.materials[0])
for key in ('L_Brows', 'R_Brows'):
    paint(b[key], b['Hair'].data.materials[0])
for obj in bea_col.objects:
    deform(obj, lambda p: Vector((p.x * 0.96, p.y * 0.97, p.z * 0.95)))

# The base itself is not kept.
for obj in list(base.values()) + pupils:
    bpy.data.objects.remove(obj, do_unlink=True)

# Triangle counts (after modifiers).
deps = bpy.context.evaluated_depsgraph_get()
for col in (migo_col, bea_col):
    tris = 0
    for obj in col.objects:
        mesh = obj.evaluated_get(deps).to_mesh()
        mesh.calc_loop_triangles()
        tris += len(mesh.loop_triangles)
        obj.evaluated_get(deps).to_mesh_clear()
    print(f'{col.name}: {tris} triangles')

# ── Renders: front, side (turned 90 degrees) and each face ───────────
for obj in migo_col.objects:
    obj.location.x = -0.48
for obj in bea_col.objects:
    obj.location.x = 0.48
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x, scene.render.resolution_y = 1600, 1200
scene.render.film_transparent = False
world = bpy.data.worlds.new('studio')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = lin('#DCE3E8')
world.node_tree.nodes['Background'].inputs[1].default_value = 0.9
for name, energy, rot in (('key', 3.0, (0.85, 0.15, -0.6)), ('rim', 1.5, (1.1, 0, 2.6))):
    light = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
    light.data.energy = energy
    light.rotation_euler = rot
    scene.collection.objects.link(light)
floor = bpy.data.meshes.new('floor')
floor.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)])
floor_obj = bpy.data.objects.new('floor', floor)
paint(floor_obj, material('floor', '#C9D2D8', 0.9))
scene.collection.objects.link(floor_obj)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
scene.collection.objects.link(cam)
scene.camera = cam
cam.rotation_mode = 'QUATERNION'


def shoot(name, eye, target, lens, size=(1600, 1200)):
    scene.render.resolution_x, scene.render.resolution_y = size
    cam.data.lens = lens
    cam.location = eye
    cam.rotation_quaternion = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y')
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print('wrote', scene.render.filepath)


shoot('patients-front.png', (0, -4.6, 1.05), (0, 0, 0.88), 50)
shoot('face-migo.png', (-0.48, -0.95, 1.62), (-0.48, 0, 1.6), 85, (900, 900))
shoot('face-bea.png', (0.48, -0.95, 1.5), (0.48, 0, 1.48), 85, (900, 900))
for col, x in ((migo_col, -0.48), (bea_col, 0.48)):
    for obj in col.objects:
        obj.rotation_mode = 'XYZ'   # the glTF importer leaves quaternions
        obj.rotation_euler = (0, 0, math.radians(90))
        obj.location = (x, 0, 0)
shoot('patients-side.png', (0, -4.6, 1.05), (0, 0, 0.88), 50)
for col in (migo_col, bea_col):
    for obj in col.objects:
        obj.rotation_euler = (0, 0, 0)
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
print('saved', BLEND)
