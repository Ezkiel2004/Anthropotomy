# Study by section: major parts only (2026-12-02)

## Goal
Study by section showed up to 23 detailed sections per system (every gyrus, every lymph node group). Students need the
major parts only. Each section now lays out a few labelled pieces, and a piece can be a group of parts shown as one
("Carpals" is the 8 wrist bones together, under one label).

## Format (`system_model/layers/clusters.json`)
- A section is `{name, parts}`. A piece in `parts` is a part name, or `{"name": "Carpals", "parts": [...]}` shown as one piece.
- A part name without a side takes one copy (the left), so a pair shows once. A name with a side takes that part, so
  pieces that only make sense whole (cranium, facial bones, teeth, ribs, costal cartilages, hip bones, cerebrum,
  cerebellum, brain ventricles, larynx and nose cartilages, parathyroids) list both sides.
- Tray labels use student terms ("Vas deferens", "Tricuspid valve"); hovering or clicking a part still shows the model's name.

## Code
- `openTray(groups, names)` in `assets/js/model-viewer.js` takes groups of parts, one tray cell per group.
- `pickCluster` in `assets/js/explorer/main.js` resolves each piece to its group of parts.

## Left out of sections, and why
- No 3D part (microscopic, or a fluid): muscle tissue types, capillaries, blood, bronchioles, alveoli, nephron,
  glomerulus, renal tubules, collecting ducts, neurons, dendrites, axons, synapses, islets of Langerhans. These stay in the lesson text.
- Kept in another system's layer: teeth (in Skull, skeletal layer), diaphragm (Breathing muscles, muscular layer),
  pharynx (digestive), larynx cartilages (Joints and cartilage, skeletal layer), male urethra (urinary), hypothalamus (Brain, nervous), thymus
  (Lymphoid organs, lymphatic), pancreas (digestive), ovaries and testes (reproductive). A section only lays out parts from its own system.
- Not in the models: ileum, cecum, scrotum, bulbourethral glands, labia majora, mammary glands, heart septum, renal
  cortex and medulla, uterus fundus/body/cervix, adrenal cortex and medulla.

## Sections
**skeletal**
- Skull: Cranium, Facial bones, Ear bones, Hyoid bone, Teeth
- Vertebral column: Cervical vertebrae, Thoracic vertebrae, Lumbar vertebrae, Sacrum, Coccyx
- Rib cage: Ribs, Costal cartilages, Sternum
- Shoulder girdle: Clavicle, Scapula
- Upper limbs: Humerus, Radius, Ulna, Carpals, Metacarpals, Phalanges
- Pelvic girdle: Hip bones
- Lower limbs: Femur, Patella, Tibia, Fibula, Tarsals, Metatarsals, Phalanges
- Joints and cartilage: Intervertebral discs, Knee menisci, Pubic symphysis, Larynx cartilages, Nose cartilages

**muscular**
- Head and face muscles: Frontalis, Orbicularis oculi, Orbicularis oris, Zygomaticus major, Buccinator, Masseter, Temporalis
- Neck muscles: Sternocleidomastoid, Scalenes, Platysma
- Shoulder muscles: Deltoid, Trapezius, Rotator cuff
- Chest muscles: Pectoralis major, Pectoralis minor, Serratus anterior
- Back muscles: Latissimus dorsi, Rhomboids, Erector spinae
- Abdominal muscles: Rectus abdominis, External oblique, Internal oblique, Transversus abdominis
- Breathing muscles: Diaphragm, External intercostals, Internal intercostals
- Arm muscles: Biceps brachii, Triceps brachii, Brachialis
- Forearm and hand muscles: Forearm flexors, Forearm extensors, Hand muscles
- Hip and gluteal muscles: Gluteus maximus, Gluteus medius, Gluteus minimus, Iliopsoas
- Thigh muscles: Quadriceps, Sartorius, Hamstrings, Adductors
- Leg and foot muscles: Gastrocnemius, Soleus, Tibialis anterior, Fibularis muscles, Achilles tendon, Foot muscles

**circulatory**
- Heart: Right atrium, Left atrium, Right ventricle, Left ventricle, Tricuspid valve, Pulmonary valve, Mitral valve, Aortic valve, Coronary arteries
- Arteries: Aorta, Pulmonary arteries, Carotid arteries, Subclavian arteries, Brachial artery, Radial artery, Renal arteries, Iliac arteries, Femoral arteries
- Veins: Superior vena cava, Inferior vena cava, Pulmonary veins, Jugular veins, Brachiocephalic veins, Subclavian veins, Arm veins, Hepatic portal vein, Renal veins, Iliac veins, Femoral veins, Great saphenous vein

**respiratory**
- Upper airway: Nasal cavity, Epiglottis, Trachea
- Bronchi: Right primary bronchus, Left primary bronchus, Secondary bronchi, Tertiary bronchi
- Lungs: Right lung, Left lung, Pleura

**digestive**
- Mouth: Tongue, Gums, Soft palate, Salivary glands
- Pharynx and esophagus: Pharynx, Esophagus
- Stomach and small intestine: Stomach, Duodenum, Jejunum
- Large intestine: Appendix, Ascending colon, Transverse colon, Descending colon, Sigmoid colon, Rectum, Anal canal
- Accessory digestive organs: Liver, Gallbladder, Pancreas

**urinary**
- Urinary organs: Kidney, Ureter, Urinary bladder, Urethra

**nervous**
- Brain: Cerebrum, Cerebellum, Midbrain, Pons, Medulla oblongata, Thalamus, Hypothalamus, Corpus callosum, Ventricles, Meninges
- Spinal cord and nerves: Spinal cord, Cranial nerves, Spinal nerves, Nerves of the arm, Nerves of the leg, Ganglia
- Sense organs: Eye, Ear

**reproductive**
- Male reproductive organs: Testis, Epididymis, Vas deferens, Ejaculatory duct, Seminal vesicle, Prostate gland, Penis

**reproductive-female**
- Female reproductive organs: Ovary, Fallopian tube, Uterus, Vagina, Vulva

**endocrine**
- Endocrine glands: Pituitary gland, Pineal gland, Thyroid gland, Parathyroid glands, Adrenal gland

**lymphatic**
- Lymphoid organs: Thymus, Spleen, Tonsil
- Lymph nodes: Head and neck nodes, Armpit nodes, Chest nodes, Abdominal nodes, Pelvic nodes, Groin and leg nodes

## Testing
`node --test tests/unit/explorer.test.mjs` checks every entry against the male and the female layer.
`node tests/female-mode.mjs` opens the tray in a real browser.
