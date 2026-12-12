import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Keep the many small, solid-colour details of one building in one draw call.
// The resulting mesh belongs to its parent, including when a lane unloads.
export class Masonry {
  private parts: THREE.BufferGeometry[] = [];

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, rz = 0, rx = 0, ry = 0) {
    this.add(new THREE.BoxGeometry(w, h, d), x, y, z, color, rz, rx, ry);
  }

  // Consumes a fresh primitive. Apply the local tilt before turning it to face the street.
  add(geometry: THREE.BufferGeometry, x: number, y: number, z: number, color: string, rz = 0, rx = 0, ry = 0) {
    if (rz) geometry.rotateZ(rz);
    if (rx) geometry.rotateX(rx);
    if (ry) geometry.rotateY(ry);
    geometry.translate(x, y, z);
    const count = geometry.getAttribute("position").count;
    if (!geometry.index) geometry.setIndex(Array.from({ length: count }, (_, i) => i));
    if (!geometry.hasAttribute("normal")) geometry.computeVertexNormals();
    geometry.deleteAttribute("uv");
    const tint = new THREE.Color(color);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(geometry);
  }

  finish(parent: THREE.Object3D) {
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), new THREE.MeshStandardMaterial({ vertexColors: true }));
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.parts.length = 0;
    return mesh;
  }
}
