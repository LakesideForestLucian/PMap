// P0 临时的最小读取：只取项目名和第一张卡。P1a 的 model/validate.ts 完成后替换掉。

export interface MinimalCard {
  title: string;
  typeName: string;
  color: string;
}

export interface MinimalProject {
  name: string;
  firstCard: MinimalCard | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseProjectJson(text: string, source: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`无法解析 ${source} 中的项目 JSON：${reason}`);
  }
}

export function readMinimalProject(data: unknown): MinimalProject {
  if (!isRecord(data) || typeof data.name !== 'string' || !Array.isArray(data.diagrams)) {
    throw new Error('项目 JSON 缺少 name（文字）或 diagrams（数组）');
  }
  const diagram = data.diagrams.find((d) => isRecord(d) && d.id === data.homeDiagramId) ?? data.diagrams[0];
  const node = isRecord(diagram) && Array.isArray(diagram.nodes) ? diagram.nodes[0] : undefined;
  if (!isRecord(node) || typeof node.title !== 'string') {
    return { name: data.name, firstCard: null };
  }
  const cardTypes = Array.isArray(data.cardTypes) ? data.cardTypes : [];
  const cardType = cardTypes.find((t) => isRecord(t) && t.id === node.typeId);
  const isTypeValid = isRecord(cardType) && typeof cardType.name === 'string' && typeof cardType.color === 'string';
  return {
    name: data.name,
    firstCard: {
      title: node.title,
      typeName: isTypeValid ? String(cardType.name) : '未知卡型',
      color: isTypeValid ? String(cardType.color) : '#8a8f98',
    },
  };
}
