import * as THREE from "three";
import { defocusCoefficientMm } from "./optics";
import type { SceneSettings } from "./sceneModel";

/** Small, bounded defocus pass. This is an illustrative thin-lens preview, not a lens renderer. */
export class DepthPreview {
  private target = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1) });
  private material = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: this.target.texture }, depth: { value: this.target.depthTexture },
      resolution: { value: new THREE.Vector2(1, 1) }, near: { value: 0.005 }, far: { value: 150 },
      focus: { value: 1 }, coefficient: { value: 0 }, sensorHeight: { value: 24 }, coc: { value: 0.029 },
    },
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `#include <packing>
      uniform sampler2D color, depth;
      uniform vec2 resolution;
      uniform float near, far, focus, coefficient, sensorHeight, coc;
      varying vec2 vUv;
      void main() {
        float z = -perspectiveDepthToViewZ(texture2D(depth, vUv).x, near, far);
        float diameter = coefficient * abs(z - focus) / max(z, near);
        float radius = diameter <= coc ? 0. : min(12., diameter / sensorHeight * resolution.y * .5);
        vec4 sum = texture2D(color, vUv);
        for (int i = 0; i < 16; i++) {
          float angle = float(i) * 2.39996323;
          vec2 offset = vec2(cos(angle), sin(angle)) * sqrt((float(i) + .5) / 16.) * radius / resolution;
          sum += texture2D(color, clamp(vUv + offset, vec2(0.), vec2(1.)));
        }
        gl_FragColor = sum / 17.;
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false,
  });
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);

  constructor() { this.scene.add(this.quad); }

  update(settings: SceneSettings) {
    const uniforms = this.material.uniforms;
    uniforms.focus.value = settings.distanceInches * 0.0254;
    uniforms.coefficient.value = settings.optics.valid ? defocusCoefficientMm(settings.focalLengthMm, settings.aperture, settings.distanceInches * 25.4) : 0;
    uniforms.sensorHeight.value = settings.sensorHeightMm;
    uniforms.coc.value = settings.cocMm;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.target.width !== size.x || this.target.height !== size.y) this.target.setSize(size.x, size.y);
    this.material.uniforms.resolution.value.copy(size);
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
