"""Barangay Doc, Gate A preview: blockout renders of the clinic, a stand-in Migo and the real right-knee
parts from the skeletal layer, from each planned camera shot. Nothing is saved; only PNGs are written.

Run (from the repository root):
    D:/blender.exe -b --factory-startup --python tools/blender/barangay_doc/preview_blockout.py -- [out_dir]

Shots: intro.png, scan-skin.png and scan-xray.png (same camera), treat.png, case-file.png.
The stand-in body is simple shapes on purpose: it shows layout, pose, camera framing and the X-ray look.
Migo's real look comes later (MPFB2, after the user's OK).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else os.path.join(ROOT, 'docs', 'superpowers', 'specs', 'assets', 'barangay-doc', '3d')
os.makedirs(OUT, exist_ok=True)
SKELETAL = os.path.join(ROOT, 'system_model', 'layers', 'skeletal.glb')

KNEE_PARTS = {
    'za_femur_r': 'bone', 'za_tibia_r': 'bone', 'za_fibula_r': 'bone', 'za_patella_r': 'bone',
    'za_posterior_cruciate_ligament_r': 'ok', 'za_fibular_collateral_ligament_r': 'ok',
    'za_superficial_part_of_tibial_collateral_ligament_r': 'ok',
    'za_medial_meniscus_r': 'ok', 'za_lateral_meniscus_r': 'ok',
    'za_anterior_cruciate_ligament_r': 'hurt',
}
SCAN_COLOURS = {'bone': '#DCE9F5', 'ok': '#5DCAA5', 'hurt': '#E24B4A'}
FIELD = '#0C2A44'


def lin(hex_colour, alpha=1.0):
    """sRGB hex to linear RGBA for Blender colour sockets."""
    h = hex_colour.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, alpha)


def principled(name, colour, rough=0.6, emit=None, emit_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = lin(colour)
    bsdf.inputs['Roughness'].default_value = rough
    if emit:
        bsdf.inputs['Emission Color'].default_value = lin(emit)
        bsdf.inputs['Emission Strength'].default_value = emit_strength
    return mat


def xray_material(name, colour, boost, see_through):
    """Emission that brightens toward the silhouette. Bones are see-through (faint in the middle,
    bright at the edges) so the ligaments inside the joint show; ligaments are solid."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emission = nt.nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value = lin(colour)
    weight = nt.nodes.new('ShaderNodeLayerWeight')
    weight.inputs['Blend'].default_value = 0.35
    ramp = nt.nodes.new('ShaderNodeMapRange')
    ramp.inputs['To Min'].default_value = 0.45 * boost
    ramp.inputs['To Max'].default_value = 1.6 * boost
    nt.links.new(weight.outputs['Facing'], ramp.inputs['Value'])
    nt.links.new(ramp.outputs['Result'], emission.inputs['Strength'])
    if not see_through:
        nt.links.new(emission.outputs['Emission'], out.inputs['Surface'])
        return mat
    clear = nt.nodes.new('ShaderNodeBsdfTransparent')
    mix = nt.nodes.new('ShaderNodeMixShader')
    alpha = nt.nodes.new('ShaderNodeMapRange')
    alpha.inputs['To Min'].default_value = 0.16
    alpha.inputs['To Max'].default_value = 0.85
    nt.links.new(weight.outputs['Facing'], alpha.inputs['Value'])
    nt.links.new(alpha.outputs['Result'], mix.inputs['Fac'])
    nt.links.new(clear.outputs['BSDF'], mix.inputs[1])
    nt.links.new(emission.outputs['Emission'], mix.inputs[2])
    nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    if hasattr(mat, 'surface_render_method'):
        mat.surface_render_method = 'BLENDED'
    else:
        mat.blend_method = 'BLEND'
    mat.use_backface_culling = True
    return mat


def assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def smooth(obj, levels=2):
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if levels:
        mod = obj.modifiers.new('Subdivision', 'SUBSURF')
        mod.levels = levels
        mod.render_levels = levels


def link(obj, collection):
    for c in obj.users_collection:
        c.objects.unlink(obj)
    collection.objects.link(obj)


def new_collection(name):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def box(name, size, loc, mat, col, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 3
        for poly in obj.data.polygons:
            poly.use_smooth = True
    assign(obj, mat)
    link(obj, col)
    return obj


def limb(name, a, b, r1, r2, mat, col, sub=0):
    """A tapered tube from a to b with round caps, smooth-shaded (no subdivision: it ribs a long cone)."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=40, radius1=r1, radius2=r2, depth=d.length, location=(a + b) / 2)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = d.normalized().to_track_quat('Z', 'Y')
    assign(obj, mat)
    link(obj, col)
    smooth(obj, sub)
    for end, r in ((a, r1), (b, r2)):
        ball(name + '_cap', end, r, mat, col, sub=1)
    return obj


def ball(name, loc, r, mat, col, scale=(1, 1, 1), sub=1):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=r, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    assign(obj, mat)
    link(obj, col)
    smooth(obj, sub)
    return obj


def world_points(obj):
    mw = obj.matrix_world
    return [mw @ v.co for v in obj.data.vertices]


def bbox(points):
    lo = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    hi = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    return lo, hi


def principal_axis(points):
    c = sum(points, Vector()) / len(points)
    cov = Matrix(((0, 0, 0), (0, 0, 0), (0, 0, 0)))
    for p in points:
        q = p - c
        for i in range(3):
            for j in range(3):
                cov[i][j] += q[i] * q[j]
    v = Vector((1, 0.3, 0.2))
    for _ in range(40):
        v = (cov @ v).normalized()
    return c, v


def split_in_two(obj, gap=0.004):
    """Bisect a ligament across its long axis and pull the halves apart: the torn ACL."""
    points = world_points(obj)
    centre, axis = principal_axis(points)
    other = obj.copy()
    other.data = obj.data.copy()
    obj.users_collection[0].objects.link(other)
    inv = obj.matrix_world.inverted()
    c_local = inv @ centre
    n_local = (inv.to_3x3() @ axis).normalized()
    for target, keep_positive in ((obj, False), (other, True)):
        bm = bmesh.new()
        bm.from_mesh(target.data)
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=c_local, plane_no=n_local,
                               clear_inner=keep_positive, clear_outer=not keep_positive)
        bm.to_mesh(target.data)
        bm.free()
        shift = axis * (gap / 2) * (1 if keep_positive else -1)
        target.matrix_world = Matrix.Translation(shift) @ target.matrix_world
    obj.name, other.name = 'inner_acl_a', 'inner_acl_b'
    return obj, other


def camera(name, eye, target, lens=40):
    data = bpy.data.cameras.new(name)
    data.lens = lens
    data.clip_start = 0.01
    cam = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = eye
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y')
    return cam


def set_engine(scene):
    for engine in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try:
            scene.render.engine = engine
            return engine
        except TypeError:
            continue
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 64
    return 'CYCLES'


# ── Start clean ──────────────────────────────────────────────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
engine = set_engine(scene)
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.render.image_settings.file_format = 'PNG'
if engine != 'CYCLES':
    try:
        scene.eevee.taa_render_samples = 48
    except AttributeError:
        pass
world = bpy.data.worlds.new('World')
scene.world = world
world.use_nodes = True
background = world.node_tree.nodes['Background']

room_col = new_collection('clinic')
body_col = new_collection('patient')
inner_col = new_collection('inner')
tool_col = new_collection('tools')

# ── Knee parts from the skeletal layer ───────────────────────────────
bpy.ops.import_scene.gltf(filepath=SKELETAL)
inner = {}
for obj in list(bpy.data.objects):
    if obj.type == 'MESH' and obj.name in KNEE_PARTS:
        inner[obj.name] = obj
    elif obj.type in ('MESH', 'EMPTY'):
        bpy.data.objects.remove(obj, do_unlink=True)
missing = sorted(set(KNEE_PARTS) - set(inner))
if missing:
    raise SystemExit(f'Missing knee parts in skeletal.glb: {missing}')
for obj in inner.values():
    obj.parent = None
    link(obj, inner_col)
bpy.context.view_layer.update()

femur_lo, femur_hi = bbox(world_points(inner['za_femur_r']))
tibia_lo, tibia_hi = bbox(world_points(inner['za_tibia_r']))
patella_c = sum(world_points(inner['za_patella_r']), Vector()) / len(inner['za_patella_r'].data.vertices)
hip = Vector(((femur_lo.x + femur_hi.x) / 2, (femur_lo.y + femur_hi.y) / 2, femur_hi.z))
ankle = Vector(((tibia_lo.x + tibia_hi.x) / 2, (tibia_lo.y + tibia_hi.y) / 2, tibia_lo.z))
knee = Vector(((femur_lo.x + femur_hi.x + tibia_lo.x + tibia_hi.x) / 4,
               (femur_lo.y + femur_hi.y + tibia_lo.y + tibia_hi.y) / 4,
               (femur_lo.z + tibia_hi.z) / 2))
down = (ankle - hip).normalized()
front = patella_c - knee
front = (front - down * front.dot(down)).normalized()
side = front.cross(down)
# Source basis (down, side, front) goes to world (+X, +Y, +Z): the leg lies along the bed, kneecap up.
source = Matrix((down, side, front)).transposed()
rotation = source.transposed().to_4x4()

split_in_two(inner['za_anterior_cruciate_ligament_r'])
for name, kind in KNEE_PARTS.items():
    if name == 'za_anterior_cruciate_ligament_r':
        continue
    inner[name].name = 'inner_' + name[3:-2]
for obj in inner_col.objects:
    kind = 'hurt' if obj.name.startswith('inner_acl') else KNEE_PARTS.get('za_' + obj.name[6:] + '_r', 'bone')
    assign(obj, xray_material('xray_' + kind, SCAN_COLOURS[kind], 1.5 if kind == 'hurt' else 1.0, kind == 'bone'))

# ── Stand-in leg around the bones, in the bones' own space ───────────
skin = principled('skin', '#B8865B', rough=0.55)
swollen = principled('skin_swollen', '#C47A5A', rough=0.5)
shorts = principled('shorts', '#1F3B73', rough=0.8)
jersey = principled('jersey', '#E8A33D', rough=0.75)
hair = principled('hair', '#1E1A17', rough=0.9)

leg_parts = []
thigh_len = (knee - hip).length
leg_parts.append(limb('leg_thigh', hip + down * 0.03, knee - down * 0.035, 0.082, 0.062, skin, body_col))
leg_parts.append(ball('leg_knee_swelling', knee + front * 0.01, 0.062, swollen, body_col, scale=(1.05, 1.05, 1.35), sub=1))
leg_parts.append(limb('leg_shin', knee + down * 0.04, ankle - down * 0.02, 0.058, 0.04, skin, body_col))
leg_parts.append(ball('leg_foot', ankle + down * 0.03 + front * 0.06, 0.05, skin, body_col, scale=(1, 0.8, 1.9)))
leg_parts.append(limb('leg_shorts', hip - down * 0.02, hip + down * (thigh_len * 0.45), 0.095, 0.088, shorts, body_col, sub=1))

# Move the leg (and the bones in it) onto the bed: rotate about the hip, then place the hip.
bed_top = 0.62
hip_on_bed = Vector((0.18, -0.11, bed_top + 0.085))
place = Matrix.Translation(hip_on_bed) @ rotation @ Matrix.Translation(-hip)
for obj in list(inner_col.objects) + [o for o in body_col.objects]:
    obj.matrix_world = place @ obj.matrix_world
bpy.context.view_layer.update()
knee_w = place @ knee
ankle_w = place @ ankle
leg_len = (ankle_w - hip_on_bed).length

# ── Stand-in Migo: torso, head, arms and the left leg ────────────────
limb('torso', (0.12, 0, 0.74), (0.06, 0, 1.2), 0.17, 0.16, jersey, body_col)
limb('neck', (0.06, 0, 1.24), (0.05, 0, 1.33), 0.05, 0.045, skin, body_col)
ball('head', (0.05, 0, 1.43), 0.105, skin, body_col, scale=(1.05, 0.92, 1.15))
ball('hair', (0.03, 0, 1.49), 0.1, hair, body_col, scale=(1.05, 0.95, 0.7))
for sign in (-1, 1):
    limb(f'arm_upper_{sign}', (0.07, 0.21 * sign, 1.16), (0.14, 0.26 * sign, 0.9), 0.045, 0.038, skin, body_col)
    limb(f'arm_lower_{sign}', (0.14, 0.26 * sign, 0.9), (0.3, 0.29 * sign, bed_top + 0.06), 0.038, 0.032, skin, body_col)
left_hip = Vector((0.18, 0.11, bed_top + 0.085))
left_knee = left_hip + Vector((leg_len * 0.53, 0, 0))
left_ankle = left_hip + Vector((leg_len, 0, -0.01))
limb('left_thigh', left_hip, left_knee, 0.082, 0.06, skin, body_col)
limb('left_shin', left_knee, left_ankle, 0.058, 0.04, skin, body_col)
limb('left_shorts', left_hip - Vector((0.02, 0, 0)), left_hip + Vector((leg_len * 0.24, 0, 0)), 0.095, 0.088, shorts, body_col, sub=1)
ball('left_foot', left_ankle + Vector((0.02, 0, 0.06)), 0.05, skin, body_col, scale=(0.8, 1, 1.9))
limb('hips', (0.15, -0.12, bed_top + 0.09), (0.15, 0.12, bed_top + 0.09), 0.1, 0.1, shorts, body_col, sub=1)

# ── The clinic ───────────────────────────────────────────────────────
wall = principled('wall', '#DDEEE6', rough=0.9)
wall_low = principled('wall_low', '#9CCFBE', rough=0.9)
floor = principled('floor', '#D9D2C3', rough=0.7)
mattress = principled('mattress', '#2F6F9F', rough=0.6)
sheet = principled('sheet', '#F4F1EA', rough=0.85)
metal = principled('metal', '#B9BEC4', rough=0.35)
wood = principled('wood', '#A9764A', rough=0.6)
white = principled('white', '#F7F7F4', rough=0.6)
glass = principled('window', '#CFE8F7', rough=0.2, emit='#EAF6FF', emit_strength=2.5)
poster_a = principled('poster_teal', '#1D9E75', rough=0.8)
poster_b = principled('poster_coral', '#D85A30', rough=0.8)
poster_c = principled('poster_paper', '#FFFDF6', rough=0.9)
ink = principled('ink', '#2C2C2A', rough=0.9)

box('floor', (7, 6, 0.02), (0.8, 0.4, -0.01), floor, room_col)
box('wall_back', (0.05, 6, 3), (-1.0, 0.4, 1.5), wall, room_col)
box('wall_side', (7, 0.05, 3), (0.8, 2.2, 1.5), wall, room_col)
box('wall_back_low', (0.06, 6, 1.0), (-0.99, 0.4, 0.5), wall_low, room_col)
box('wall_side_low', (7, 0.06, 1.0), (0.8, 2.19, 0.5), wall_low, room_col)
box('window', (1.4, 0.06, 1.0), (1.6, 2.18, 1.75), glass, room_col)
box('window_frame_top', (1.5, 0.08, 0.05), (1.6, 2.16, 2.27), white, room_col)
box('window_frame_bottom', (1.5, 0.08, 0.05), (1.6, 2.16, 1.23), white, room_col)
# Bed
box('bed_frame', (2.0, 0.9, 0.08), (0.55, 0, 0.45), metal, room_col, bevel=0.01)
box('bed_mattress', (1.95, 0.86, 0.14), (0.55, 0, 0.55), mattress, room_col, bevel=0.03)
box('bed_sheet', (1.6, 0.87, 0.02), (0.72, 0, bed_top + 0.0), sheet, room_col, bevel=0.005)
box('bed_backrest', (0.12, 0.86, 0.5), (-0.38, 0, 0.82), mattress, room_col, bevel=0.03)
for x in (-0.4, 1.5):
    for y in (-0.4, 0.4):
        box(f'bed_leg_{x}_{y}', (0.04, 0.04, 0.42), (x, y, 0.21), metal, room_col)
# Cabinet, desk and posters
box('cabinet', (0.5, 0.45, 1.6), (-0.65, 1.85, 0.8), white, room_col, bevel=0.01)
box('cabinet_glass', (0.02, 0.4, 0.7), (-0.39, 1.85, 1.15), glass, room_col)
box('desk', (1.1, 0.6, 0.05), (2.6, 1.8, 0.75), wood, room_col, bevel=0.01)
box('desk_leg_a', (0.05, 0.5, 0.73), (2.1, 1.8, 0.37), wood, room_col)
box('desk_leg_b', (0.05, 0.5, 0.73), (3.1, 1.8, 0.37), wood, room_col)
for i, (y, mat) in enumerate(((-0.95, poster_a), (0.05, poster_b), (1.05, poster_c))):
    box(f'poster_{i}', (0.02, 0.6, 0.8), (-0.97, y, 1.75), mat, room_col)
    for line in range(3):
        box(f'poster_{i}_line_{line}', (0.01, 0.42, 0.035), (-0.955, y, 1.95 - line * 0.12), poster_c if mat != poster_c else ink, room_col)
box('scale_base', (0.35, 0.35, 0.06), (2.9, 0.9, 0.03), metal, room_col, bevel=0.01)
box('scale_post', (0.04, 0.04, 1.4), (2.9, 1.05, 0.73), metal, room_col)

# ── Tools for the treat shot (hidden in the other shots) ─────────────
ice_mat = principled('ice', '#85B7EB', rough=0.25)
wrap_mat = principled('wrap', '#E9DCC3', rough=0.9)
pillow_mat = principled('pillow', '#FFFFFF', rough=0.9)
crutch_mat = principled('crutch', '#8E9AA6', rough=0.35)
for i, dx in enumerate((-0.055, 0.0, 0.055)):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.07, minor_radius=0.016, location=knee_w + Vector((dx, 0, 0)), rotation=(0, math.radians(90), 0))
    ring = bpy.context.active_object
    ring.name = f'tool_wrap_{i}'
    ring.scale = (1, 1, 1)
    assign(ring, wrap_mat)
    link(ring, tool_col)
    smooth(ring, 1)
box('tool_ice', (0.15, 0.11, 0.03), knee_w + Vector((0, 0, 0.1)), ice_mat, tool_col, bevel=0.012)
ball('tool_pillow', Vector((ankle_w.x - 0.04, ankle_w.y, bed_top + 0.03)), 0.14, pillow_mat, tool_col, scale=(1.25, 1.1, 0.32))
for i, dy in enumerate((-0.07, 0.07)):
    limb(f'tool_crutch_{i}', (1.72, -0.2 + dy, 0.02), (1.58, -0.12 + dy, 1.3), 0.014, 0.014, crutch_mat, tool_col)
    box(f'tool_crutch_pad_{i}', (0.05, 0.16, 0.035), (1.58, -0.12 + dy, 1.31), crutch_mat, tool_col, bevel=0.012)

# ── Lights ───────────────────────────────────────────────────────────
sun_data = bpy.data.lights.new('sun', 'SUN')
sun_data.energy = 3.2
sun_data.angle = math.radians(8)
sun = bpy.data.objects.new('sun', sun_data)
sun.rotation_euler = (math.radians(55), 0, math.radians(200))
scene.collection.objects.link(sun)
area_data = bpy.data.lights.new('ceiling', 'AREA')
area_data.energy = 260
area_data.size = 2.5
area = bpy.data.objects.new('ceiling', area_data)
area.location = (0.8, 0.4, 2.9)
scene.collection.objects.link(area)
fill_data = bpy.data.lights.new('fill', 'AREA')
fill_data.energy = 120
fill_data.size = 1.5
fill = bpy.data.objects.new('fill', fill_data)
fill.location = (2.6, -2.2, 1.6)
fill.rotation_mode = 'QUATERNION'
fill.rotation_quaternion = (Vector((0.6, 0, 0.8)) - fill.location).to_track_quat('-Z', 'Y')
scene.collection.objects.link(fill)
lights = [sun, area, fill]

# ── Cameras (the planned shots) ──────────────────────────────────────
cam_intro = camera('cam_intro', (2.75, -2.05, 1.45), (0.55, 0.05, 0.85), lens=32)
cam_scan = camera('cam_scan', knee_w + Vector((0, 0, 0.62)), knee_w, lens=50)
cam_scan.rotation_quaternion = (1, 0, 0, 0)   # straight down: the foot to the right, Migo's left side up
cam_treat = camera('cam_treat', (knee_w.x + 0.15, -1.9, 1.2), (knee_w.x + 0.2, 0.0, bed_top + 0.12), lens=35)
cam_file = camera('cam_file', knee_w + Vector((0.28, -0.3, 0.22)), knee_w, lens=55)


def show(collections_on, tools=False):
    for col in (room_col, body_col, inner_col, tool_col):
        col.hide_render = col not in collections_on
    tool_col.hide_render = not tools


def room_look():
    background.inputs['Color'].default_value = lin('#B9C7CF')
    background.inputs['Strength'].default_value = 0.6
    try:
        scene.view_settings.view_transform = 'AgX'
    except TypeError:
        scene.view_settings.view_transform = 'Filmic'
    for light in lights:
        light.hide_render = False


def xray_look():
    background.inputs['Color'].default_value = lin(FIELD)
    background.inputs['Strength'].default_value = 1.0
    scene.view_settings.view_transform = 'Standard'
    for light in lights:
        light.hide_render = True


def shoot(cam, name):
    scene.camera = cam
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print('wrote', scene.render.filepath)


room_look()
show([room_col, body_col])
shoot(cam_intro, 'intro.png')
shoot(cam_scan, 'scan-skin.png')
show([room_col, body_col], tools=True)
shoot(cam_treat, 'treat.png')
xray_look()
show([inner_col])
shoot(cam_scan, 'scan-xray.png')
shoot(cam_file, 'case-file.png')
print('engine', engine, 'done')
