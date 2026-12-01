"""Female body warp: one smooth space warp that bends Z-Anatomy's (male) body around the pelvis so its pelvis takes the
shape of the NIH Visible Human female pelvis (CC BY 4.0; credits in tools/blender/sources/hra_vh_female/README.md).

Every part near the pelvis (bones, muscles, vessels, nerves, organs) moves with the same warp, so parts that touch
keep touching. Bones not joined to the pelvis (arms, ribs, knees), the trunk above the third lumbar vertebra and the
legs below mid-thigh stay put (anchors).

The warp is a thin-plate spline (kernel r) fitted in four rounds of nearest points, both ways, between control points
on Z-Anatomy's hip bones, sacrum and coccyx and the NIH pelvis (first fitted onto them with rotation, translation and
one scale). It is built from the exported layer files, so the warped parts match what the explorer shows; it needs no
Z-Anatomy.blend. export_female_addons.py and export_female_reproductive.py load this module.

Smoothing sweep on the layer files, 2026-12-01 (206 parts touch the pelvis):

    lambda   folded parts   joins over 1.5 mm   strongest squeeze   pelvis to female shape (95%)
    0.0005        26              27            folded              2.8 mm
    0.05           0               1            to 10% of volume    4.4 mm
    0.15           0               0 (1.3 mm)   to 28% of volume    6.6 mm   <- used
    0.5            0               0 (1.0 mm)   to 58% of volume    10.4 mm

At 0.15 the pelvis measures 253 x 144 x 179 mm (female 256 x 149 x 171, male 270 x 151 x 215).
"""
import os

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

HERE = os.path.dirname(globals().get("__file__") or "")
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
LAYERS = os.path.join(ROOT, "system_model", "layers")
NIH_PELVIS = os.path.join(ROOT, "system_model", "sources", "hra_vh_female", "3d-vh-f-pelvis.glb")
PELVIS = ("za_hip_bone_l", "za_hip_bone_r", "za_sacrum", "za_coccyx")
LAMBDA = float(globals().get("FEMALE_WARP_LAMBDA") or 0.15)  # smoothing: larger bends more gently, fits less closely
CONTROL_VOXEL = 0.010  # metres between control points on the pelvis
ANCHOR_VOXEL = 0.025  # metres between anchor points
ROUNDS = 4
UPPER_GAP, LOWER_GAP, CLEAR = 0.10, 0.30, 0.08  # bands above and below the pelvis that stay put; region margin
JOINED = 0.02  # metres; a bone this close to the pelvis is joined to it and may move
MOVED = 0.001  # metres; a part that moves less than this anywhere is left as it is (a join with it opens by less)

path = os.path.join(HERE, "export_female_reproductive.py")
female = {"__name__": "female_tools", "__file__": path}
exec(compile(open(path, encoding="utf-8").read(), path, "exec"), female)


def vertices(obj):
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def import_glb(path, collection, shading="NORMALS"):
    """Imports a glTF file into collection and bakes its meshes; returns them in file order. shading "SMOOTH" drops the
    file's normals (they would not follow a warp) and lets Blender compute them from the shape."""
    view_layer = bpy.context.view_layer
    view_layer.active_layer_collection = next(lc for lc in _layer_collections(view_layer.layer_collection) if lc.collection == collection)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path, import_shading=shading)
    view_layer.update()
    meshes = [o for o in collection.all_objects if o not in before and o.type == 'MESH']
    for o in meshes:
        female["bake"](o)
    return meshes


def _layer_collections(lc):
    yield lc
    for child in lc.children:
        yield from _layer_collections(child)


def layer_parts(code, collection, shading="NORMALS"):
    """{part id: object} for the exported layer system_model/layers/<code>.glb."""
    return {o["part_id"]: o for o in import_glb(os.path.join(LAYERS, f"{code}.glb"), collection, shading) if "part_id" in o}


def voxel(points, size):
    _, index = np.unique(np.floor(points / size).astype(np.int64), axis=0, return_index=True)
    return points[np.sort(index)]


def tree_of(objects):
    verts, polys = [], []
    for o in objects:
        base = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        polys += [[base + i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(verts, polys)


def closest(tree, points):
    return np.array([tree.find_nearest(Vector(q))[0][:] for q in points])


def fit(src, dst, lam):
    n = len(src)
    system = np.zeros((n + 4, n + 4))
    # Kernel r is conditionally negative definite, so smoothing subtracts lambda (adding it would drive the system
    # towards singular as lambda grows and make the warp rougher, not smoother).
    system[:n, :n] = np.linalg.norm(src[:, None] - src[None], axis=2) - lam * np.eye(n)
    system[:n, n:] = np.hstack([np.ones((n, 1)), src])
    system[n:, :n] = system[:n, n:].T
    rhs = np.zeros((n + 4, 3))
    rhs[:n] = dst
    solution = np.linalg.solve(system, rhs)
    return {"centres": src, "weights": solution[:n], "affine": solution[n:]}


def apply(model, points, chunk=1500):
    """The warped positions of points (n, 3)."""
    out = np.empty_like(points)
    centres, w, a = model["centres"], model["weights"], model["affine"]
    for i in range(0, len(points), chunk):
        q = points[i:i + chunk]
        out[i:i + chunk] = np.linalg.norm(q[:, None] - centres[None], axis=2) @ w + a[0] + q @ a[1:]
    return out


def volume_change(model, points, h=0.001):
    """The warp's local volume factor at points (Jacobian determinant; 1 = unchanged, 0 or below = folded)."""
    columns = [(apply(model, points + h * e) - apply(model, points - h * e)) / (2 * h) for e in np.eye(3)]
    return np.linalg.det(np.stack(columns, axis=2))


def build(collection, skeletal=None, lam=LAMBDA):
    """The female warp, from the skeletal layer (pass its layer_parts if already imported) and the NIH pelvis.
    Returns (model, report)."""
    skeletal = skeletal or layer_parts("skeletal", collection)
    male_pts = np.vstack([vertices(skeletal[i]) for i in PELVIS])
    nih = [o for o in import_glb(NIH_PELVIS, collection) if "spongy" not in o.name]
    nih_pts = np.vstack([vertices(o) for o in nih])
    similarity, residual = female["fit_pelvis"](nih_pts[::max(1, len(nih_pts) // 20000)], male_pts)
    for o in nih:
        o.data.transform(similarity)
    nih_pts = np.vstack([vertices(o) for o in nih])
    nih_tree = tree_of(nih)
    lo, hi = male_pts.min(0), male_pts.max(0)
    controls = voxel(male_pts, CONTROL_VOXEL)
    # Bones joined to the pelvis (femurs, lower spine, hip joints and ligaments) may move, except beyond the bands above
    # and below it; every other bone (arms, ribs, knees) is held where it is, all of it.
    male_tree = tree_of([skeletal[i] for i in PELVIS])
    held = []
    for i, o in skeletal.items():
        if i in PELVIS:
            continue
        pts = vertices(o)
        joined = any(male_tree.find_nearest(Vector(q), JOINED)[0] is not None for q in pts[::4])
        held.append(pts[(pts[:, 2] > hi[2] + UPPER_GAP) | (pts[:, 2] < lo[2] - LOWER_GAP)] if joined else pts)
    anchors = voxel(np.vstack(held), ANCHOR_VOXEL)
    female_sample = voxel(nih_pts, CONTROL_VOXEL)
    moved = controls
    for _ in range(ROUNDS):
        # Each control goes to its nearest female point and every female point pulls its nearest control, so the
        # warped pelvis lies on the female surface and covers all of it.
        kd = KDTree(len(moved))
        for i, q in enumerate(moved):
            kd.insert(Vector(q), i)
        kd.balance()
        targets, count = closest(nih_tree, moved), np.ones(len(moved))
        for f in female_sample:
            j = kd.find(Vector(f))[1]
            targets[j] += f
            count[j] += 1
        model = fit(np.vstack([controls, anchors]), np.vstack([targets / count[:, None], anchors]), lam)
        moved = apply(model, controls)
    model.update({"lo": lo, "hi": hi, "nih_tree": nih_tree, "nih_points": nih_pts})
    report = {"nih_fit_median_mm": round(residual * 1000, 1), "lambda": lam, "controls": len(controls), "anchors": len(anchors)}
    return model, report


def region(model, points):
    """Which points can move: inside the band between the anchors (a cheap pre-filter before apply)."""
    lo, hi = model["lo"], model["hi"]
    return ((points[:, 2] < hi[2] + UPPER_GAP + 0.05) & (points[:, 2] > lo[2] - LOWER_GAP - 0.05)
            & (points[:, :2] > lo[:2] - CLEAR - 0.05).all(1) & (points[:, :2] < hi[:2] + CLEAR + 0.05).all(1))
