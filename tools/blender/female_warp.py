"""Female body warp: one smooth space warp that bends Z-Anatomy's (male) body into a woman's shape.

Two shapes guide it, both fitted onto Z-Anatomy first:
- the outer surface of Z-Anatomy's muscles goes onto "Female Body Muscular System - Anatomy Study" by Ruslan Gadzhiev
  (Sketchfab, CC BY 4.0; credits in tools/blender/sources/female_muscles/README.md), scaled to Z-Anatomy's height;
- Z-Anatomy's hip bones, sacrum and coccyx go onto the NIH Visible Human female pelvis (CC BY 4.0; credits in
  tools/blender/sources/hra_vh_female/README.md).

Every part (bones, muscles, vessels, nerves, organs) moves with the same warp, so parts that touch keep touching. The
head is held where it is (its bones are anchors), and the hands, feet and the model's breasts guide nothing: they follow
the arms and legs (LEFT_OUT, BREAST_GAP).

The warp is a thin-plate spline (kernel r) fitted in rounds of nearest points, both ways, between control points on the
two Z-Anatomy surfaces and the two female ones. It is built from the exported layer files, so the warped parts match
what the explorer shows; it needs no Z-Anatomy.blend. export_female_layers.py and export_female_reproductive.py load
this module.

Checked on the layer files, 2026-12-01 (2,861 parts; the 206 parts that touch the pelvis should stay within 1.5 mm):

    surface lambda   folded parts   joins over 1.5 mm   strongest squeeze      body surface off the female (median, 95%)
    0.15                  0            1 (1.51 mm)      to 12% of volume       2.4 mm, 11.4 mm
    0.5                   0            0 (1.45 mm)      to 30% (groin)         2.7 mm, 13.7 mm   <- used

The pelvis then measures 257 x 137 x 180 mm (NIH female 256 x 149 x 171, Z-Anatomy male 270 x 151 x 215).
"""
import os
import re

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

HERE = os.path.dirname(globals().get("__file__") or "")
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
LAYERS = os.path.join(ROOT, "system_model", "layers")
NIH_PELVIS = os.path.join(ROOT, "system_model", "sources", "hra_vh_female", "3d-vh-f-pelvis.glb")
FEMALE_BODY = os.path.join(ROOT, "system_model", "sources", "female_muscles", "female_body_muscular_system.glb")
PELVIS = ("za_hip_bone_l", "za_hip_bone_r", "za_sacrum", "za_coccyx")
# Smoothing (larger bends more gently and fits less closely): the pelvis and anchors, and the body surface.
LAMBDA = float(globals().get("FEMALE_WARP_LAMBDA") or 0.15)
SURFACE_LAMBDA = float(globals().get("FEMALE_WARP_SURFACE_LAMBDA") or 0.5)
CONTROL_VOXEL = 0.010  # metres between control points on the pelvis
SURFACE_VOXEL = 0.025  # metres between control points on the body surface
ANCHOR_VOXEL = 0.025  # metres between anchor points
SHELL_STEP = 0.005  # metres between the muscle points tested for the outer surface
DIRECTIONS = [Vector(d).normalized() for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1),
                                               (1, 1, 0), (1, -1, 0), (-1, 1, 0), (-1, -1, 0))]
ROUNDS = 4
# Regions that guide nothing, by the Z-Anatomy bone nearest to a point: the head is held as it is (its bones are
# anchors); the hands and feet follow the arms and legs (FOLLOW), as the two models hold their fingers and toes
# differently.
LEFT_OUT = {
    "head": re.compile(r"frontal|parietal|occipital|temporal_bone|sphenoid|ethmoid|maxilla|mandible|zygomatic|nasal|lacrimal|"
                       r"palatine|vomer|concha|incus|malleus|stapes|incisor|canine|molar|premolar|sinus_of|alar_cartilage"),
    "hand": re.compile(r"of_hand|metacarpal|scaphoid_bone|lunate_bone|triquetrum_bone|pisiform_bone|trapezi|capitate_bone|hamate_bone"),
    "foot": re.compile(r"of_foot|metatarsal|talus|calcaneus|navicular_bone|cuboid_bone|cuneiform_bone"),
}
# A hand or foot moves as the far end of its forearm or shin bones does, so those bones stay straight.
FOLLOW = {"hand": ("radius", "ulna"), "foot": ("tibia", "fibula")}
END = 0.02  # metres; how far up from its lowest point a forearm or shin bone counts as its far end
BREAST_GAP = 0.012  # metres; the model's surface this far in front of Z-Anatomy's chest muscles is breast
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
    system[:n, :n] = np.linalg.norm(src[:, None] - src[None], axis=2) - np.diag(np.broadcast_to(lam, n))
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


def kd_tree(points):
    kd = KDTree(len(points))
    for i, q in enumerate(points):
        kd.insert(Vector(q), i)
    kd.balance()
    return kd


def labeller(skeletal):
    """A function giving each point the region of the Z-Anatomy bone nearest to it: 0 body, then one per LEFT_OUT."""
    points, labels = [], []
    for pid, o in skeletal.items():
        name = pid.removeprefix("za_")
        label = next((i for i, pattern in enumerate(LEFT_OUT.values(), 1) if pattern.search(name)), 0)
        pts = voxel(vertices(o), 0.01)
        points.append(pts)
        labels.append(np.full(len(pts), label))
    kd = kd_tree(np.vstack(points))
    labels = np.concatenate(labels)
    return lambda pts: np.array([labels[kd.find(Vector(q))[1]] for q in pts], dtype=int)


def outer_shell(objects):
    """Points on the outside of objects: a ray from them escapes in at least one of DIRECTIONS."""
    tree = tree_of(objects)
    pts = voxel(np.vstack([vertices(o) for o in objects]), SHELL_STEP)
    return np.array([q for q in pts if any(tree.ray_cast(Vector(q) + 0.003 * d, d)[0] is None for d in DIRECTIONS)])


def female_body(collection, shell):
    """The female muscle model, scaled to the height of shell (Z-Anatomy's muscles) with its feet on the same floor,
    then moved sideways and front to back onto it (nearest points, median shift). Returns (meshes, scale)."""
    meshes = import_glb(FEMALE_BODY, collection)
    pts = np.vstack([vertices(o) for o in meshes])
    lo, hi, slo, shi = pts.min(0), pts.max(0), shell.min(0), shell.max(0)
    scale = (shi[2] - slo[2]) / (hi[2] - lo[2])
    shift = np.array([*((slo[:2] + shi[:2]) - scale * (lo[:2] + hi[:2])) / 2, slo[2] - scale * lo[2]])
    kd, sample = kd_tree(shell), voxel(pts * scale + shift, 0.02)
    for _ in range(10):
        d = np.array([kd.find(Vector(q))[0][:] for q in sample]) - sample
        near = np.linalg.norm(d, axis=1) < 0.03
        step = np.array([*np.median(d[near][:, :2], axis=0), 0.0])
        sample += step
        shift += step
    for o in meshes:
        o.data.transform(Matrix.Translation(Vector(shift)) @ Matrix.Scale(scale, 4))
    return meshes, scale


def build(collection, skeletal=None, lam=LAMBDA, surface_lam=SURFACE_LAMBDA):
    """The female warp, from the skeletal and muscular layers (pass skeletal's layer_parts if already imported), the
    female muscle model and the NIH pelvis. Returns (model, report)."""
    skeletal = skeletal or layer_parts("skeletal", collection)
    muscular = layer_parts("muscular", collection)
    label = labeller(skeletal)
    shell = voxel(outer_shell(list(muscular.values())), SURFACE_VOXEL)
    body, scale = female_body(collection, shell)
    shell = shell[label(shell) == 0]
    body_pts = np.vstack([vertices(o) for o in body])
    body_label = label(body_pts)
    # The model's breasts stand in front of the chest, clear of Z-Anatomy's chest muscles: they guide nothing.
    chest = np.vstack([vertices(skeletal[i]) for i in ("za_manubrium_of_sternum", "za_body_of_sternum", "za_xiphoid_process")])
    shell_kd = kd_tree(shell)
    in_box = ((body_pts[:, 2] > chest[:, 2].min() - 0.06) & (body_pts[:, 2] < chest[:, 2].max())
              & (np.abs(body_pts[:, 0]) < 0.2) & (body_pts[:, 1] < chest[:, 1].mean()))
    gap = np.zeros(len(body_pts))
    gap[in_box] = [shell_kd.find(Vector(q))[2] for q in body_pts[in_box]]
    body_label[gap > BREAST_GAP] = len(LEFT_OUT) + 1
    body_tree, body_kd = tree_of(body), kd_tree(body_pts)
    body_sample = voxel(body_pts[body_label == 0], SURFACE_VOXEL)

    pelvis_pts = np.vstack([vertices(skeletal[i]) for i in PELVIS])
    nih = [o for o in import_glb(NIH_PELVIS, collection) if "spongy" not in o.name]
    nih_pts = np.vstack([vertices(o) for o in nih])
    similarity, residual = female["fit_pelvis"](nih_pts[::max(1, len(nih_pts) // 20000)], pelvis_pts)
    for o in nih:
        o.data.transform(similarity)
    nih_pts = np.vstack([vertices(o) for o in nih])
    nih_tree = tree_of(nih)
    pelvis, nih_sample = voxel(pelvis_pts, CONTROL_VOXEL), voxel(nih_pts, CONTROL_VOXEL)
    anchors = voxel(np.vstack([vertices(o) for i, o in skeletal.items() if LEFT_OUT["head"].search(i.removeprefix("za_"))]), ANCHOR_VOXEL)
    followers = []  # (hand or foot points, the far ends of the bones they follow)
    for side in "lr":
        for region, bones in FOLLOW.items():
            pts = np.vstack([vertices(o) for i, o in skeletal.items() if i.endswith("_" + side) and LEFT_OUT[region].search(i.removeprefix("za_"))])
            ends = np.vstack([vertices(skeletal[f"za_{b}_{side}"]) for b in bones])
            followers.append((voxel(pts, ANCHOR_VOXEL), ends[ends[:, 2] < ends[:, 2].min() + END]))

    def pulled(controls, moved, tree, sample, usable):
        """Each usable control goes to its nearest female point and every female point pulls its nearest usable
        control, so the warped surface lies on the female one and covers all of it."""
        targets, count = closest(tree, moved), np.ones(len(moved))
        ok = usable(targets)
        kd, index = kd_tree(moved[ok]), np.nonzero(ok)[0]
        for f in sample:
            j = index[kd.find(Vector(f))[1]]
            targets[j] += f
            count[j] += 1
        return controls[ok], (targets / count[:, None])[ok]

    on_body = lambda targets: np.array([body_label[body_kd.find(Vector(q))[1]] == 0 for q in targets])
    everywhere = lambda targets: np.ones(len(targets), bool)
    model = None
    for _ in range(ROUNDS):
        s_src, s_dst = pulled(shell, shell if model is None else apply(model, shell), body_tree, body_sample, on_body)
        p_src, p_dst = pulled(pelvis, pelvis if model is None else apply(model, pelvis), nih_tree, nih_sample, everywhere)
        f_src = np.vstack([pts for pts, _ in followers])
        f_dst = np.vstack([pts + (0 if model is None else (apply(model, ends) - ends).mean(0)) for pts, ends in followers])
        smoothing = np.concatenate([np.full(len(s_src), surface_lam), np.full(len(p_src) + len(anchors) + len(f_src), lam)])
        model = fit(np.vstack([s_src, p_src, anchors, f_src]), np.vstack([s_dst, p_dst, anchors, f_dst]), smoothing)
    off = np.array([body_tree.find_nearest(Vector(q))[3] for q in apply(model, s_src)])
    model.update({"body_tree": body_tree, "body_points": body_pts, "body_label": body_label, "nih_tree": nih_tree, "nih_points": nih_pts})
    report = {"nih_fit_median_mm": round(residual * 1000, 1), "female_scale": round(float(scale), 5), "lambda": lam,
              "surface_lambda": surface_lam, "surface_controls": len(s_src), "pelvis_controls": len(p_src), "anchors": len(anchors), "followers": len(f_src),
              "surface_fit_mm": {"median": round(float(np.median(off)) * 1000, 1), "p95": round(float(np.percentile(off, 95)) * 1000, 1)}}
    return model, report
