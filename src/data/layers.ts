import type { LayerId } from './types';

export interface LayerMeta {
  id: LayerId;
  name: string;
  en: string;
  color: string;
}

export const LAYERS: LayerMeta[] = [
  { id: 'link', name: '链路层', en: 'LINK', color: '#00ffff' },
  { id: 'mpls', name: 'MPLS 层', en: 'MPLS', color: '#ffff00' },
  { id: 'network', name: '网络层', en: 'NETWORK', color: '#ff00ff' },
  { id: 'transport', name: '传输层', en: 'TRANSPORT', color: '#00ff00' },
  { id: 'app', name: '应用层', en: 'APPLICATION', color: '#e0ffff' },
];

export const LAYER_BY_ID: Record<LayerId, LayerMeta> = Object.fromEntries(
  LAYERS.map((layer) => [layer.id, layer]),
) as Record<LayerId, LayerMeta>;
