import * as THREE from 'three';
import { LIGHT } from '../core/device.ts';
import { buildMaterial } from '../core/materials.ts';
import { Builder } from './build.ts';
import { buildTerrain } from './terrain.ts';
import { buildGrass, buildTrees } from './vegetation.ts';
import { buildTown, buildStable, buildCamp } from './town.ts';
import { placeProps, preparePropMaterials, type Props } from './props.ts';
import { Fx, LightPool } from './fx.ts';

export class World {
  grass;
  trees;
  fx;
  lights;
  private near;
  stone: THREE.Material;
  /** soft fill for faces in close-up, and the light of the Child */
  readonly key = new THREE.PointLight(0xffffff, 0, 14, 1.2);
  readonly child = new THREE.PointLight(0xffc98a, 0, 17, 1.0);
  constructor(
    readonly scene: THREE.Scene,
    readonly props: Props,
  ) {
    this.stone = scene.userData.bm ??= buildMaterial();
    preparePropMaterials(props);
    buildTerrain(scene);
    for (const part of [buildTown, buildStable, buildCamp]) {
      const b = new Builder();
      part(b);
      scene.add(b.mesh(this.stone, LIGHT ? 24 : 0));
    }
    this.grass = buildGrass(scene);
    this.trees = buildTrees(scene, props);
    this.near = placeProps(scene, props);
    this.fx = new Fx(scene);
    this.lights = new LightPool(scene, LIGHT ? 5 : 7);
    scene.add(this.key, this.child);
    const s = this.child.shadow;
    this.child.castShadow = true;
    s.mapSize.set(LIGHT ? 256 : 512, LIGHT ? 256 : 512);
    s.camera.near = 0.12;
    s.camera.far = 14;
    s.bias = -0.004;
    s.normalBias = 0.03;
    s.radius = 3;
    s.autoUpdate = false;
    s.needsUpdate = true;
  }
  update(dt: number, t: number, focus: THREE.Vector3, cam: THREE.PerspectiveCamera) {
    this.grass.update(cam);
    this.trees.update(cam);
    this.lights.update(dt, t, focus, cam.position);
    for (const n of this.near) n.m.visible = n.m.boundingSphere!.center.distanceTo(cam.position) < n.r;
  }
}
