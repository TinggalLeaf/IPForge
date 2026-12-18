export type LayerId = 'link' | 'mpls' | 'network' | 'transport' | 'app';

/** 字段长度的来源 */
export type LengthSource = 'table' | 'diagram' | 'standard' | 'unknown';

export interface FieldDef {
  /** 字段名，取自 PDF 原文 */
  name: string;
  /** 中文名 */
  cn: string;
  /** 固定长度，单位比特；变长字段为 0 */
  bits: number;
  /** 长度可变 */
  variable?: boolean;
  /** 图中占位宽度（比特），用于变长字段和折叠显示的大字段 */
  show?: number;
  /** 长度来源：字段表、格式图标注、按协议惯例填写、PDF 未标注 */
  lengthSource?: LengthSource;
  /** PDF 未标注长度，图中宽度按所在行推算 */
  unknown?: boolean;
  /** 典型取值 */
  value?: string;
  /** 含义，取自 PDF 字段解释表 */
  desc: string;
  /** 分组标记，PHY 表示物理层字段 */
  group?: 'PHY';
  /** 窄字段使用的短标签 */
  short?: string;
}

export interface PacketDef {
  id: string;
  /** 协议名 */
  name: string;
  /** 中文名 */
  cn: string;
  layer: LayerId;
  /** PDF 章节号 */
  section: string;
  /** PDF 页码 */
  page: number;
  /** 概述 */
  summary: string;
  /** 按线序排列的字段 */
  fields: FieldDef[];
  /** 典型封装，由外到内；元素为报文 id 或 'data' */
  stack: string[];
  /** 伪报文：仅用于表示负载占位 */
  pseudo?: boolean;
  /** 由 scripts/extract_pdf.py 从 PDF 自动提取 */
  auto?: boolean;
}
