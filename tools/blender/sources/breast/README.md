# Human female breast anatomy

Source of the two mammary glands in the female reproductive layer (`system_model/layers/reproductive-female.glb`),
which `tools/blender/export_female_reproductive.py` places on Z-Anatomy's chest. Z-Anatomy has no breast tissue (only
a body-surface "Mammary region" patch).

| | |
|---|---|
| Title | Human Female Breast Anatomy |
| Author | [Anatomy by Doctor Jana](https://sketchfab.com/docjana) |
| Source | [sketchfab.com/3d-models/human-female-breast-anatomy-e521ddef44924d67a612d41764779505](https://sketchfab.com/3d-models/human-female-breast-anatomy-e521ddef44924d67a612d41764779505) |
| Licence | [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/) |

This work is based on "Human Female Breast Anatomy" by Anatomy by Doctor Jana, licensed under CC BY 4.0.

The download (glTF, 14 MB with textures) is not kept in Git: save it in `system_model/sources/breast/` (ignored by Git)
to export again.

What the layer uses: the glands (`Glands`) and lactiferous ducts (`Ducts`), joined into one part per side, and the
pectoral muscle (`Muscles`) to place them. Left out: the body surface (`Body`).

Changes made by the export: the model has one breast and faces the other way, so it is turned round first. Its
pectoral muscle is fitted onto Z-Anatomy's pectoralis major of each side (iterative closest points with one scale; the
model is mirrored for the side where that fits better), which sizes and turns the glands and ducts. They are then
centred under Z-Anatomy's "Mammary region" body-surface patch, their back pushed out onto the muscle so it rests on
the chest wall, and reduced to about 30% of their triangles. They keep the model's colour and normal textures, scaled down to 1024 and 512 px and saved as JPEG.
