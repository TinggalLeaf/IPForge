import type { PacketDef } from './types';

export type CategoryId =
  | 'framing'
  | 'link-mgmt'
  | 'core'
  | 'tunnel'
  | 'security'
  | 'routing'
  | 'ha'
  | 'multicast'
  | 'transport'
  | 'time'
  | 'management'
  | 'measurement'
  | 'virtualization'
  | 'other';

export interface CategoryMeta {
  id: CategoryId;
  name: string;
  en: string;
}

/** 功能分类，顺序即侧边栏里的分组顺序 */
export const CATEGORIES: CategoryMeta[] = [
  { id: 'framing', name: '帧封装', en: 'FRAMING' },
  { id: 'link-mgmt', name: '链路管理', en: 'LINK MGMT' },
  { id: 'core', name: '基础报文', en: 'CORE' },
  { id: 'tunnel', name: '隧道封装', en: 'TUNNEL' },
  { id: 'security', name: '安全', en: 'SECURITY' },
  { id: 'routing', name: '路由协议', en: 'ROUTING' },
  { id: 'ha', name: '高可用', en: 'HA' },
  { id: 'multicast', name: '组播', en: 'MULTICAST' },
  { id: 'transport', name: '传输', en: 'TRANSPORT' },
  { id: 'time', name: '时间同步', en: 'TIME' },
  { id: 'management', name: '管理与接入', en: 'MGMT' },
  { id: 'measurement', name: '测量与监控', en: 'MEASURE' },
  { id: 'virtualization', name: '虚拟化', en: 'VIRTUAL' },
  { id: 'other', name: '其他', en: 'OTHER' },
];

const CATEGORY_BY_ID = new Map(CATEGORIES.map((category) => [category.id, category]));

function range(prefix: string, from: number, to: number): string[] {
  const list: string[] = [];
  for (let i = from; i <= to; i += 1) list.push(`${prefix}.${i}`);
  return list;
}

/** PDF 章节号到功能分类的映射 */
const BY_SECTION = new Map<string, CategoryId>();

function assign(category: CategoryId, sections: string[]): void {
  for (const section of sections) BY_SECTION.set(section, category);
}

assign('framing', [...range('1.1', 1, 4), '1.2', '1.3', '1.4', '1.5', '1.6.1', '1.6.2', '1.7', ...range('1.8', 1, 4)]);
assign('link-mgmt', [...range('1.9', 9, 12), '1.13.1', '1.13.2', '1.14', '1.15', '1.16']);
assign('routing', range('1.17', 1, 5));
assign('measurement', ['2.2']);
assign('tunnel', range('2.3', 1, 5));
assign('core', ['3.1', ...range('3.3', 1, 7), ...range('3.4', 1, 11), '3.9', '3.10']);
assign('tunnel', ['3.2', '3.6', '3.11']);
assign('security', ['3.7.1', '3.7.2', '3.7.3', '3.8']);
assign('routing', [
  ...range('3.13', 1, 6),
  ...range('3.14', 1, 6),
  '3.16',
  '3.19',
  ...range('5.3', 1, 7),
  ...range('5.13', 1, 12),
  '5.18',
  '5.19',
  '5.22.1',
  '5.22.2',
  '5.23.1',
]);
assign('ha', ['3.17', '5.2']);
assign('multicast', [
  ...range('3.5', 1, 4),
  ...range('3.12', 1, 3),
  ...range('3.15', 1, 9),
  '3.18.1',
  '3.18.2',
  ...range('5.14', 1, 4),
  '5.17',
]);
assign('transport', ['4.1', '4.2', ...range('4.3', 1, 14)]);
assign('time', [...range('5.1', 1, 10), '5.20']);
assign('management', ['5.4', '5.5', '5.6', '5.7', '5.8', '5.21', ...range('5.24', 1, 3), '5.25']);
assign('measurement', ['5.10', '5.11', ...range('5.15', 1, 4), '5.16', '5.26', '5.27']);
assign('virtualization', [
  ...range('5.9', 1, 5),
  '5.12',
  '5.28',
  ...range('5.23.2', 1, 7),
]);

const OTHER = CATEGORY_BY_ID.get('other') as CategoryMeta;

export function categoryOf(packet: PacketDef): CategoryMeta {
  return CATEGORY_BY_ID.get(BY_SECTION.get(packet.section) ?? 'other') ?? OTHER;
}
