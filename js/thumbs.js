// Small pictures of the 3D figures for buttons, rendered once at start-up
// with their own tiny renderer so they always match the park.
import * as THREE from 'three';
import { makeRobotFigure } from './figures.js';
import { COLORS } from './view.js';

export function renderThumbs() {
  const imgs = document.querySelectorAll('img[data-thumb]');
  if (!imgs.length) return;
  const size = 160;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size); r.setPixelRatio(1);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  for (const img of imgs) {
    const kind = img.dataset.thumb;
    const s = new THREE.Scene();
    s.add(new THREE.HemisphereLight('#ffffff', '#8a9a7a', 1.8));
    const sun = new THREE.DirectionalLight('#fff4e0', 2.2); sun.position.set(6, 10, 8); s.add(sun);
    const o = makeRobotFigure(kind, COLORS[kind]);
    o.rotation.y = -0.65;
    s.add(o);
    const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), d = box.getSize(new THREE.Vector3()).length();
    cam.position.set(c.x + d * 0.55, c.y + d * 0.5, c.z + d * 0.85);
    cam.lookAt(c);
    r.render(s, cam);
    img.src = r.domElement.toDataURL('image/png');
  }
  r.dispose();
}
