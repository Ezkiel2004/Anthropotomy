# Bony pelvis and organs from MRI

Source of the female urinary bladder and urethra in the female urinary layer (`system_model/layers/urinary-female.glb`),
which `tools/blender/export_female_layers.py` fits into the Z-Anatomy pelvis. Z-Anatomy's bladder and urethra are a
man's.

| | |
|---|---|
| Title | Bony Pelvis, Supply, Organs from MRI |
| Author | [audreybyrd](https://sketchfab.com/audreybyrd) |
| Source | [sketchfab.com/3d-models/bony-pelvis-supply-organs-from-mri-8c12064abe744fc7b13fe9aded2d4b02](https://sketchfab.com/3d-models/bony-pelvis-supply-organs-from-mri-8c12064abe744fc7b13fe9aded2d4b02) |
| Licence | [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/) |

This work is based on "Bony Pelvis, Supply, Organs from MRI" by audreybyrd, licensed under CC BY 4.0.

The download (glTF, 113 MB) is not kept in Git: save it in `system_model/sources/pelvis_mri/` (ignored by Git) to
export again.

What the female layer uses: the bladder-with-urethra mesh (`bladder_1`), and the model's hip bones and sacrum (`pelvis_11`,
`sacrum_13`) to fit it. Left out: everything else (bones, cartilage, vessels, nerves, uterus, ovaries, rectum, vulva).

Changes made by the export: the mesh is fitted into the Z-Anatomy pelvis by the model's own pelvis (iterative closest
points with one scale) and cut at the bladder neck into the urinary bladder and the urethra. Both are pushed clear of
the hip bones, the pubic symphysis and the female reproductive organs, the bladder is bent onto the ends of the
Z-Anatomy ureters, the urethra's lower end onto the vulva, and both are reduced to about 30% of their triangles.
