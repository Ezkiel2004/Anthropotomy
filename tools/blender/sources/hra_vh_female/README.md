# NIH Human Reference Atlas, Visible Human Female

Source of female parts in the female layers made by `tools/blender/export_female_layers.py`. Z-Anatomy's body is a
man's.

| | |
|---|---|
| Title | HuBMAP CCF 3D Reference Object Library, Visible Human Female reference organs |
| Authors | Kristen Browne, Heidi Schlehlein, Bruce W. Herr II, Ellen M. Quardokus, Andreas Bueckle, Katy Börner |
| Source | [humanatlas.io/3d-reference-library](https://humanatlas.io/3d-reference-library) |
| Licence | [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/) |

Citation: Browne, K., Schlehlein, H., Herr II, B. W., Quardokus, E., Bueckle, A., Börner, K. HuBMAP CCF 3D Reference
Object Library. https://hubmapconsortium.github.io/ccf/pages/ccf-3d-reference-library.html. The organs are built from
the National Library of Medicine's Visible Human female dataset.

The downloads are not kept in Git. To export again, save them in `system_model/sources/hra_vh_female/` (ignored by
Git), from `https://cdn.humanatlas.io/digital-objects/ref-organ/`:

| File | Path | Size | Used for |
|---|---|---|---|
| `3d-vh-f-pelvis.glb` | `pelvis-female/v1.3/assets/` | 1.6 MB | fitting the NIH organs into the Z-Anatomy pelvis; the shape the female body warp (`female_warp.py`) bends Z-Anatomy's pelvis into |
| `3d-vh-f-urinary-bladder.glb` | `urinary-bladder-female/v1.2/assets/` | 0.8 MB | not used (the female urinary layer takes the MRI model's bladder, which comes joined to its urethra) |
| `3d-vh-f-blood-vasculature.glb` | `blood-vasculature-female/v1.3/assets/` | 17.9 MB | the uterine arteries and veins |

## Pelvis fit test, 2026-11-29: failed, so the pelvis is warped instead

The female exporter (system `skeletal`) fitted the NIH female hip bones, sacrum and coccyx onto Z-Anatomy's male
pelvis (iterative closest points with one scale; median residual 4.1 mm) and keeps them only if every Z-Anatomy part
that touches the male pelvis (195 bones, joints, ligaments, muscles, nerves and vessels within 1 mm of it) lies within
1.5 mm of the female pelvis (95th percentile of its touching vertices) with no more than 2% of it inside. It failed,
so no `skeletal-female.glb` was written and the skeletal layer is the same in both bodies.

| Where the female pelvis misses | 95th percentile gap |
|---|---|
| Femur (left / right), at the hip joint | 7.4 / 6.1 mm |
| Vertebra L5 | 14.3 mm |
| Pubic symphysis | 16.5 mm |
| Sacrospinous and sacrotuberous ligaments | 24 to 26 mm |
| Iliolumbar ligaments | 25 to 26 mm |
| Gluteus maximus, iliococcygeus, coccygeus | 30 to 35 mm |

Up to 37% of some nerves and sacro-iliac ligaments would lie inside the female bones. A woman's pelvis is wider and
shallower than the man's that Z-Anatomy's muscles, ligaments and spine were built around, so swapping only the bones
leaves visible gaps; it would need the surrounding female muscles and ligaments too, which no open model provides.

Since 2026-12-01 the female body uses `tools/blender/female_warp.py` instead: Z-Anatomy's own pelvis is bent into the
NIH pelvis's shape by one smooth warp that every part near it follows, so nothing is left behind. The warped pelvis
measures 253 x 144 x 179 mm (NIH female 256 x 149 x 171, Z-Anatomy male 270 x 151 x 215), and all 206 parts touching it
stay within 1.5 mm.
