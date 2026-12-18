import * as THREE from 'three';
import { LAYER_BY_ID } from '../data/layers';
import type { LayerId } from '../data/types';

/**
 * 各层边线的发光增益。bloom 阈值按亮度取样，边线亮度需要超过 1 才会发光；
 * 品红的亮度只有青色的三分之一左右，需要更高的增益。
 */
const EDGE_GAIN: Record<LayerId, number> = {
  link: 1.4,
  mpls: 1.2,
  network: 3.6,
  transport: 1.5,
  app: 1.2,
};

const cache = new Map<LayerId, THREE.Color>();

/** 层的线性空间颜色，不含发光增益 */
export function layerColor(layer: LayerId): THREE.Color {
  let color = cache.get(layer);
  if (!color) {
    color = new THREE.Color(LAYER_BY_ID[layer].color);
    cache.set(layer, color);
  }
  return color;
}

export function edgeGain(layer: LayerId): number {
  return EDGE_GAIN[layer];
}
