export type ViewMode = 'struct' | 'stairs' | 'stream' | 'encap' | 'index' | 'flat' | 'strip';
export type Unit = 'bit' | 'byte';
/** 三维块的外观：实心、只画边线、半透明玻璃 */
export type BlockStyle = 'solid' | 'wire' | 'glass';

export interface ViewMeta {
  id: ViewMode;
  label: string;
  kind: '3d' | '2d';
}

/** 视图清单，按钮和地址栏都由它生成 */
export const VIEWS: ViewMeta[] = [
  { id: 'struct', label: '结构', kind: '3d' },
  { id: 'stairs', label: '阶梯', kind: '3d' },
  { id: 'stream', label: '比特流', kind: '3d' },
  { id: 'encap', label: '封装', kind: '3d' },
  { id: 'index', label: '大全', kind: '3d' },
  { id: 'flat', label: '结构图', kind: '2d' },
  { id: 'strip', label: '封装图', kind: '2d' },
];

const VIEW_BY_ID = new Map(VIEWS.map((view) => [view.id, view]));

export function isViewMode(value: string): value is ViewMode {
  return VIEW_BY_ID.has(value as ViewMode);
}

/** 由三维画布渲染的视图 */
export type SceneView = 'struct' | 'stairs' | 'stream' | 'encap' | 'index';

export function is3DView(view: ViewMode): view is SceneView {
  return VIEW_BY_ID.get(view)?.kind === '3d';
}

export const VIEW_LABEL: Record<ViewMode, string> = {
  struct: 'STRUCT',
  stairs: 'STAIRS',
  stream: 'STREAM',
  encap: 'ENCAP',
  index: 'INDEX',
  flat: 'FLAT 2D',
  strip: 'STRIP 2D',
};

export const BLOCK_STYLES: { id: BlockStyle; label: string }[] = [
  { id: 'solid', label: '实心' },
  { id: 'wire', label: '线框' },
  { id: 'glass', label: '玻璃' },
];
