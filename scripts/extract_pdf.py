#!/usr/bin/env python3
"""从《IP 报文格式大全》PDF 提取各报文小节的格式图与字段表，生成 src/data/packets.generated.ts。

用法：
    python3 scripts/extract_pdf.py            # 需要 pdftotext（poppler）
    python3 scripts/extract_pdf.py --report   # 同时打印每个小节的提取概况

字段长度的来源会记录在每个字段的 lengthSource 上：
    table    字段表里写明的长度
    diagram  格式图里标注的长度（如 “6 Bytes”、“4 bits”）
    standard 字段表和格式图都没写，按协议惯例填写（见 STANDARD_BITS）
    unknown  PDF 中没有可机读的长度，按未标注处理

人工修订写在 scripts/overrides.json，重新运行本脚本时会合并进去。
"""
import json
import os
import re
import subprocess
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = os.path.join(ROOT, 'IP报文格式大全.pdf')
OUT = os.path.join(ROOT, 'src', 'data', 'packets.generated.ts')
OVERRIDES = os.path.join(ROOT, 'scripts', 'overrides.json')

FOOTER = re.compile(r'^文档版本 17 \(2025-08-08\)')
PAGE_HEADER = re.compile(r'^IP 报文格式大全\s{5,}')
TOC_LINE = re.compile(r'^(\d+(?:\.\d+)*)\s+(.+?)\.{5,}\s*(\d+)\s*$')
HEADING = re.compile(r'^(\d+(?:\.\d+)*)\s+(\S.*?)\s*$')
CAPTION = re.compile(r'^\s*(图|表)\s*(\d+-\d+)\s*(.*)$')
RULER = re.compile(r'^[0-9 ]+$')
LENGTH_ANNOTATION = re.compile(
    r'(?<![0-9.])(\d+(?:\.\d+)?)\s*(?:[-–~～]\s*(\d+(?:\.\d+)?)\s*)?-?\s*(Bytes?|bytes?|Byte|octets?|字节|bits?|Bits?|比特|B)\b'
)
VARIABLE_ANNOTATION = re.compile(r'(Variable(?:\s+length)?|变长|可变|不定长)', re.I)

# 字段表和格式图都没有长度时，按协议惯例填写的长度（比特）。
# 只收录含义明确的常见字段名。
STANDARD_BITS = {
    'type': 8, 'code': 8, 'checksum': 16, 'length': 16, 'version': 8, 'flags': 8,
    'reserved': 8, 'identifier': 16, 'sequence number': 32, 'timestamp': 32,
    'protocol': 8, 'priority': 8, 'status': 8, 'mtu': 16, 'next header': 8,
    'hop limit': 8, 'time to live': 8, 'ttl': 8, 'source port': 16, 'destination port': 16,
    'source port number': 16, 'destination port number': 16, 'session id': 16,
    'pdu type': 8, 'request id': 32, 'error status': 8, 'error index': 8,
    'protocol identifier': 16, 'protocol version identifier': 8, 'bpdu type': 8,
    'root path cost': 32, 'port identifier': 16, 'message age': 16, 'max age': 16,
    'hello time': 16, 'forward delay': 16, 'version 1 length': 16, 'version 3 length': 16,
    'mst config id format selector': 8, 'configuration name': 32, 'revision level': 16,
    'llc header': 24, 'protocol id': 16, 'attribute type': 8, 'attribute length': 8,
    'attribute event': 8, 'route type': 8, 'message': 16, 'attribute list': 16,
    'packet length': 16, 'router id': 32, 'area id': 32, 'instance id': 8, 'interface id': 32,
    'cist root identifier': 64, 'cist root path cost': 32, 'cist bridge identifier': 64,
    'cist port identifier': 16, 'cist remaining hops': 16,
}

def default_stack(num, layer):
    """各层报文的典型封装（由外到内），包含报文自身。"""
    return {
        'link': [num, 'ipv4', 'data'],
        'mpls': ['eth', 'mpls', num, 'ipv4', 'data'],
        'network': ['eth', 'ipv4', num, 'data'],
        'transport': ['eth', 'ipv4', num, 'data'],
        'app': ['eth', 'ipv4', 'udp', num, 'data'],
    }[layer]


def _range(prefix, count):
    return [f'{prefix}.{i}' for i in range(1, count + 1)]


def _build_stack_overrides():
    stacks = {}
    for num in ['1.1.2', '1.1.3', '1.1.4', '1.7']:
        stacks[num] = [num, 'ipv4', 'data']
    stacks['1.6.2'] = ['hdlc', '1.6.2', 'ipv4', 'data']
    stacks['1.8.1'] = ['1.8.1', 'data']
    stacks['1.8.2'] = ['1.8.1', '1.8.2', 'data']
    stacks['1.8.3'] = ['1.8.1', '1.8.3', 'ipv4', 'data']
    stacks['1.8.4'] = ['1.8.1', '1.8.4', 'ppp', 'ipv4', 'data']
    for num in ['1.9', '1.10', '1.11', '1.12', '1.13.1', '1.13.2', '1.14', '1.15', '1.16'] + _range('1.17', 5):
        stacks[num] = ['eth', num]
    stacks['2.2'] = ['eth', 'mpls', 'ipv4', 'udp', '2.2', 'data']
    for num in _range('2.3', 5):
        stacks[num] = ['eth', 'mpls', num, '1.8.1']
    stacks['3.8'] = ['eth', 'ipv4', '3.8', 'data']
    stacks['3.11'] = ['eth', '3.11', 'ipv6', 'tcp', 'data']
    for num in _range('3.13', 6)[1:] + _range('3.15', 9) + ['3.16', '3.19']:
        stacks[num] = ['eth', 'ipv4', num]
    for num in _range('3.14', 6):
        stacks[num] = ['eth', 'ipv6', num]
    stacks['3.18.1'] = ['eth', 'ipv6', '3.18.1', 'ipv6', 'data']
    stacks['3.18.2'] = ['eth', 'ipv6', '3.18.2']
    for num in _range('4.3', 14)[1:]:
        stacks[num] = ['eth', 'ipv4', num]
    for num in _range('5.1', 10) + ['5.4', '5.6', '5.10', '5.11'] + _range('5.15', 4) + ['5.16', '5.19', '5.21', '5.26', '5.27'] + _range('5.24', 3):
        stacks[num] = ['eth', 'ipv4', 'udp', num]
    for num in _range('5.3', 7)[1:] + _range('5.9', 5) + ['5.7'] + _range('5.13', 12)[1:] + _range('5.14', 4) + ['5.17', '5.25']:
        stacks[num] = ['eth', 'ipv4', 'tcp', num]
    stacks['5.13.3'] = ['eth', 'ipv4', 'udp', '5.13.3']
    stacks['5.12'] = ['eth', 'ipv4', 'udp', '5.12', 'ppp', 'ipv4', 'data']
    stacks['5.22.1'] = ['eth', '1.17.3', '5.22.1']
    stacks['5.22.2'] = ['eth', 'ipv4', '3.13.5', '5.22.2']
    stacks['5.23.1'] = ['eth', '1.17.3', '5.23.1']
    stacks['5.23.2.1'] = ['eth', 'ipv6', '5.23.2.1', 'ipv4', 'tcp', 'data']
    stacks['5.23.2.2'] = ['eth', 'ipv6', '5.23.2.2', 'ipv6', 'tcp', 'data']
    stacks['5.23.2.3'] = ['eth', 'ipv6', '5.23.2.3', 'ipv4', 'tcp', 'data']
    stacks['5.23.2.4'] = ['eth', 'ipv6', '5.23.2.4', 'eth', 'ipv4', 'tcp', 'data']
    stacks['5.23.2.5'] = ['eth', 'ipv6', '5.23.2.5', 'eth', 'ipv6', 'tcp', 'data']
    stacks['5.23.2.6'] = ['eth', 'ipv6', '5.23.2.6', 'eth', 'data']
    stacks['5.23.2.7'] = ['eth', 'ipv6', '5.23.2.7', 'eth', 'data']
    return stacks


STACK_OVERRIDES = _build_stack_overrides()

LAYER_BY_CHAPTER = {'1': 'link', '2': 'mpls', '3': 'network', '4': 'transport', '5': 'app'}


def is_wide(ch):
    return ord(ch) > 0x2E7F


def display_col(line, index):
    return sum(2 if is_wide(c) else 1 for c in line[:index])


def slice_display(line, start, end=None):
    out = []
    col = 0
    for ch in line:
        width = 2 if is_wide(ch) else 1
        if col >= start and (end is None or col < end):
            out.append(ch)
        col += width
    return ''.join(out)


def is_art(line):
    s = line.strip()
    if not s:
        return False
    if '+--' in s or '+==' in s or s.startswith('|') or s.startswith('+'):
        return True
    if RULER.fullmatch(s) and len(s.replace(' ', '')) >= 3:
        return True
    return bool(re.fullmatch(r'[+\-|~^=. ]+', s)) and len(s) >= 3


def norm(name):
    return re.sub(r'[^a-z0-9]', '', name.lower())


STANDARD_BITS = {norm(key): value for key, value in STANDARD_BITS.items()}


WORD = re.compile(r'[A-Za-z0-9_./-]+')


def build_lexicon(lines, vocabulary):
    """词表 + 全文短语计数。字段名在表格里常被折行，拼接时靠短语计数判断哪里该有空格。"""
    phrases = Counter()
    for line in lines:
        words = WORD.findall(line)
        for size in range(1, 5):
            for i in range(len(words) - size + 1):
                phrases[' '.join(words[i:i + size]).lower()] += 1
    words = set(vocabulary)
    for word in vocabulary:
        phrases[' '.join(WORD.findall(word)).lower()] += 5
    return {'words': words, 'phrases': phrases}


def load_lines():
    text = subprocess.run(
        ['pdftotext', '-layout', PDF, '-'], check=True, capture_output=True, text=True
    ).stdout
    return text.replace('\x0c', '').split('\n')


def index_sections(lines):
    toc = []
    for line in lines[:320]:
        m = TOC_LINE.match(line)
        if m:
            toc.append((m.group(1), m.group(2).strip(), int(m.group(3))))
    numbers = [t[0] for t in toc]
    leaf = [t for t in toc if not any(n != t[0] and n.startswith(t[0] + '.') for n in numbers)]
    heads = {}
    for i, line in enumerate(lines):
        m = HEADING.match(line)
        if m and m.group(1) in numbers and i > 320:
            heads.setdefault(m.group(1), i)
    order = sorted(heads.items(), key=lambda kv: kv[1])
    sections = []
    for num, title, page in leaf:
        start = heads[num]
        later = [p for _, p in order if p > start]
        end = later[0] if later else len(lines)
        body = [l for l in lines[start + 1:end] if not FOOTER.match(l) and not PAGE_HEADER.match(l)]
        sections.append({'num': num, 'title': title, 'page': page, 'body': body})
    return sections


def join_fragments(fragments, lexicon):
    """把表格或格式图里折行的字段名拼回去。"""
    fragments = [f for f in fragments if f]
    if len(fragments) <= 1:
        return ''.join(fragments)
    if not any(re.search(r'[A-Za-z0-9]', f) for f in fragments):
        return ''.join(fragments)
    variants = {''}
    for fragment in fragments:
        variants = {v + sep + fragment for v in variants for sep in ('', ' ')} if len(variants) <= 32 else {v + ' ' + fragment for v in variants}
    key = lambda text: ' '.join(WORD.findall(text)).lower()
    score = lambda text: (key(text) in lexicon['words'], lexicon['phrases'].get(key(text), 0))
    best = max(variants, key=score)
    if score(best) > (False, 0):
        return best
    return ''.join(fragments) if any(len(f) == 1 for f in fragments) else ' '.join(fragments)


def split_cells(stripped):
    parts = stripped.split('|')
    if parts and not parts[0].strip():
        parts = parts[1:]
    if parts and not parts[-1].strip():
        parts = parts[:-1]
    return parts


def clean_cell(text):
    text = text.strip()
    text = re.sub(r'^[\^.~…\s]+|[\^.~…\s]+$', '', text)
    if re.fullmatch(r'[\W_]+', text):
        return ''
    return text


def parse_diagram(block, lexicon):
    """返回 (rows, ruler_bits)。rows 是按线序排列的单元格文本列表。"""
    rows = []
    ruler_bits = None
    band = []

    def flush():
        nonlocal band
        if not band:
            return
        split = [split_cells(line) for line in band]
        count = max(len(r) for r in split)
        merged = []
        for i in range(count):
            fragments = [clean_cell(r[i]) for r in split if i < len(r)]
            merged.append(join_fragments(fragments, lexicon))
        rows.append([c for c in merged if c])
        band = []

    for line in block:
        s = line.strip()
        if RULER.fullmatch(s) and len(s.replace(' ', '')) >= 3:
            top = max(int(x) for x in s.split())
            if top in (15, 31):
                ruler_bits = top + 1
            continue
        if s.startswith('|'):
            band.append(s)
            continue
        flush()
    flush()
    return [r for r in rows if r], ruler_bits


def annotation_length(text):
    """从单元格文本里取出长度标注，返回 (名称, 比特数或 None, 是否变长, 原始标注)。"""
    variable = VARIABLE_ANNOTATION.search(text)
    match = LENGTH_ANNOTATION.search(text)
    if match:
        unit = match.group(3).lower()
        per_byte = unit in ('byte', 'bytes', 'octet', 'octets', '字节', 'b')
        low = float(match.group(1))
        high = float(match.group(2)) if match.group(2) else low
        name = (text[:match.start()] + text[match.end():]).strip(' -–—:：')
        if high != low:
            return name, None, True, match.group(0).strip()
        bits = int(round(low * (8 if per_byte else 1)))
        return name, bits, False, match.group(0).strip()
    if variable:
        name = (text[:variable.start()] + text[variable.end():]).strip(' -–—:：')
        return name, None, True, variable.group(0)
    return text.strip(), None, False, None


def parse_length(text, unit_hint):
    """解析字段表里的长度列，返回 (比特数或 None, 是否变长, 原始文本)。"""
    raw = re.sub(r'\s+', '', text)
    raw = re.sub(r'[（(][^）)]*[）)]', '', raw)
    if not raw:
        return None, False, ''
    if re.search(r'可变|变长|不固定|不定长|variable|N/A', raw, re.I):
        return None, True, raw
    m = re.match(r'^(\d+(?:\.\d+)?)(?:[-–~～](\d+(?:\.\d+)?))?(?:或|/)?(\d+)?个?(比特|字节|bit|bits|Byte|bytes|octet|octets|B)?', raw, re.I)
    if not m:
        return None, False, raw
    low = float(m.group(1))
    high = float(m.group(2)) if m.group(2) else (float(m.group(3)) if m.group(3) else low)
    unit = (m.group(4) or '').lower()
    if not unit and unit_hint:
        unit = unit_hint
    per_byte = unit in ('byte', 'bytes', 'octet', 'octets', '字节', 'b')
    if high != low:
        return None, True, raw
    return int(round(low * (8 if per_byte else 1))), False, raw


HEADER_FULL = re.compile(r'^字段(名)?(\s|$)')
HEADER_SPLIT = re.compile(r'^字\s')
LENGTH_UNIT = re.compile(r'^(比|特|字节|比特|字|节|octet|octets|bit|bits|Byte|bytes|B|可变|变长|不定长|variable|N/A)$', re.I)
LENGTH_VALUE = re.compile(
    r'^\d{1,5}(?:\.\d+)?(?:[-–~～]\d{1,5})?(?:或\d{1,5})?\s*个?\s*(?:比特|字节|bit|bits|Byte|bytes|octet|octets|B|字|比|特|节)?$',
    re.I,
)
TOKEN = re.compile(r'\S(?: ?\S)*(?=\s{2,}|$)')


def find_table_header(body, start):
    """返回 (表头行号, 名称列, 长度列或 None, 单位提示)。"""
    for j in range(start, min(start + 8, len(body))):
        line = body[j]
        s = line.strip()
        if len(s) >= 64:
            continue
        full = HEADER_FULL.match(s)
        split = HEADER_SPLIT.match(s) and re.search(r'(含义|描述|说明|长)', s)
        if not full and not split:
            continue
        keyword = '字段' if full else '字'
        name_col = display_col(line, line.index(keyword))
        len_match = re.search(r'长(度)?', line)
        len_col = display_col(line, len_match.start()) if len_match else None
        unit_hint = None
        nearby = re.sub(r'\s+', '', ' '.join(body[j:j + 3]))
        if re.search(r'bit', nearby, re.I):
            unit_hint = 'bit'
        elif re.search(r'字节', nearby):
            unit_hint = 'byte'
        return j, name_col, len_col, unit_hint
    return None


def column_bounds(body, header, name_col, len_col):
    """从表头后的数据行里估计名称列的结束位置。

    有长度列时，名称列到第一个长度标记为止；没有长度列时，到描述列的开始位置为止。
    """
    length_cols = Counter()
    desc_cols = Counter()
    seen = 0
    for k in range(header + 1, len(body)):
        line = body[k]
        if not line.strip() or not line[0].isspace():
            continue
        if CAPTION.match(line) or is_art(line):
            continue
        seen += 1
        if seen <= 2 or seen > 16:
            continue
        for match in TOKEN.finditer(line):
            token = match.group().strip()
            col = display_col(line, match.start())
            if LENGTH_VALUE.fullmatch(token) and col >= 10:
                length_cols[col] += 1
            elif not LENGTH_UNIT.fullmatch(token) and (len(token) >= 6 or re.search(r'[\u2e80-\u9fff]', token)) and col >= 20:
                desc_cols[col] += 1
    if len_col is not None:
        start = length_cols.most_common(1)[0][0] if length_cols else len_col - 2
        return start - 1, 10 ** 6
    desc_header = None
    for k in range(header, min(header + 3, len(body))):
        m = re.search(r'(含义|描述|说明)', body[k])
        if m:
            desc_header = display_col(body[k], m.start())
            break
    desc_start = desc_cols.most_common(1)[0][0] if desc_cols else ((desc_header - 3) if desc_header is not None else 10 ** 6)
    return desc_start - 1, desc_start


def assemble_rows(body, header, classify, lexicon, unit_hint):
    rows = []
    current = None
    blanks = 0

    def finish():
        nonlocal current
        if current is not None:
            rows.append(current)
            current = None

    for k in range(header + 1, len(body)):
        line = body[k]
        s = line.strip()
        if not s:
            blanks += 1
            finish()
            if blanks >= 2:
                break
            continue
        if CAPTION.match(line) or is_art(line):
            continue
        if not line[0].isspace():
            break
        if HEADER_FULL.match(s) or (HEADER_SPLIT.match(s) and re.search(r'(含义|描述|说明)', s)):
            finish()
            break
        blanks = 0
        name, length, desc = classify(line)
        if not name and not length and not desc:
            continue
        if name:
            if current is None:
                current = {'name': [], 'length': '', 'desc': []}
            current['name'].append(name)
        if length and current is not None:
            current['length'] += length
        if desc:
            if current is not None:
                current['desc'].extend(desc)
            elif rows:
                rows[-1]['desc'].extend(desc)
    finish()

    result = []
    for row in rows:
        name = join_fragments(row['name'], lexicon).strip(' :：')
        if not name or len(name) > 48 or name in ('字段', '字段名'):
            continue
        bits, variable, raw = parse_length(row['length'], unit_hint)
        result.append({'name': name, 'bits': bits, 'variable': variable, 'raw': raw, 'desc': join_description(row['desc'])})
    return result or None


def score_rows(rows):
    """给一次解析结果打分：长度和说明越完整、名称越干净，分数越高。"""
    score = 0
    for row in rows or []:
        if row['bits'] is not None or row['variable']:
            score += 3
        if row['desc']:
            score += 2
        if len(row['name']) <= 24:
            score += 1
        if re.search(r'\d', row['name']):
            score -= 2
        if re.search(r'[\u2e80-\u9fff]', row['name']):
            score -= 1
    return score


def parse_field_table_columns(body, start, lexicon):
    """按表头给出的列位置切分。"""
    found = find_table_header(body, start)
    if found is None:
        return None
    header, name_col, len_col, unit_hint = found
    desc_match = re.search(r'(含义|描述|说明)', body[header])
    if desc_match is None and header + 1 < len(body):
        desc_match = re.search(r'(含义|描述|说明)', body[header + 1])
    if desc_match is None:
        return None
    desc_col = display_col(body[header], desc_match.start())

    def classify(line):
        if len_col is not None:
            return (
                slice_display(line, 0, len_col - 3).strip(),
                slice_display(line, len_col - 3, desc_col - 3).strip(),
                [slice_display(line, desc_col - 3).strip()] if slice_display(line, desc_col - 3).strip() else [],
            )
        name = slice_display(line, 0, desc_col - 3).strip()
        desc = slice_display(line, desc_col - 3).strip()
        return name, '', [desc] if desc else []

    return assemble_rows(body, header, classify, lexicon, unit_hint)


def parse_field_table(body, start, lexicon):
    """解析一张字段表，返回 [{'name','bits','variable','raw','desc'}]，失败返回 None。

    表格的列位置在 PDF 文本里并不统一，按 token 识别和按表头切分各有所长，取分数高的结果。
    """
    candidates = [parse_field_table_tokens(body, start, lexicon), parse_field_table_columns(body, start, lexicon)]
    candidates = [c for c in candidates if c]
    return max(candidates, key=score_rows) if candidates else None


def parse_field_table_tokens(body, start, lexicon):
    """按 token 识别名称列、长度列和描述列。"""
    found = find_table_header(body, start)
    if found is None:
        return None
    header, name_col, len_col, unit_hint = found
    has_len = len_col is not None
    name_end, desc_start = column_bounds(body, header, name_col, len_col)

    def classify(line):
        name = ''
        length = ''
        desc = []
        for match in TOKEN.finditer(line):
            token = match.group().strip()
            col = display_col(line, match.start())
            if col < name_end:
                name = token if not name else name + ' ' + token
            elif has_len and (LENGTH_VALUE.fullmatch(token) or LENGTH_UNIT.fullmatch(token)):
                length += token
            else:
                desc.append(token)
        return name, length, desc

    return assemble_rows(body, header, classify, lexicon, unit_hint)


def join_description(parts):
    text = ''
    for part in parts:
        part = re.sub(r'^[●•·]\s*', '', part.strip())
        if not part:
            continue
        if text and not re.search(r'[，、；：,;:]$', text) and not text.endswith('（') and not part.startswith('）'):
            text += '，' if is_wide(text[-1]) and is_wide(part[0]) else ' '
        text += part
    return text.strip()


def split_title(title):
    m = re.match(r'^([A-Za-z0-9 .()/+\-]+?)\s*([^\x00-\x7f].*)$', title)
    if m:
        return m.group(1).strip(), m.group(2).strip()
    return title, ''


def collect_blocks(body):
    """找出正文里的格式图块（连续线条）和字段表的位置。"""
    diagrams = []
    tables = []
    i = 0
    while i < len(body):
        line = body[i]
        caption = CAPTION.match(line)
        if caption and caption.group(1) == '表':
            tables.append(i + 1)
        stripped = line.strip()
        if (HEADER_FULL.match(stripped) or (HEADER_SPLIT.match(stripped) and re.search(r'(含义|描述|说明|长)', stripped))) and len(stripped) < 64 and not any(0 <= i - t <= 8 for t in tables):
            tables.append(i)
        if is_art(line):
            j = i
            block = []
            # 允许跨页：中间只有空行（页眉页脚已剔除）时仍算同一张图
            while j < len(body) and (is_art(body[j]) or not body[j].strip()):
                if body[j].strip():
                    block.append(body[j])
                j += 1
            if len(block) >= 3 and any(l.strip().startswith('|') or '+--' in l for l in block):
                diagrams.append((i, block))
            i = j
            continue
        i += 1
    return diagrams, tables


NUMERIC_CELL = re.compile(r'^(0x[0-9A-Fa-f]+|\d+(?:\.\d+)?)$')


def match_table_row(name, by_name):
    key = norm(name)
    row = by_name.get(key)
    if row is not None:
        return row
    for candidate_key, candidate in by_name.items():
        if candidate_key and min(len(candidate_key), len(key)) >= 4 and (candidate_key.startswith(key) or key.startswith(candidate_key)):
            return candidate
    return None


def extract_section(section, lexicon):
    body = section['body']
    diagrams, tables = collect_blocks(body)
    table_rows = []
    for start in tables:
        rows = parse_field_table(body, start, lexicon)
        if rows:
            table_rows.extend(rows)
    by_name = {}
    for row in table_rows:
        by_name.setdefault(norm(row['name']), row)

    groups = []
    ruler_bits = None
    if diagrams:
        marker = next((i for i, line in enumerate(body) if line.strip() in ('报文格式', '帧格式', '封装格式', '协议简介及报文封装格式')), 0)
        diagram = next((d for d in diagrams if d[0] > marker), diagrams[0])[1]
        rows, ruler_bits = parse_diagram(diagram, lexicon)
        for cells in rows:
            group = []
            for cell in cells:
                name, bits, variable, raw = annotation_length(cell)
                name = re.sub(r'\s*=\s*\S+$', '', name).strip()
                if not name or NUMERIC_CELL.fullmatch(name):
                    continue
                group.append({'name': name, 'bits': bits, 'variable': variable, 'raw': raw})
            if group:
                groups.append(group)
    from_table = [[{'name': row['name'], 'bits': row['bits'], 'variable': row['variable'], 'raw': row['raw']}] for row in table_rows]
    diagram_fields = sum(len(group) for group in groups)
    if not groups or (diagram_fields <= 4 and len(table_rows) >= 2 * diagram_fields):
        # 没有格式图，或格式图只是局部结构而字段表描述了完整报文
        groups = from_table
        ruler_bits = None

    result = []
    for group in groups:
        merged = []
        for field in group:
            row = match_table_row(field['name'], by_name)
            if row is None:
                plain = re.sub(r'\s*\(\d+\)$', '', field['name'])
                if plain != field['name']:
                    row = match_table_row(plain, by_name)
                    if row is not None:
                        field['name'] = plain
            bits, variable = field['bits'], field['variable']
            source = 'diagram' if (bits is not None or variable) else None
            if row is not None and (row['bits'] is not None or row['variable']):
                bits, variable, source = row['bits'], row['variable'], 'table'
            if bits is None and not variable:
                standard = STANDARD_BITS.get(norm(field['name']))
                if standard is not None:
                    bits, source = standard, 'standard'
            merged.append({
                'name': field['name'],
                'bits': bits,
                'variable': variable,
                'raw': field['raw'],
                'desc': row['desc'] if row is not None else '',
                'source': source,
            })
        if ruler_bits:
            # 32/16 比特行：已知字段之外的部分平均分给未标注的字段
            unknown = [f for f in merged if f['bits'] is None and not f['variable']]
            known = sum(f['bits'] for f in merged if f['bits'] is not None)
            remaining = ruler_bits - known
            if unknown and remaining >= len(unknown):
                share = remaining // len(unknown)
                for index, field in enumerate(unknown):
                    field['bits'] = share if index < len(unknown) - 1 else remaining - share * (len(unknown) - 1)
                    field['unknown'] = True
                    field['source'] = 'unknown'
        for field in merged:
            bits, variable, source = field['bits'], field['variable'], field['source']
            if (bits is None or bits <= 0) and not variable:
                variable, source = True, 'unknown'
            item = {
                'name': field['name'],
                'cn': '',
                'bits': bits if bits is not None else 0,
                'desc': field['desc'],
                'source': source or 'unknown',
            }
            if variable:
                item['variable'] = True
                item['show'] = 32
                if field['raw'] and source != 'unknown':
                    item['value'] = field['raw']
            elif field.get('unknown'):
                item['unknown'] = True
            result.append(item)
    return result, len(diagrams), len(table_rows)


def load_reviewed_fields(packet_id):
    """读取 src/data/packets.ts 里手写报文的字段，供其他小节复用。"""
    text = open(os.path.join(ROOT, 'src', 'data', 'packets.ts'), encoding='utf-8').read()
    start = text.find(f"id: '{packet_id}',")
    if start < 0:
        raise SystemExit(f'未找到手写报文 {packet_id}')
    block = text[text.index('fields: [', start):text.index('    stack:', start)]
    fields = []
    for obj in re.findall(r'\{[^{}]*\}', block, re.S):
        def get(key, default=None):
            m = re.search(rf"\b{key}: '((?:[^'\\]|\\.)*)'", obj)
            if m:
                return m.group(1).replace("\\'", "'")
            m = re.search(rf'\b{key}: (\d+)', obj)
            if m:
                return int(m.group(1))
            m = re.search(rf'\b{key}: (true|false)', obj)
            if m:
                return m.group(1) == 'true'
            return default
        field = {'name': get('name', ''), 'cn': get('cn', ''), 'bits': get('bits', 0), 'desc': get('desc', ''), 'source': 'table'}
        if get('variable'):
            field['variable'] = True
            field['show'] = get('show', 32)
        if get('value'):
            field['value'] = get('value')
        fields.append(field)
    return fields


def apply_overrides(num, packet, fields, overrides):
    """把 overrides.json 里的人工修订合并进提取结果。"""
    override = overrides.get(num, {})
    for key in ('name', 'cn', 'summary', 'stack'):
        if key in override:
            packet[key] = override[key]
    if override.get('fieldsFrom'):
        fields = load_reviewed_fields(override['fieldsFrom'])
    # 丢弃格式图里的旁注单元格（例如 “Common Header”、“PDU”）
    drops = {norm(name) for name in list(overrides.get('dropAll', [])) + list(override.get('drop', []))}
    fields = [f for f in fields if norm(f['name']) not in drops]
    if not override:
        return packet, fields

    def normalize(patch):
        item = {'cn': '', 'desc': '', 'source': 'standard', **patch}
        if item.get('variable'):
            item['bits'] = 0
            item['show'] = 32
        return item

    def patch_field(target, patch):
        for key, value in patch.items():
            if key == 'rename':
                target['name'] = value
            elif key == 'bits':
                target['bits'] = value
                for stale in ('variable', 'show', 'value', 'unknown'):
                    target.pop(stale, None)
                target['source'] = 'standard'
            elif key == 'variable' and value:
                target['variable'] = True
                target['show'] = 32
                target['bits'] = 0
                target.pop('unknown', None)
                target['source'] = 'standard'
            elif key == 'unknown':
                target['unknown'] = value
                if value:
                    target['source'] = 'unknown'
            elif key != 'source':
                target[key] = value

    for rule in override.get('rules', []):
        for index, field in enumerate(fields):
            if re.search(rule['match'], field['name']) and rule.get('index') in (None, index):
                patch_field(field, rule['set'])
    if override.get('encodedVariable'):
        for field in fields:
            if '(Encoded-' in field['name']:
                patch_field(field, {'variable': True, 'value': '编码格式，长度可变', 'desc': 'PIM 编码地址格式，长度可变；IPv4 单播地址通常为 6 字节。'})
    for patch in override.get('fields', []):
        targets = [f for f in fields if norm(f['name']) == norm(patch['name'])]
        if not targets:
            if override.get('append', True):
                fields.append(normalize(patch))
            continue
        for target in targets:
            patch_field(target, patch)
    if override.get('replace'):
        fields = [normalize(patch) for patch in override['fields']]
    return packet, fields


def ts_string(value):
    return json.dumps(value, ensure_ascii=False)


def emit(packets):
    out = [
        "import type { PacketDef } from './types';",
        '',
        '// 由 scripts/extract_pdf.py 从《IP 报文格式大全》自动生成，请勿手改。',
        '// 人工修订在 scripts/overrides.json，重新运行脚本时会合并进来。',
        'export const GENERATED_PACKETS: PacketDef[] = [',
    ]
    for packet in packets:
        out.append('  {')
        out.append(f"    id: {ts_string(packet['id'])},")
        out.append(f"    name: {ts_string(packet['name'])},")
        out.append(f"    cn: {ts_string(packet['cn'])},")
        out.append(f"    layer: {ts_string(packet['layer'])},")
        out.append(f"    section: {ts_string(packet['section'])},")
        out.append(f"    page: {packet['page']},")
        out.append(f"    summary: {ts_string(packet['summary'])},")
        out.append('    auto: true,')
        out.append('    fields: [')
        for field in packet['fields']:
            parts = [f"name: {ts_string(field['name'])}", f"cn: {ts_string(field['cn'])}", f"bits: {field['bits']}"]
            if field.get('variable'):
                parts.append('variable: true')
                parts.append('show: 32')
            if field.get('unknown'):
                parts.append('unknown: true')
            if field.get('value'):
                parts.append(f"value: {ts_string(field['value'])}")
            parts.append(f"desc: {ts_string(field['desc'])}")
            parts.append(f"lengthSource: {ts_string(field['source'])}")
            out.append('      { ' + ', '.join(parts) + ' },')
        out.append('    ],')
        out.append('    stack: [' + ', '.join(ts_string(s) for s in packet['stack']) + '],')
        out.append('  },')
    out.append('];')
    out.append('')
    return '\n'.join(out)


def main():
    report = '--report' in sys.argv
    overrides = json.load(open(OVERRIDES, encoding='utf-8')) if os.path.exists(OVERRIDES) else {}
    reviewed = overrides.get('reviewed', {})
    lines = load_lines()
    lexicon = build_lexicon(lines, overrides.get('vocabulary', []))
    sections = index_sections(lines)
    packets = []
    counts = {'table': 0, 'diagram': 0, 'standard': 0, 'unknown': 0}
    for section in sections:
        num = section['num']
        if num in reviewed:
            continue
        layer = LAYER_BY_CHAPTER[num.split('.')[0]]
        fields, diagram_count, table_count = extract_section(section, lexicon)
        name, cn = split_title(section['title'])
        summary = ''
        for line in section['body'][:12]:
            s = line.strip()
            if not s:
                if summary:
                    break
                continue
            if CAPTION.match(line) or is_art(line) or s in ('报文格式', '帧格式', '封装格式', '协议简介及报文封装格式'):
                break
            summary += s
        if len(summary) > 120:
            summary = summary[:120] + '…'
        stack = STACK_OVERRIDES.get(num, default_stack(num, layer))
        packet = {'id': num, 'name': name, 'cn': cn, 'layer': layer, 'section': num, 'page': section['page'], 'summary': summary, 'stack': stack}
        packet, fields = apply_overrides(num, packet, fields, overrides)
        for field in fields:
            counts[field['source']] = counts.get(field['source'], 0) + 1
        packet['fields'] = fields
        packets.append(packet)
        if report:
            sources = ''.join(f"{field['source'][0]}{field['bits']} " for field in fields)
            print(f"{num:9s} {packet['name'][:26]:26s} fig={diagram_count} tab={table_count} f={len(fields):3d} | {sources}")
    with open(OUT, 'w', encoding='utf-8') as handle:
        handle.write(emit(packets))
    print(f'wrote {len(packets)} packets to {os.path.relpath(OUT, ROOT)}; fields by source: {counts}')


if __name__ == '__main__':
    main()
