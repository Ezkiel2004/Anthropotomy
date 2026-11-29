# NIH Human Reference Atlas, Visible Human Female

Source of female parts in the add-on layers made by `tools/blender/export_female_addons.py`. Z-Anatomy's body is a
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
| `3d-vh-f-pelvis.glb` | `pelvis-female/v1.3/assets/` | 1.6 MB | fitting the NIH organs into the Z-Anatomy pelvis; the female pelvis |
| `3d-vh-f-urinary-bladder.glb` | `urinary-bladder-female/v1.2/assets/` | 0.8 MB | not used (the urinary add-on takes the MRI model's bladder, which comes joined to its urethra) |
| `3d-vh-f-blood-vasculature.glb` | `blood-vasculature-female/v1.3/assets/` | 17.9 MB | the uterine arteries and veins |
