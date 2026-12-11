import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { DepthPreview } from "./DepthPreview";
import { focusRegion, INCH_TO_METERS, SCENE_REACH_METERS, updatePhotographyCamera, type SceneSettings } from "./sceneModel";

const EDITOR_LAYER = 1;
type View = { renderer: THREE.WebGLRenderer; camera: THREE.PerspectiveCamera; controls?: OrbitControls; depth?: DepthPreview; draw: () => void };

/** One world and photography camera, shared by both viewports. World units are meters. */
export class PhotographyScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera();
  readonly subject = new THREE.Group();
  private environment = new THREE.Group();
  private rig = new THREE.Group();
  private tripod = new THREE.Group();
  private guides = new THREE.Group();
  private planes: THREE.Mesh[] = [];
  private frustum: THREE.LineSegments;
  private views = new Set<View>();
  private geometries = new Set<THREE.BufferGeometry>();
  private materials = new Map<string, THREE.MeshStandardMaterial>();
  private sphere: THREE.SphereGeometry;
  private box: THREE.BoxGeometry;
  private cylinder: THREE.CylinderGeometry;
  private settings!: SceneSettings;
  private currentSubject = "";
  private ground: THREE.Mesh;

  constructor() {
    this.sphere = this.geometry(new THREE.SphereGeometry(1, 12, 8));
    this.box = this.geometry(new THREE.BoxGeometry(1, 1, 1));
    this.cylinder = this.geometry(new THREE.CylinderGeometry(1, 1, 1, 10));
    this.scene.add(new THREE.HemisphereLight("#e8efff", "#6c6353", 2));
    const light = new THREE.DirectionalLight("#fff3db", 3);
    light.position.set(-4, 9, 3);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    Object.assign(light.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, far: 35 });
    light.shadow.bias = -0.001;
    this.scene.add(light, this.subject, this.environment, this.rig, this.tripod, this.guides);
    this.ground = this.mesh(this.scene, this.box, "ground", "#7d9a5b", [0, -0.07, -25], [160, 0.1, 160]);
    this.ground.castShadow = false;
    this.mesh(this.rig, this.box, "camera", "#263244", [0, 0, 0.1], [0.32, 0.22, 0.16]);
    const lens = this.mesh(this.rig, this.cylinder, "lens", "#566a85", [0, 0, -0.04], [0.075, 0.2, 0.075]);
    lens.rotation.x = Math.PI / 2;
    this.mesh(this.rig, this.box, "camera", "#263244", [0, 0.14, 0.1], [0.14, 0.07, 0.12]);
    for (let i = 0; i < 3; i++) this.mesh(this.tripod, this.cylinder, "tripod", "#536277", [0, 0, 0], [0.015, 1, 0.015]);
    for (const color of ["#48bb78", "#4299e1", "#ed8936"]) {
      const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.16, depthWrite: false });
      const plane = new THREE.Mesh(this.geometry(new THREE.PlaneGeometry(1, 1)), material);
      const border = new THREE.LineSegments(this.geometry(new THREE.EdgesGeometry(plane.geometry)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 }));
      plane.add(border);
      this.guides.add(plane);
      this.planes.push(plane);
    }
    const frustumGeometry = this.geometry(new THREE.BufferGeometry());
    frustumGeometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(48), 3));
    this.frustum = new THREE.LineSegments(frustumGeometry, new THREE.LineBasicMaterial({ color: "#a0aec0", transparent: true, opacity: 0.5 }));
    this.guides.add(this.frustum);
    [this.rig, this.tripod, this.guides].forEach(group => group.traverse(object => { object.layers.set(EDITOR_LAYER); }));

    for (let i = -4; i <= 4; i++) {
      this.mesh(this.environment, this.cylinder, "trunk", "#5b4632", [i * 2.1, 1.3, -4.57], [0.13, 2.6, 0.13]);
      this.mesh(this.environment, this.sphere, `tree${Math.abs(i) % 3}`, "#4c7d45", [i * 2.1, 3, -4.57], [0.9, 1.7, 0.9]);
    }
    for (let i = -10; i <= 10; i++) {
      const bulb = this.mesh(this.environment, this.sphere, "bulb", "#ffe2a8", [i * 0.4, 2.4 - 0.25 * Math.cos(i * 0.3), -2.03], [0.035, 0.035, 0.035]);
      bulb.castShadow = false;
    }
    const wirePoints = Array.from({ length: 21 }, (_, i) => new THREE.Vector3((i - 10) * 0.4, 2.4 - 0.25 * Math.cos((i - 10) * 0.3), -2.03));
    this.environment.add(new THREE.Line(this.geometry(new THREE.BufferGeometry().setFromPoints(wirePoints)), new THREE.LineBasicMaterial({ color: "#554d45" })));
    this.mesh(this.scene, this.sphere, "hills", "#8aa3a8", [0, 0, -65], [70, 8, 8]);
  }

  private geometry<T extends THREE.BufferGeometry>(geometry: T): T { this.geometries.add(geometry); return geometry; }

  private mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, key: string, color: string, position: [number, number, number], scale: [number, number, number]) {
    let material = this.materials.get(key);
    if (!material) { material = new THREE.MeshStandardMaterial({ color, roughness: 0.85 }); this.materials.set(key, material); }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position); mesh.scale.set(...scale);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private buildSubject(name: string) {
    this.subject.clear(); // Shared geometries and materials are retained until scene disposal.
    const part = (geometry: THREE.BufferGeometry, p: [number, number, number], s: [number, number, number], key = "subject") =>
      this.mesh(this.subject, geometry, key, key === "skin" ? "#d1a584" : "#38475f", p, s);
    // Unit-height models scaled to the existing subject catalog's heights.
    if (name.includes("Dog")) {
      part(this.sphere, [0, 0.55, 0], [0.23, 0.26, 0.4]);
      part(this.sphere, [0, 0.83, 0.33], [0.22, 0.17, 0.21]);
      part(this.box, [0, 0.77, 0.52], [0.22, 0.15, 0.25], "skin");
      for (const x of [-0.17, 0.17]) {
        for (const z of [-0.25, 0.25]) part(this.cylinder, [x, 0.22, z], [0.06, 0.44, 0.06]);
        part(this.sphere, [x, 0.9, 0.27], [0.07, 0.1, 0.12]);
      }
      const tail = part(this.cylinder, [0, 0.69, -0.48], [0.04, 0.3, 0.04]); tail.rotation.x = -0.6;
    } else {
      const seated = name === "Human At Desk";
      part(this.sphere, [0, 0.91, 0], [0.08, 0.09, 0.08], "skin");
      part(this.cylinder, [0, 0.67, 0], [0.115, 0.3, 0.08]);
      for (const x of [-0.065, 0.065]) {
        part(this.cylinder, [x, 0.26, seated ? 0.1 : 0], [0.045, 0.5, 0.045]);
        part(this.box, [x, 0.025, 0.04], [0.09, 0.05, 0.17]);
        part(this.cylinder, [x * 2.25, 0.64, seated ? 0.09 : 0], [0.035, 0.3, 0.035], "skin");
      }
      if (seated) {
        part(this.box, [0, 0.48, 0.25], [0.65, 0.04, 0.35], "desk");
        for (const x of [-0.28, 0.28]) part(this.box, [x, 0.24, 0.25], [0.035, 0.48, 0.25], "desk");
      }
    }
    this.currentSubject = name;
  }

  update(settings: SceneSettings) {
    this.settings = settings;
    updatePhotographyCamera(this.camera, settings);
    if (settings.subject !== this.currentSubject) this.buildSubject(settings.subject);
    this.subject.position.set(0, 0, -settings.distanceInches * INCH_TO_METERS);
    this.subject.scale.setScalar(settings.subjectHeightInches * INCH_TO_METERS);
    this.environment.position.z = this.subject.position.z;
    this.rig.position.copy(this.camera.position); this.rig.quaternion.copy(this.camera.quaternion);
    this.tripod.children.forEach((leg, i) => {
      const angle = i * Math.PI * 2 / 3;
      const foot = new THREE.Vector3(Math.cos(angle) * 0.35, 0, Math.sin(angle) * 0.35 + 0.1);
      const top = this.camera.position.clone(); top.y = Math.max(0, top.y - 0.12);
      leg.position.copy(foot).add(top).multiplyScalar(0.5);
      leg.scale.y = foot.distanceTo(top);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.sub(foot).normalize());
      leg.visible = settings.heightInches > 6;
    });
    this.guides.position.copy(this.camera.position); this.guides.quaternion.copy(this.camera.quaternion);
    const region = focusRegion(settings);
    this.guides.visible = !!region;
    if (region) {
      const halfHeight = Math.tan(this.camera.fov * Math.PI / 360);
      [region.near, region.focus, region.far].forEach((distance, i) => {
        this.planes[i].position.z = -distance;
        this.planes[i].scale.set(2 * distance * halfHeight * settings.aspect, 2 * distance * halfHeight, 1);
        // An infinite/clipped boundary has no artificial closed end at the scene cap.
        this.planes[i].visible = i !== 2 || !region.farClipped;
      });
      const reach = Math.min(SCENE_REACH_METERS, Math.max(region.focus * 1.6, Math.min(region.far, 15)));
      const corners = [-1, 1].flatMap(x => [-1, 1].map(y => new THREE.Vector3(x * halfHeight * settings.aspect * reach, y * halfHeight * reach, -reach)));
      const vertices: number[] = [];
      corners.forEach(c => vertices.push(0, 0, 0, c.x, c.y, c.z));
      for (const [a, b] of [[0, 1], [1, 3], [3, 2], [2, 0]]) vertices.push(...corners[a].toArray(), ...corners[b].toArray());
      const attribute = this.frustum.geometry.getAttribute("position") as THREE.BufferAttribute;
      attribute.copyArray(vertices); attribute.needsUpdate = true;
      this.frustum.geometry.computeBoundingSphere();
    }
    const p = settings.palette;
    this.scene.background = new THREE.Color(p.skyTop).lerp(new THREE.Color("#1d3f8a"), p.indoor ? 0 : settings.cpl * 0.3);
    this.scene.fog = new THREE.Fog(p.skyBottom, settings.uv ? 45 : 30, 120);
    this.materials.get("ground")!.color.set(p.groundTop);
    this.materials.get("trunk")!.color.set(p.trunk);
    this.materials.get("hills")!.color.set(p.hills);
    p.trees.forEach((color, i) => this.materials.get(`tree${i}`)?.color.set(color));
    const bulb = this.materials.get("bulb")!;
    bulb.color.set(p.lights[0]); bulb.emissive.set(p.lights[0]); bulb.emissiveIntensity = p.lightsOpacity * 2;
    this.views.forEach(view => { view.depth?.update(settings); view.draw(); });
  }

  attach(host: HTMLElement, kind: "editor" | "pov", onFailure: () => void, onDistance?: (inches: number) => void) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const canvas = renderer.domElement;
    canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    canvas.setAttribute("aria-label", kind === "editor" ? "3D photography scene. Orbit, pan, and zoom; drag the subject to change distance." : "Live photography camera view");
    canvas.setAttribute("role", "img"); canvas.dataset.testid = `scene-${kind}`;
    canvas.addEventListener("webglcontextlost", onFailure);
    host.appendChild(canvas);
    const camera = kind === "editor" ? new THREE.PerspectiveCamera(48, 1, 0.01, 200) : this.camera;
    camera.layers.enable(kind === "editor" ? EDITOR_LAYER : 0);
    let controls: OrbitControls | undefined;
    if (kind === "editor") {
      controls = new OrbitControls(camera, canvas);
      canvas.tabIndex = 0;
      controls.listenToKeyEvents(canvas);
      controls.enableDamping = false; // Event-driven rendering; no idle animation loop.
      controls.minDistance = 0.5; controls.maxDistance = 65; controls.maxPolarAngle = Math.PI / 2 - 0.015;
    }
    const depth = kind === "pov" ? new DepthPreview() : undefined;
    depth?.update(this.settings);
    let frame = 0;
    let disposed = false;
    const draw = () => {
      if (frame || disposed) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (disposed) return;
        const s = this.settings;
        canvas.dataset.camera = JSON.stringify({ height: s.heightInches, tilt: s.tiltDegrees, rotation: s.rotationDegrees, fov: this.camera.fov, aspect: this.camera.aspect, focus: this.camera.focus, subjectZ: this.subject.position.z, near: s.optics.valid ? s.optics.nearLimitMm : null, far: s.optics.valid ? s.optics.farLimitMm : null });
        try {
          if (depth) depth.render(renderer, this.scene, camera);
          else renderer.render(this.scene, camera);
        } catch {
          onFailure();
        }
      });
    };
    const view = { renderer, camera, controls, depth, draw };
    this.views.add(view);
    controls?.addEventListener("change", draw);
    const resize = () => {
      const width = Math.max(1, host.clientWidth); const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      if (kind === "editor") { camera.aspect = width / height; camera.updateProjectionMatrix(); }
      draw();
    };
    const observer = new ResizeObserver(resize); observer.observe(host);
    const reset = () => {
      const d = this.settings.distanceInches * INCH_TO_METERS;
      camera.position.set(Math.max(4, d * 0.7), Math.max(3, d * 0.45), Math.max(3, d * 0.45));
      controls?.target.set(0, 0.8, -d * 0.5); controls?.update(); draw();
    };
    if (kind === "editor") reset();
    resize();

    // Retain the original diagram's drag-to-set-distance workflow.
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const plane = new THREE.Plane();
    const dragPoint = new THREE.Vector3();
    let dragging = false; let dragOffset = 0;
    const setRay = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
    };
    const down = (event: PointerEvent) => {
      if (!controls || !onDistance || event.button !== 0) return;
      setRay(event);
      const hit = raycaster.intersectObject(this.subject, true)[0];
      if (!hit) return;
      plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), hit.point);
      dragOffset = hit.point.z - this.subject.position.z;
      dragging = true; controls.enabled = false; canvas.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      if (!dragging) return;
      setRay(event);
      if (raycaster.ray.intersectPlane(plane, dragPoint)) onDistance?.(-(dragPoint.z - dragOffset) / INCH_TO_METERS);
    };
    const up = () => { dragging = false; if (controls) controls.enabled = true; };
    canvas.addEventListener("pointerdown", down, true);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
    return {
      reset,
      dispose: () => {
        disposed = true; cancelAnimationFrame(frame); observer.disconnect(); this.views.delete(view);
        canvas.removeEventListener("webglcontextlost", onFailure);
        canvas.removeEventListener("pointerdown", down, true); canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
        controls?.dispose(); depth?.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
      },
    };
  }

  dispose() {
    this.geometries.forEach(geometry => geometry.dispose());
    const materials = new Set<THREE.Material>(this.materials.values());
    this.scene.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      }
      if (object instanceof THREE.DirectionalLight) object.shadow.dispose();
    });
    materials.forEach(material => material.dispose());
    this.scene.clear();
  }
}
