// Barangay Doc 3D stage (spec section 4): the clinic and a case's GLB in three.js r128 (the global THREE that the game's
// preload injects), fixed camera shots, the scanner lens (the inner layer drawn only inside a circle, through the stencil
// buffer), picking against invisible region meshes, tool fly-ins and the swelling shape key. It renders only when
// something changed.

const FIELD = 0x0c2a44;
const SCAN = {bone: 0xdce9f5, ok: 0x5dcaa5, hurt: 0xe24b4a};
const INNER_LAYER = 1;

export function createStage(container, {reducedMotion = false} = {}) {
    const THREE = window.THREE;
    const renderer = new THREE.WebGLRenderer({antialias: true, stencil: true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.autoClear = false;
    container.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdfe7ea);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a96a3, 0.85));
    const sun = new THREE.DirectionalLight(0xffffff, 0.9);
    sun.position.set(2, 5, 3);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);

    // The lens: a circle written into the stencil, then the dark field where the stencil is set (an overlay scene in pixels).
    const overlay = new THREE.Scene();
    const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    const stencil = {stencilWrite: true, stencilRef: 1};
    const circle = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({...stencil, colorWrite: false, depthWrite: false,
        stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp}));
    const field = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({...stencil, color: FIELD, depthWrite: false, stencilFunc: THREE.EqualStencilFunc}));
    circle.renderOrder = 0;
    field.renderOrder = 1;
    overlay.add(circle, field);

    const loader = new THREE.GLTFLoader();
    const draco = new THREE.DRACOLoader();
    draco.setDecoderPath('../assets/vendor/three/draco/');
    loader.setDRACOLoader(draco);

    const nodes = {};
    const tweens = [];
    let size = {w: 1, h: 1}, lens = null, shotCam = null, dirty = true, lost = null;
    const raycaster = new THREE.Raycaster();

    function prepare(root) {
        root.traverse(obj => {
            if (obj.name) nodes[obj.name] = obj;
            const kind = obj.userData && obj.userData.scan;
            if (obj.isMesh && kind) {
                obj.material = new THREE.MeshBasicMaterial({...stencil, color: SCAN[kind], stencilFunc: THREE.EqualStencilFunc,
                    ...(kind === 'bone' ? {transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false} : {})});
                obj.layers.set(INNER_LAYER);
            }
            if (obj.name.startsWith('region_')) obj.visible = false;
            if (obj.name.startsWith('tool_')) obj.visible = false;
        });
    }

    function tween(seconds, step) {
        return new Promise(resolve => {
            if (reducedMotion || seconds <= 0) { step(1); dirty = true; resolve(); return; }
            tweens.push({t: 0, seconds, step, resolve});
            dirty = true;
        });
    }
    const ease = k => 1 - Math.pow(1 - k, 3);

    // A glTF camera keeps its horizontal framing on a narrow (portrait) stage by widening the vertical field of view.
    function fovFor(cam) {
        const aspect = cam.aspect || 16 / 9;
        const stageAspect = size.w / size.h;
        if (stageAspect >= aspect) return cam.fov;
        const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * aspect);
        return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / stageAspect));
    }

    function worldPoint(name) {
        const node = nodes[name];
        return node ? node.getWorldPosition(new THREE.Vector3()) : null;
    }

    function toScreen(point) {
        const v = point.clone().project(camera);
        return {x: (v.x + 1) / 2 * size.w, y: (1 - v.y) / 2 * size.h};
    }

    return {
        get idle() { return tweens.length === 0; },
        nodes,

        async load(url) {
            const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
            prepare(gltf.scene);
            scene.add(gltf.scene);
            if (nodes.patient && nodes.patient.morphTargetDictionary) this.setShape('swelling', 1, {instant: true});
            dirty = true;
            return gltf.scene;
        },

        shot(name, {instant = false} = {}) {
            const cam = nodes[name];
            if (!cam) return Promise.resolve();
            shotCam = cam;
            const toPos = cam.getWorldPosition(new THREE.Vector3()), toQuat = cam.getWorldQuaternion(new THREE.Quaternion());
            const fromPos = camera.position.clone(), fromQuat = camera.quaternion.clone(), fromFov = camera.fov, toFov = fovFor(cam);
            return tween(instant ? 0 : 0.6, k => {
                const e = ease(k);
                camera.position.lerpVectors(fromPos, toPos, e);
                camera.quaternion.copy(fromQuat).slerp(toQuat, e);
                camera.fov = fromFov + (toFov - fromFov) * e;
                camera.updateProjectionMatrix();
            });
        },

        setLens(next) { lens = next; dirty = true; },

        targetScreen(name) {
            const point = worldPoint(name);
            if (!point) return null;
            const radius = (nodes[name].userData && nodes[name].userData.radius) || 0.03;
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(radius);
            const a = toScreen(point), b = toScreen(point.clone().add(right));
            return {x: a.x, y: a.y, r: Math.hypot(b.x - a.x, b.y - a.y)};
        },

        regionAt(x, y) {
            const regions = Object.values(nodes).filter(n => n.isMesh && n.name.startsWith('region_'));
            raycaster.setFromCamera({x: x / size.w * 2 - 1, y: 1 - y / size.h * 2}, camera);
            const hit = raycaster.intersectObjects(regions, false)[0];
            return hit ? {name: hit.object.name, label: hit.object.userData.label || hit.object.name.slice(7)} : null;
        },

        flyTool(key, {instant = false} = {}) {
            const tool = nodes[`tool_${key}`], anchor = worldPoint(`anchor_${key}`);
            if (!tool || !anchor) return Promise.resolve();
            const parent = tool.parent.matrixWorld.clone().invert();
            const end = anchor.clone().applyMatrix4(parent);
            const side = new THREE.Vector3(0.6, 0.35, 0).applyQuaternion(camera.quaternion);
            const start = anchor.clone().add(side).applyMatrix4(parent);
            tool.visible = true;
            return tween(instant ? 0 : 0.5, k => tool.position.lerpVectors(start, end, ease(k)));
        },

        rejectTool(key) {
            const tool = nodes[`tool_${key}`], anchor = worldPoint(`anchor_${key}`);
            if (!tool || !anchor) return Promise.resolve();
            const home = anchor.clone().applyMatrix4(tool.parent.matrixWorld.clone().invert());
            tool.visible = true;
            return tween(reducedMotion ? 0 : 0.6, k => {
                tool.position.copy(home).x += Math.sin(k * Math.PI * 6) * 0.02 * (1 - k);
                if (k >= 1) tool.visible = false;
            }).then(() => { tool.visible = false; dirty = true; });
        },

        setShape(name, value, {instant = false} = {}) {
            const mesh = nodes.patient;
            const index = mesh && mesh.morphTargetDictionary ? mesh.morphTargetDictionary[name] : undefined;
            if (index === undefined) return Promise.resolve();
            const from = mesh.morphTargetInfluences[index];
            return tween(instant ? 0 : 0.5, k => { mesh.morphTargetInfluences[index] = from + (value - from) * ease(k); });
        },

        shape(name) {
            const mesh = nodes.patient;
            const index = mesh && mesh.morphTargetDictionary ? mesh.morphTargetDictionary[name] : undefined;
            return index === undefined ? null : mesh.morphTargetInfluences[index];
        },

        glow(names) {
            for (const name of names) if (nodes[name] && nodes[name].material) nodes[name].material.opacity = Math.min(1, (nodes[name].material.opacity || 1) * 2);
            dirty = true;
        },

        update(dt) {
            for (const t of [...tweens]) {
                t.t = Math.min(t.seconds, t.t + dt);
                t.step(t.t / t.seconds);
                if (t.t >= t.seconds) { tweens.splice(tweens.indexOf(t), 1); t.resolve(); }
                dirty = true;
            }
        },

        resize() {
            const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
            if (w === size.w && h === size.h) return;
            size = {w, h};
            renderer.setSize(w, h);
            camera.aspect = w / h;
            if (shotCam) camera.fov = fovFor(shotCam);
            camera.updateProjectionMatrix();
            dirty = true;
        },

        render() {
            if (!dirty || lost) return false;
            dirty = false;
            renderer.clear(true, true, true);
            camera.layers.set(0);
            renderer.render(scene, camera);
            if (lens) {
                flat.left = 0; flat.right = size.w; flat.top = 0; flat.bottom = -size.h;
                flat.updateProjectionMatrix();
                circle.position.set(lens.x, -lens.y, 0);
                circle.scale.setScalar(lens.r);
                field.position.set(size.w / 2, -size.h / 2, 0);
                field.scale.set(size.w, size.h, 1);
                renderer.render(overlay, flat);
                renderer.clearDepth();
                // A colour background makes render() clear the screen (and the stencil) first, which would wipe out the
                // room and the lens, so the inner pass draws with no background.
                const background = scene.background;
                scene.background = null;
                camera.layers.set(INNER_LAYER);
                renderer.render(scene, camera);
                camera.layers.set(0);
                scene.background = background;
            }
            return true;
        },

        forceContextLoss() { renderer.forceContextLoss(); },

        onLost(callback) {
            renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; callback(); });
        },

        dispose() {
            renderer.dispose();
            renderer.domElement.remove();
        },

        get canvas() { return renderer.domElement; },
        get camera() { return camera; },       // for the debug hook
        get renderer() { return renderer; }
    };
}
