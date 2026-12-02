// Small pictures of the 3D figures for buttons, rendered once at start-up
// with their own tiny renderer so they always match the park.
import * as THREE from 'three';
import { makeRobotFigure, makeVisitor, poseVisitor, makeDogFigure } from './figures.js';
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
    let o;
    if (kind === 'crowd') {
      o = new THREE.Group();
      const acts = ['walking', 'standing', 'walking'];
      acts.forEach((a, i) => {
        const f = makeVisitor('C' + (i * 13 + 2), new THREE.MeshLambertMaterial({ color: COLORS[a] }));
        poseVisitor(f, a, i * 0.5, a === 'walking');
        f.position.set(i === 1 ? 1.6 : 0, 0, (i - 1) * 1.7);
        f.rotation.y = 0.25 * (i - 1);
        o.add(f);
      });
    } else if (kind.startsWith('person:')) {
      const act = kind.split(':')[1];
      o = makeVisitor('P' + act.length * 7, new THREE.MeshLambertMaterial({ color: COLORS[act] }));
      poseVisitor(o, act, 0.22, act === 'walking');
    } else if (kind === 'dog') o = makeDogFigure('D1');
    else o = makeRobotFigure(kind, COLORS[kind]);
    o.rotation.y = -0.65;
    s.add(o);
    // Frame the whole figure: fit its bounding sphere in the view.
    const sph = new THREE.Box3().setFromObject(o).getBoundingSphere(new THREE.Sphere());
    const dist = sph.radius / Math.sin((cam.fov * Math.PI) / 360) * 0.72;
    cam.position.copy(sph.center).add(new THREE.Vector3(0.5, 0.42, 0.76).normalize().multiplyScalar(dist));
    cam.lookAt(sph.center);
    r.render(s, cam);
    img.src = r.domElement.toDataURL('image/png');
  }
  r.dispose();
}
