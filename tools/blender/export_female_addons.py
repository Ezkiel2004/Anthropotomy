"""Export the female add-on layers: female versions of the parts that differ by sex, in files beside the male layers
(system_model/layers/<system>-female.glb). In Female mode the explorer loads a system's add-on into that system's
layer and hides the male parts each female part lists in its `replaces` extra, so the male layer files never change.

Sources (credits in tools/blender/sources/<name>/README.md; the downloads live in system_model/sources/, ignored by Git):
- urinary: "Bony Pelvis, Supply, Organs from MRI" (audreybyrd, CC BY), a woman's pelvis from MRI. Its bladder and
  urethra are one mesh; it is fitted into the Z-Anatomy pelvis by the model's own hip bones and sacrum and cut at the
  bladder neck into the female urinary bladder and urethra, so the two meet without a gap.

Run with Z-Anatomy.blend open, in the background (the .blend is never saved):

    D:/blender.exe -b --factory-startup "D:/Capstone_Model_Backup/Z-Anatomy.blend" --python-expr "p=r'C:/xampp/htdocs/Anthropotomy/tools/blender/export_female_addons.py'; g={'__name__':'__main__','__file__':p,'FEMALE_ADDON_SYSTEMS':'urinary'}; exec(compile(open(p,encoding='utf-8').read(),p,'exec'),g)"

Add 'FEMALE_ADDON_INSPECT': True to print the fit and the joins without exporting.

What the script does for each system:
1. imports the sources (and the exported female reproductive layer, whose organs the new parts must not overlap)
   into a temporary collection and bakes every transform into its meshes;
2. fits each source onto the Z-Anatomy pelvis with the iterative closest-point fit of export_female_reproductive.py;
3. builds the female parts, settles them out of the bones and organs around them (the same smooth push the female
   reproductive layer uses) and attaches their ends to the Z-Anatomy parts they meet (attach);
4. checks every join: a gap over JOIN_TOLERANCE, or more than INSIDE_LIMIT of a part inside a neighbouring bone or
   organ, stops the export with an error before anything is written;
5. gives each part the material of the male part it replaces and the usual part extras plus sex "female" and
   replaces [male part ids], exports system_model/layers/<system>-female.glb with the other layers' settings and adds
   its report to manifest.json (with "system" naming the layer it belongs to);
6. deletes everything it imported and restores the selection.
"""
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(globals().get("__file__") or "")
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
SOURCES = os.path.join(ROOT, "system_model", "sources")
MRI = os.path.join(SOURCES, "pelvis_mri", "scene.gltf")
FEMALE_LAYER = os.path.join(ROOT, "system_model", "layers", "reproductive-female.glb")
JOIN_TOLERANCE = 0.0015  # metres; the largest export tolerance in manifest.json
INSIDE_LIMIT = 0.02  # share of a part's vertices allowed inside a neighbouring bone or organ
FIT_POINTS = 20000  # source points used for a fit
SINK = 0.002  # metres; how far a joined end reaches into the part it meets, so no rim shows

# The MRI model's mesh groups (node names in scene.gltf).
MRI_FIT = ("pelvis_11", "sacrum_13")
MRI_BLADDER = "bladder_1"
NECK_WIDTH = 0.014  # metres; below the bladder, the first 1 mm slice narrower than this is the bladder neck

# Descriptions in the style of the Z-Anatomy definitions the other parts carry.
FEMALE_TEXT = {
    "fem_urethra": "The female urethra is a short tube, about 4 cm long, that carries urine from the urinary bladder "
                   "to the external urethral orifice in the vestibule, between the clitoris and the opening of the vagina.",
    "fem_urinary_bladder": "The urinary bladder is a hollow muscular organ that stores urine from the kidneys before "
                           "urination. In females it lies in front of the vagina and below the uterus.",
}


def load_module(name, label):
    path = os.path.join(HERE, name)
    module = {"__name__": label, "__file__": path}
    exec(compile(open(path, encoding="utf-8").read(), path, "exec"), module)
    return module


tools = load_module("export_layers.py", "export_layers_tools")
female = load_module("export_female_reproductive.py", "female_tools")


def import_source(path, collection, view_layer):
    """Imports a glTF file into collection and bakes its meshes. Returns {mesh object: name of its source group}."""
    before = set(collection.all_objects)
    view_layer.active_layer_collection = view_layer.layer_collection.children[collection.name]
    bpy.ops.import_scene.gltf(filepath=path)
    view_layer.update()
    meshes = [o for o in collection.all_objects if o not in before and o.type == 'MESH']
    groups = {o: (o.parent.name if o.parent else "") for o in meshes}
    for o in meshes:
        female["bake"](o)
    return groups


def vertices(obj):
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def set_vertices(obj, points):
    obj.data.vertices.foreach_set("co", points.ravel())
    obj.data.update()


def fit_into_pelvis(fit_meshes, moved_meshes):
    """Fits fit_meshes onto the Z-Anatomy pelvis and moves moved_meshes the same way. Returns the fit residual (m)."""
    source = np.vstack([vertices(o) for o in fit_meshes])
    source = source[::max(1, len(source) // FIT_POINTS)]
    target = np.vstack([female["mesh_points"](bpy.data.objects[n]) for n in female["FIT_TARGET"]])
    fit, residual = female["fit_pelvis"](source, target)
    for o in moved_meshes:
        o.data.transform(fit)
    return residual


def join_meshes(objects, name, collection):
    """One object holding every object's geometry, with the seams between them welded."""
    bm = bmesh.new()
    for o in objects:
        bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=female["SEAM_WELD"])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


def attach(points, index, target, radius):
    """Moves points[index] onto target and every point within radius of it by the same offset, fading as
    (1 - d / radius) ** 2, so the end bends smoothly onto the part it meets."""
    offset = np.asarray(target, dtype=float) - points[index]
    weight = np.clip(1 - np.linalg.norm(points - points[index], axis=1) / radius, 0, None) ** 2
    return points + weight[:, None] * offset


def solid(obj):
    """(BVH tree, bounds) of obj's world surface, the obstacle form export_female_reproductive.py uses."""
    pts = female["mesh_points"](obj)
    return female["evaluated_tree"](obj), (pts.min(0), pts.max(0))


def gap(tree, point):
    """Distance from point to the surface in tree; 0 when the point is inside the solid."""
    point = Vector(point)
    return 0.0 if female["is_inside"](tree, point) else tree.find_nearest(point)[3]


def tag_female(obj, pid, code, name, replaces):
    tools["tag_part"](obj, pid, code, name, FEMALE_TEXT.get(pid, ""), [pid])
    obj["sex"] = "female"
    obj["replaces"] = list(replaces)


def material_of(name):
    return bpy.data.objects[name].material_slots[0].material


def bladder_neck(points):
    """Height of the bladder neck: going down from the bladder's widest 1 mm slice, the first narrower than NECK_WIDTH."""
    z = points[:, 2]
    levels = np.arange(z.min(), z.max(), 0.001)
    widths = []
    for low in levels:
        slab = points[(z >= low) & (z < low + 0.001)]
        widths.append(np.ptp(slab[:, :2], axis=0).max() if len(slab) > 2 else 0.0)
    widest = int(np.argmax(widths))
    for i in range(widest, -1, -1):
        if 0 < widths[i] < NECK_WIDTH:
            return levels[i] + 0.001, list(zip(levels.round(4).tolist(), np.round(widths, 4).tolist()))
    raise RuntimeError("No bladder neck found: no slice below the widest is narrower than NECK_WIDTH.")


def build_urinary(collection, view_layer, inspect):
    groups = import_source(MRI, collection, view_layer)
    organs = import_source(FEMALE_LAYER, collection, view_layer)
    by_group = lambda prefix: [o for o, g in groups.items() if g.startswith(prefix)]
    residual = fit_into_pelvis([o for p in MRI_FIT for o in by_group(p)], list(groups))
    source = join_meshes(by_group(MRI_BLADDER), "MRI bladder and urethra", collection)
    neck, widths = bladder_neck(vertices(source))
    plane = (Vector((0, 0, neck)), Vector((0, 0, 1)))
    bladder = female["cut_part"](source, "fem_urinary_bladder", plane, True, collection)
    urethra = female["cut_part"](source, "fem_urethra", plane, False, collection)
    parts = [bladder, urethra]

    named = lambda label: next(o for o in organs if o.name.startswith(label))
    vulva = named("Labia minora")
    obstacles = {"Hip bone.l": "medial", "Hip bone.r": "medial", "Pubic symphysis": (0, 1, 0)}
    solids = {n: solid(bpy.data.objects[n]) + (d,) for n, d in obstacles.items()}
    for label in ("Vagina", "Uterus"):
        solids[label] = solid(named(label)) + ((0, -1, 0),)

    # One point set, so the cut seam moves as one: settle and attach are functions of position.
    counts = [len(o.data.vertices) for o in parts]
    points = np.vstack([vertices(o) for o in parts])
    start = points.copy()
    points = female["settle"](points, solids)
    bladder_tree = lambda: female["evaluated_tree"](bladder)
    split = lambda pts: np.split(pts, np.cumsum(counts)[:-1])
    set_vertices(bladder, split(points)[0])
    tree = bladder_tree()
    centre = split(points)[0].mean(0)
    ureter_gaps = {}
    for side in ("l", "r"):
        end = female["mesh_points"](bpy.data.objects[f"Ureter.{side}"])
        end = end[np.argmin(end[:, 2])]
        if gap(tree, end) > 0:
            nearest = int(np.argmin(np.linalg.norm(points[:counts[0]] - end, axis=1)))
            reach = end + SINK * (end - centre) / np.linalg.norm(end - centre)
            points = attach(points, nearest, reach, 0.020)
            set_vertices(bladder, split(points)[0])
            tree = bladder_tree()
        ureter_gaps[side] = round(gap(tree, end) * 1000, 2)
    urethra_points = split(points)[1]
    lowest = counts[0] + int(np.argmin(urethra_points[:, 2]))
    vulva_tree = female["evaluated_tree"](vulva)
    opening = vulva_tree.find_nearest(Vector(points[lowest]))[0]
    length = np.ptp(urethra_points, axis=0).max()
    points = attach(points, lowest, np.array(opening), 0.6 * length)
    for o, pts in zip(parts, split(points)):
        set_vertices(o, pts)

    tree = bladder_tree()
    report = {
        "fit_median_mm": round(residual * 1000, 1),
        "neck_height_m": round(float(neck), 4),
        "settle_max_mm": round(float(np.linalg.norm(points - start, axis=1).max()) * 1000, 1),
        "gaps_mm": {"ureter_l": ureter_gaps["l"], "ureter_r": ureter_gaps["r"],
                    "urethra_to_vulva": round(gap(vulva_tree, points[lowest]) * 1000, 2)},
        "inside": {n: round(female["inside_share"](points[::3], s[:2]), 3) for n, s in solids.items()},
    }
    if inspect:
        print("[female] bladder slice widths (z, width):", widths)
    for o, (pid, name, replaces, material) in zip(parts, (
            ("fem_urinary_bladder", "Urinary bladder", ["za_urinary_bladder"], "Urinary bladder"),
            ("fem_urethra", "Urethra", ["za_urethra"], "Urethra"))):
        o.data.materials.append(material_of(material))
        tag_female(o, pid, "urinary", name, replaces)
    return parts, report


BUILDERS = {"urinary": build_urinary}


def check(report):
    problems = [f"{name} gap {mm} mm" for name, mm in report["gaps_mm"].items() if mm > JOIN_TOLERANCE * 1000]
    problems += [f"{share:.1%} inside {name}" for name, share in report["inside"].items() if share > INSIDE_LIMIT]
    return problems


def export(code, out_dir, inspect=False):
    wm = bpy.context.window_manager
    window = wm.windows[0] if wm.windows else None
    scene = window.scene if window else bpy.context.scene
    view_layer = window.view_layer if window else bpy.context.view_layer
    kinds = ("objects", "meshes", "materials", "images", "textures")
    before = {k: set(getattr(bpy.data, k).keys()) for k in kinds}
    previous_selected = {o.name for o in scene.objects if o.select_get(view_layer=view_layer)}
    previous_active = view_layer.objects.active
    previous_collection = view_layer.active_layer_collection
    temp_col = bpy.data.collections.new(f"Female {code} export (temporary)")
    scene.collection.children.link(temp_col)
    name = f"{code}-female"
    path = os.path.join(out_dir, f"{name}.glb")
    try:
        parts, report = BUILDERS[code](temp_col, view_layer, inspect)
        problems = check(report)
        print(f"[female] {name}: {report}")
        if inspect:
            return report
        if problems:
            raise RuntimeError(f"{name} not exported: {'; '.join(problems)}")
        source_tris = tools["export_temps"](parts, path, window, view_layer, reduce=True, textured=False)
        report.update({"file": f"{name}.glb", "system": code, "parts": len(parts), "source_triangles": source_tris,
                       "triangles": tools["glb_triangles"](path), "bytes": os.path.getsize(path),
                       "described": sum(1 for o in parts if o["description"])})
    finally:
        after = {k: set(getattr(bpy.data, k).keys()) for k in kinds}
        for kind in ("objects", "meshes", "materials", "textures", "images"):
            collection = getattr(bpy.data, kind)
            for n in after[kind] - before[kind]:
                if collection.get(n) is not None:
                    collection.remove(collection[n])
        view_layer.active_layer_collection = previous_collection
        bpy.data.collections.remove(temp_col)
        for o in scene.objects:
            o.select_set(o.name in previous_selected, view_layer=view_layer)
        view_layer.objects.active = previous_active
    tools["write_manifest"](out_dir, {name: report})
    print(f"[layers] {name}: {report['parts']} parts, {report['triangles']:,} triangles, {report['bytes'] / 1024:.0f} KB")
    return report


if __name__ == "__main__":
    out = globals().get("LAYER_EXPORT_DIR") or os.path.join(ROOT, "system_model", "layers")
    codes = [c.strip() for c in globals().get("FEMALE_ADDON_SYSTEMS", "urinary").split(",") if c.strip()]
    FEMALE_ADDON_REPORT = {c: export(c, out, bool(globals().get("FEMALE_ADDON_INSPECT"))) for c in codes}
