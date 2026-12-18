import * as THREE from 'three';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { BIT_W, BOX_GAP, ROW_D, SLAB_W, fieldHeight, type PacketLayout } from './layout';
import type { PacketDef } from '../data/types';

/** 每个盒子 5 个面（不含底面），每面 2 个三角形 */
export const TRIANGLES_PER_BOX = 10;
/** 每个盒子的顶点数（5 个面 × 4） */
export const VERTICES_PER_BOX = 20;

const TOP_GAIN = 1;
const FRONT_GAIN = 0.6;
const SIDE_GAIN = 0.42;
const EDGE_TOP_GAIN = 1;
const EDGE_SIDE_GAIN = 0.72;
const EDGE_BOTTOM_GAIN = 0.4;
/** 斜纹贴图的平铺尺寸（世界单位） */
const HATCH_TILE = 0.5;
/** 近黑底色（#0a0a0f）的线性值，叠加在面片颜色之上 */
const BASE = new THREE.Color('#0a0a0f');

export interface BoxSpec {
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  d: number;
  /** 线性空间颜色 */
  r: number;
  g: number;
  b: number;
}

export interface BoxGeometry {
  faces: THREE.BufferGeometry;
  edges: LineSegmentsGeometry;
}

export interface BoxGain {
  /** 面片着色强度 */
  face: number;
  /** 边线发光强度 */
  edge: number;
}

/** 报文局部坐标：X 以报文中心为 0，Z 从首行（0）向观察者方向递增，Y 向上 */
export function segmentBox(
  packet: PacketDef,
  layout: PacketLayout,
  segmentIndex: number,
  color: THREE.Color,
  lift = 0,
): BoxSpec {
  const seg = layout.segments[segmentIndex];
  const field = packet.fields[seg.field];
  const h = fieldHeight(field);
  return {
    cx: (seg.x + seg.w / 2) * BIT_W - SLAB_W / 2,
    cy: h / 2 + lift,
    cz: seg.row * ROW_D + ROW_D / 2,
    w: seg.w * BIT_W - BOX_GAP,
    h,
    d: ROW_D - BOX_GAP,
    r: color.r,
    g: color.g,
    b: color.b,
  };
}

/** 把一组盒子合并为一个面片几何体和一组粗线段，减少绘制调用 */
export function buildBoxes(boxes: BoxSpec[], gain: BoxGain): BoxGeometry {
  const vertCount = boxes.length * 20;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const index = new Uint32Array(boxes.length * 30);
  const edgePositions = new Float32Array(boxes.length * 72);
  const edgeColors = new Float32Array(boxes.length * 72);

  let v = 0;
  let ii = 0;
  let e = 0;

  const putVertex = (x: number, y: number, z: number, box: BoxSpec, k: number) => {
    positions[v * 3] = x;
    positions[v * 3 + 1] = y;
    positions[v * 3 + 2] = z;
    colors[v * 3] = BASE.r + box.r * gain.face * k;
    colors[v * 3 + 1] = BASE.g + box.g * gain.face * k;
    colors[v * 3 + 2] = BASE.b + box.b * gain.face * k;
    uvs[v * 2] = x / HATCH_TILE;
    uvs[v * 2 + 1] = z / HATCH_TILE;
    v += 1;
  };

  const putFace = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    box: BoxSpec,
    k: number,
  ) => {
    putVertex(a[0], a[1], a[2], box, k);
    putVertex(b[0], b[1], b[2], box, k);
    putVertex(c[0], c[1], c[2], box, k);
    putVertex(d[0], d[1], d[2], box, k);
    const base = v - 4;
    index[ii++] = base;
    index[ii++] = base + 1;
    index[ii++] = base + 2;
    index[ii++] = base;
    index[ii++] = base + 2;
    index[ii++] = base + 3;
  };

  const putEdge = (
    a: [number, number, number],
    b: [number, number, number],
    box: BoxSpec,
    k: number,
  ) => {
    edgePositions.set(a, e);
    edgePositions.set(b, e + 3);
    for (let n = 0; n < 2; n += 1) {
      edgeColors[e + n * 3] = box.r * gain.edge * k;
      edgeColors[e + n * 3 + 1] = box.g * gain.edge * k;
      edgeColors[e + n * 3 + 2] = box.b * gain.edge * k;
    }
    e += 6;
  };

  for (const box of boxes) {
    const x0 = box.cx - box.w / 2;
    const x1 = box.cx + box.w / 2;
    const y0 = box.cy - box.h / 2;
    const y1 = box.cy + box.h / 2;
    const z0 = box.cz - box.d / 2;
    const z1 = box.cz + box.d / 2;

    putFace([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], box, TOP_GAIN);
    putFace([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], box, FRONT_GAIN);
    putFace([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], box, FRONT_GAIN);
    putFace([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], box, SIDE_GAIN);
    putFace([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], box, SIDE_GAIN);

    // 顶面四边
    putEdge([x0, y1, z0], [x1, y1, z0], box, EDGE_TOP_GAIN);
    putEdge([x1, y1, z0], [x1, y1, z1], box, EDGE_TOP_GAIN);
    putEdge([x1, y1, z1], [x0, y1, z1], box, EDGE_TOP_GAIN);
    putEdge([x0, y1, z1], [x0, y1, z0], box, EDGE_TOP_GAIN);
    // 底面四边
    putEdge([x0, y0, z0], [x1, y0, z0], box, EDGE_BOTTOM_GAIN);
    putEdge([x1, y0, z0], [x1, y0, z1], box, EDGE_BOTTOM_GAIN);
    putEdge([x1, y0, z1], [x0, y0, z1], box, EDGE_BOTTOM_GAIN);
    putEdge([x0, y0, z1], [x0, y0, z0], box, EDGE_BOTTOM_GAIN);
    // 四条竖边
    putEdge([x0, y0, z0], [x0, y1, z0], box, EDGE_SIDE_GAIN);
    putEdge([x1, y0, z0], [x1, y1, z0], box, EDGE_SIDE_GAIN);
    putEdge([x1, y0, z1], [x1, y1, z1], box, EDGE_SIDE_GAIN);
    putEdge([x0, y0, z1], [x0, y1, z1], box, EDGE_SIDE_GAIN);
  }

  const faces = new THREE.BufferGeometry();
  faces.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  faces.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  faces.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  faces.setIndex(new THREE.BufferAttribute(index, 1));
  faces.computeBoundingSphere();

  const edges = new LineSegmentsGeometry();
  edges.setPositions(edgePositions);
  edges.setColors(edgeColors);

  return { faces, edges };
}

export function disposeBoxGeometry(geometry: BoxGeometry): void {
  geometry.faces.dispose();
  geometry.edges.dispose();
}
