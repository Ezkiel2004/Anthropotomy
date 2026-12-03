"""Builds a Barangay Doc case GLB and checks it against contract.json.

    D:/blender.exe -b --factory-startup --python tools/blender/barangay_doc/build_case.py -- --case acl --placeholder

--placeholder builds every contract node from simple shapes (a stand-in patient, rod bones, box tools), so the game
code can be built and tested before the final models exist. The final build (Task 10 of the slice 1 plan) replaces
the shapes with the approved patient and the Z-Anatomy knee, keeping the same names, extras and cameras.
Writes assets/games/barangay-doc/models/<case>.glb; exits 1 if the file breaks the contract.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import common as c  # noqa: E402

argv = c.args()
case = argv[argv.index('--case') + 1] if '--case' in argv else 'acl'
if case != 'acl' or '--placeholder' not in argv:
    sys.exit('Only `--case acl --placeholder` exists so far.')

c.reset()
SKIN, BONE, LIG, TOOL = '#B8865B', '#DCE9F5', '#5DCAA5', '#85B7EB'
BED = 0.62
hip, knee, ankle = Vector((0.18, -0.11, 0.71)), Vector((0.62, -0.11, 0.71)), Vector((1.02, -0.11, 0.70))

# The stand-in patient, sitting on the bed with both legs out; one mesh with a "swelling" shape key at the right knee.
parts = [
    c.box('torso', (0.24, 0.36, 0.5), (0.1, 0, 0.97), SKIN), c.ball('head', (0.06, 0, 1.36), 0.1, SKIN),
    c.rod('thigh_r', hip, knee, 0.075, SKIN), c.ball('knee_r', knee, 0.07, SKIN), c.rod('shin_r', knee, ankle, 0.055, SKIN),
    c.rod('thigh_l', hip + Vector((0, 0.22, 0)), knee + Vector((0, 0.22, 0)), 0.075, SKIN),
    c.rod('shin_l', knee + Vector((0, 0.22, 0)), ankle + Vector((0, 0.22, 0)), 0.055, SKIN),
]
patient = c.join('patient', parts)
patient.shape_key_add(name='Basis')
swelling = patient.shape_key_add(name='swelling')
for i, v in enumerate(patient.data.vertices):
    offset = v.co - knee
    if offset.length < 0.1:
        swelling.data[i].co = knee + offset * (1 + 0.18 * (1 - offset.length / 0.1))

# The inner layer, drawn only inside the scanner lens.
c.rod('inner_femur', hip, knee - Vector((0.02, 0, 0)), 0.016, BONE, {'scan': 'bone'})
c.rod('inner_tibia', knee + Vector((0.02, 0, 0)), ankle, 0.015, BONE, {'scan': 'bone'})
c.rod('inner_fibula', knee + Vector((0.04, -0.025, -0.005)), ankle + Vector((0, -0.02, 0)), 0.007, BONE, {'scan': 'bone'})
c.ball('inner_patella', knee + Vector((0, 0, 0.03)), 0.018, BONE, {'scan': 'bone'})
c.box('inner_pcl', (0.03, 0.006, 0.006), knee + Vector((0, 0.006, -0.01)), LIG, {'scan': 'ok'})
c.box('inner_mcl', (0.06, 0.004, 0.012), knee + Vector((0, 0.035, 0)), LIG, {'scan': 'ok'})
c.box('inner_lcl', (0.06, 0.004, 0.012), knee + Vector((0, -0.035, 0)), LIG, {'scan': 'ok'})
c.rod('inner_menisci', knee - Vector((0.003, 0, 0)), knee + Vector((0.003, 0, 0)), 0.03, LIG, {'scan': 'ok'})
c.rod('inner_acl_a', knee + Vector((-0.016, -0.006, -0.004)), knee + Vector((-0.003, 0, 0.002)), 0.004, '#E24B4A', {'scan': 'hurt'})
c.rod('inner_acl_b', knee + Vector((0.003, 0.002, -0.002)), knee + Vector((0.016, 0.008, 0.006)), 0.004, '#E24B4A', {'scan': 'hurt'})
c.empty('target_acl', knee, {'radius': 0.035})

# Invisible picking regions (the stage hides them) and their spoken names.
for name, a, b, r, label in (('region_thigh', hip, knee - Vector((0.05, 0, 0)), 0.09, 'thigh'),
                             ('region_knee', knee - Vector((0.05, 0, 0)), knee + Vector((0.05, 0, 0)), 0.09, 'knee'),
                             ('region_shin', knee + Vector((0.05, 0, 0)), ankle, 0.07, 'shin'),
                             ('region_foot', ankle, ankle + Vector((0.1, 0, 0.05)), 0.07, 'foot')):
    c.rod(name, a, b, r, None, {'label': label}, vertices=8)
c.box('region_torso', (0.3, 0.42, 0.75), (0.1, 0, 1.08), None, {'label': 'body'})

# Tools and where they land.
for key, size, at in (('ice', (0.15, 0.11, 0.03), knee + Vector((0, 0, 0.09))),
                      ('wrap', (0.12, 0.17, 0.17), knee),
                      ('pillow', (0.3, 0.25, 0.08), Vector((ankle.x - 0.04, ankle.y, BED + 0.04))),
                      ('crutches', (0.06, 0.16, 1.25), Vector((1.65, -0.55, 0.63))),
                      ('heat', (0.15, 0.11, 0.02), knee + Vector((0, 0, 0.09))),
                      ('ball', (0.24, 0.24, 0.24), Vector((0.9, -0.62, 0.12)))):
    c.empty(f'anchor_{key}', at)
    c.box(f'tool_{key}', size, at, TOOL)

# The camera shots.
c.camera('cam_intro', (2.75, -2.05, 1.45), (0.55, 0.05, 0.85), 32)
scan = c.camera('cam_scan', knee + Vector((0, 0, 0.62)), knee, 50)
scan.rotation_quaternion = (1, 0, 0, 0)
c.camera('cam_treat', (knee.x + 0.15, -1.9, 1.2), (knee.x + 0.2, 0, BED + 0.12), 35)
c.camera('cam_file', knee + Vector((0.28, -0.3, 0.22)), knee, 55)

path = os.path.join(c.MODELS, f'{case}.glb')
c.export(path)
spec = c.CONTRACT['cases'][case]
c.finish(path, c.check(path, spec['nodes'], c.CONTRACT['budgets']['case'], spec.get('morphs')))
