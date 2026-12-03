// Game-day ACL (spec section 3.1). Every text is word for word from the spec; a science teacher checks them
// before release. Node names match the GLB contract in tools/blender/barangay_doc/contract.json.

export default {
    key: 'acl',
    number: 3,
    title: 'Game-day ACL',
    patient: {name: 'Migo', age: 16, initials: 'M', portrait: null, complaint: "Landed wrong after a rebound. Knee swollen, can't walk."},
    model: 'models/acl.glb',
    kit: 'X-ray lens',
    steps: [
        {
            type: 'scan', shot: 'cam_scan', target: 'target_acl',
            prompt: 'Drag the scanner over the leg to find the injury',
            label: 'Torn ACL', sublabel: 'Ties femur to tibia',
            found: "Found it: the ACL is torn. It's a tough band inside the knee that ties the thigh bone (femur) to the shin bone (tibia) and stops the knee from sliding."
        },
        {
            type: 'chart', shot: 'cam_scan',
            prompt: 'Which body systems are hurt? Pick all that apply.',
            options: [
                {key: 'skeletal', label: 'Skeletal', group: 'required', text: 'Look again: the ACL is a ligament, and ligaments join bone to bone.'},
                {key: 'muscular', label: 'Muscular', group: 'required', text: 'Look again: the thigh muscles have to work harder to steady a knee without its ACL.'},
                {key: 'respiratory', label: 'Respiratory', group: 'wrong', text: "Breathing and digestion aren't affected by a knee injury. Look again."},
                {key: 'nervous', label: 'Nervous', group: 'allowed', text: 'Nerves carry the pain signal, but the damage is in the skeletal and muscular systems.'},
                {key: 'digestive', label: 'Digestive', group: 'wrong', text: "Breathing and digestion aren't affected by a knee injury. Look again."}
            ],
            correct: 'Right. Bones, ligaments and muscles work as one system. When one part tears, walking fails.'
        },
        {
            type: 'treat', shot: 'cam_treat', target: 'region_knee', targetLabel: 'knee',
            prompt: 'First aid: pick a tool, then tap the knee. Use every safe tool.',
            tools: [
                {key: 'ice', label: 'Ice pack', right: true, text: 'Ice pack: cold narrows the blood vessels, so there is less swelling and pain.'},
                {key: 'wrap', label: 'Compression wrap', right: true, text: 'Compression wrap: gentle pressure stops fluid from pooling in the knee.'},
                {key: 'pillow', label: 'Pillow (raise leg)', right: true, text: 'Raised leg: fluid drains back toward the heart, so the swelling goes down.'},
                {key: 'crutches', label: 'Crutches', right: true, text: 'Crutches: resting the knee stops the bones from sliding and damaging the cartilage.'},
                {key: 'heat', label: 'Heat pad', right: false, text: 'Not yet. Heat widens blood vessels and makes fresh swelling worse. Try something cold.'},
                {key: 'ball', label: 'Keep playing', right: false, text: "Not safe. Without the ACL the knee slips, and the thigh muscles can't hold it steady."}
            ],
            shape: {name: 'swelling', after: ['ice', 'wrap'], value: 0.6}
        }
    ],
    caseFile: {
        parts: [
            {part: 'Femur', structure: 'The long, strong thigh bone', function: "Carries the body's weight down to the knee"},
            {part: 'Tibia', structure: 'The shin bone', function: 'Carries the weight from the knee to the foot'},
            {part: 'ACL', structure: 'A tough band of tissue inside the knee', function: 'Ties the femur to the tibia and stops the knee from sliding'},
            {part: 'Thigh muscles', structure: 'The quadriceps at the front and the hamstrings at the back', function: 'Move the knee and hold it steady'}
        ],
        chain: ['ACL tears', 'Knee slides', "Thigh muscles can't steady it", 'Walking fails'],
        closing: 'Migo is sent to the doctor. Many torn ACLs need surgery and months of physical therapy to make the knee muscles strong again.'
    }
};
