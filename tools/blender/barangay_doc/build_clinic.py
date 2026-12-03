"""Builds the Barangay Doc clinic GLB (and, for now, the menu backdrop and gallery card from it).

    D:/blender.exe -b --factory-startup --python tools/blender/barangay_doc/build_clinic.py -- --placeholder

--placeholder: a simple room (floor, two walls, a bed and a cabinet) as one mesh named "clinic". Writes
assets/games/barangay-doc/models/clinic.glb, backdrop.webp (1920x1080) and card.webp (1280x720); exits 1 if the GLB
breaks contract.json. The final clinic (Task 10 of the slice 1 plan) keeps the node name and the budget.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import common as c  # noqa: E402

if '--placeholder' not in c.args():
    sys.exit('Only `--placeholder` exists so far.')

c.reset()
room = [
    c.box('floor', (7, 6, 0.02), (0.8, 0.4, -0.01), '#D9D2C3'),
    c.box('wall_back', (0.05, 6, 3), (-1.0, 0.4, 1.5), '#DDEEE6'),
    c.box('wall_side', (7, 0.05, 3), (0.8, 2.2, 1.5), '#DDEEE6'),
    c.box('wainscot_back', (0.06, 6, 1.0), (-0.99, 0.4, 0.5), '#9CCFBE'),
    c.box('wainscot_side', (7, 0.06, 1.0), (0.8, 2.19, 0.5), '#9CCFBE'),
    c.box('window', (1.4, 0.06, 1.0), (1.6, 2.18, 1.75), '#CFE8F7'),
    c.box('bed_mattress', (1.95, 0.86, 0.14), (0.55, 0, 0.55), '#2F6F9F'),
    c.box('bed_sheet', (1.6, 0.87, 0.02), (0.72, 0, 0.62), '#F4F1EA'),
    c.box('bed_frame', (2.0, 0.9, 0.42), (0.55, 0, 0.24), '#B9BEC4'),
    c.box('cabinet', (0.5, 0.45, 1.6), (-0.65, 1.85, 0.8), '#F7F7F4'),
]
c.join('clinic', room)
path = os.path.join(c.MODELS, 'clinic.glb')
c.export(path)

# Stills from the same room, until render_stills.py renders the final ones.
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.quality = 82
world = bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = c.lin('#B9C7CF')
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy = 3
sun.rotation_euler = (0.95, 0, 3.5)
scene.collection.objects.link(sun)
scene.camera = c.camera('still', (2.75, -2.05, 1.45), (0.55, 0.05, 0.85), 30)
games = os.path.dirname(c.MODELS)
for name, size in (('backdrop.webp', (1920, 1080)), ('card.webp', (1280, 720))):
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = os.path.join(games, name)
    bpy.ops.render.render(write_still=True)
c.finish(path, c.check(path, c.CONTRACT['clinic']['nodes'], c.CONTRACT['budgets']['clinic']))
