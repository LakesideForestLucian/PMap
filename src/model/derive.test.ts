import { describe, expect, it } from 'vitest';
import {
  getItemReferrers,
  getPathHighlight,
  getPlaybackEmphasis,
  getStepAsPath,
  getStepCandidateEdgeIds,
  getTableHighlight,
  resolveEdgeType,
} from './derive';
import { loadSample, makeTinyProject } from './testFixtures';
import type { Diagram, Path, Project } from './types';
import { validate } from './validate';

function findPath(diagram: Diagram, pathId: string): Path {
  const path = diagram.paths.find((p) => p.id === pathId);
  if (!path) throw new Error(`样例里找不到路径 ${pathId}`);
  return path;
}

function litItemsByPath(project: Project): Record<string, string[]> {
  const diagram = project.diagrams[0];
  return Object.fromEntries(
    diagram.paths.map((path) => [path.id, [...getTableHighlight(project, diagram, path, 'catalog').litItemIds].sort()]),
  );
}

describe('连线样式', () => {
  it('绑定分支的连线取分支的连线类型；没绑定的取自己的 typeId', () => {
    const project = makeTinyProject();
    const diagram = project.diagrams[0];
    expect(resolveEdgeType(project, diagram, diagram.edges[0])?.name).toBe('通过');
    expect(resolveEdgeType(project, diagram, diagram.edges[1])?.name).toBe('停止');
    const unbound = { id: 'u', source: 'done', target: 'archive', fromSide: 'bottom' as const, toSide: 'top' as const, typeId: 'flow' };
    expect(resolveEdgeType(project, diagram, unbound)?.name).toBe('通常');
  });

  it('改分支的连线类型，绑定它的连线跟着变', () => {
    const project = makeTinyProject();
    const diagram = project.diagrams[0];
    (diagram.nodes[0].values.outcomes as { edgeTypeId: string }[])[0].edgeTypeId = 'wait';
    expect(resolveEdgeType(project, diagram, diagram.edges[0])?.name).toBe('待定');
  });
});

describe('每一步的候选连线（F7.4）', () => {
  const sample = loadSample();
  const diagram = sample.diagrams[0];

  it('「Fellow 确认失败」第 2 步没有自环 e-checkcall-wait', () => {
    const candidates = getStepCandidateEdgeIds(diagram, findPath(diagram, 'p-fellow-archive'), 1);
    expect(candidates).not.toContain('e-checkcall-wait');
  });

  it('「Fellow 待定后转店」第 3 步有自环 e-checkcall-wait', () => {
    const candidates = getStepCandidateEdgeIds(diagram, findPath(diagram, 'p-fellow-transfer'), 2);
    expect(candidates).toContain('e-checkcall-wait');
  });

  it('「扫码留资」第 2 步有同一步内部的连线 e-contract-receive', () => {
    const candidates = getStepCandidateEdgeIds(diagram, findPath(diagram, 'p-scan'), 1);
    expect(candidates).toContain('e-contract-receive');
  });

  it('样例每一步保存的连线都在候选里', () => {
    for (const path of diagram.paths) {
      path.steps.forEach((step, index) => {
        const candidates = getStepCandidateEdgeIds(diagram, path, index);
        for (const edgeId of step.edgeIds) expect(candidates, `${path.id} 第 ${index + 1} 步`).toContain(edgeId);
      });
    }
  });

  it('小样例：第 1 步没有自环，第 2 步有；超出范围返回空', () => {
    const tiny = makeTinyProject().diagrams[0];
    const path = tiny.paths[0];
    expect(getStepCandidateEdgeIds(tiny, path, 0)).toEqual([]);
    expect(getStepCandidateEdgeIds(tiny, path, 1)).toEqual(['e-wait']);
    expect(getStepCandidateEdgeIds(tiny, path, 2)).toEqual(['e-ok']);
    expect(getStepCandidateEdgeIds(tiny, path, 9)).toEqual([]);
  });
});

describe('整条路径高亮', () => {
  it('卡片和连线分别取所有步骤的并集', () => {
    const highlight = getPathHighlight(makeTinyProject().diagrams[0].paths[0]);
    expect([...highlight.nodeIds].sort()).toEqual(['done', 'judge']);
    expect([...highlight.edgeIds].sort()).toEqual(['e-ok', 'e-wait']);
  });
});

describe('清单点亮和计数（F8.2–F8.4）', () => {
  it('7 条路径的计数分别是 8、6、4、7、5、3、4', () => {
    const sample = loadSample();
    const diagram = sample.diagrams[0];
    const counts = diagram.paths.map((path) => getTableHighlight(sample, diagram, path, 'catalog').count);
    expect(diagram.paths.map((path) => path.id)).toEqual([
      'p-scan', 'p-repeat', 'p-retry', 'p-store', 'p-fellow-transfer', 'p-fellow-archive', 'p-expert-archive',
    ]);
    expect(counts).toEqual([8, 6, 4, 7, 5, 3, 4]);
  });

  it('上级只提示「下含相关项」，不点亮也不计数', () => {
    const project = makeTinyProject();
    const diagram = project.diagrams[0];
    const highlight = getTableHighlight(project, diagram, diagram.paths[0], 'catalog');
    expect([...highlight.litItemIds]).toEqual(['child']);
    expect([...highlight.ancestorItemIds]).toEqual(['group']);
    expect(highlight.count).toBe(1);
  });

  it('上级本身也被直接引用时，算点亮，不再算「下含相关项」', () => {
    const project = makeTinyProject();
    const diagram = project.diagrams[0];
    diagram.nodes[0].values.feature = ['child', 'group'];
    const highlight = getTableHighlight(project, diagram, diagram.paths[0], 'catalog');
    expect(highlight.count).toBe(2);
    expect(highlight.ancestorItemIds.size).toBe(0);
  });

  it('同一张卡在多步出现、失效引用，都不重复计数；卡面不显示的引用字段也参与', () => {
    const project = makeTinyProject();
    const diagram = project.diagrams[0];
    project.cardTypes[0].displayFields = ['outcomes'];
    diagram.nodes[0].values.feature = ['child', 'gone'];
    const highlight = getTableHighlight(project, diagram, diagram.paths[0], 'catalog');
    expect(highlight.count).toBe(1);
  });

  it('不在路径里的卡片不参与点亮', () => {
    const project = makeTinyProject();
    const diagram = project.diagrams[0];
    const path: Path = { id: 'p2', name: '只有完成', steps: [{ id: 's1', nodeIds: ['done'], edgeIds: [] }] };
    expect(getTableHighlight(project, diagram, path, 'catalog').count).toBe(0);
  });
});

describe('播放时的突出程度', () => {
  const sample = loadSample();
  const diagram = sample.diagrams[0];
  const transfer = findPath(diagram, 'p-fellow-transfer');

  it('没选路径时全部正常显示', () => {
    const emphasis = getPlaybackEmphasis(diagram, undefined, null);
    expect(emphasis.nodes.size).toBe(0);
    expect(emphasis.edges.size).toBe(0);
  });

  it('整条路径：路径内为 path，其余为 dim', () => {
    const emphasis = getPlaybackEmphasis(diagram, transfer, null);
    expect(emphasis.nodes.get('checkCall')).toBe('path');
    expect(emphasis.edges.get('e-checkcall-wait')).toBe('path');
    expect(emphasis.nodes.get('event')).toBe('dim');
    expect(emphasis.nodes.size).toBe(30);
    expect(emphasis.edges.size).toBe(34);
  });

  it('「Fellow 待定后转店」：Fellow 跟进卡第 2、3 步都是当前步；第 3 步强调黄线，第 4 步强调绿线', () => {
    const step2 = getPlaybackEmphasis(diagram, transfer, 1);
    expect(step2.nodes.get('checkCall')).toBe('current');
    expect(step2.nodes.get('fellow')).toBe('walked');
    expect(step2.nodes.get('consult')).toBe('dim');

    const step3 = getPlaybackEmphasis(diagram, transfer, 2);
    expect(step3.nodes.get('checkCall')).toBe('current');
    expect(step3.edges.get('e-checkcall-wait')).toBe('current');
    expect(step3.edges.get('e-fellow-checkcall')).toBe('walked');

    const step4 = getPlaybackEmphasis(diagram, transfer, 3);
    expect(step4.edges.get('e-checkcall-consult')).toBe('current');
    expect(step4.edges.get('e-checkcall-wait')).toBe('walked');
    expect(step4.nodes.get('checkCall')).toBe('walked');
    expect(step4.nodes.get('consult')).toBe('current');
  });
});

describe('当前步涉及的条目、引用条目的卡片', () => {
  it('单步的条目是整条路径条目的子集', () => {
    const sample = loadSample();
    const diagram = sample.diagrams[0];
    for (const path of diagram.paths) {
      const whole = getTableHighlight(sample, diagram, path, 'catalog').litItemIds;
      path.steps.forEach((_, index) => {
        const step = getTableHighlight(sample, diagram, getStepAsPath(path, index), 'catalog').litItemIds;
        for (const itemId of step) expect(whole.has(itemId)).toBe(true);
      });
    }
  });

  it('同一条目被两张卡引用时，两张卡都能定位到', () => {
    const sample = loadSample();
    const diagram = sample.diagrams[0];
    const path = findPath(diagram, 'p-fellow-transfer');
    const item = sample.tables[0].items.find((i) => i.code === 'B08.01');
    if (!item) throw new Error('样例里找不到 B08.01');
    const referrers = getItemReferrers(sample, diagram, path, 'catalog', item.id);
    expect(referrers.length).toBeGreaterThanOrEqual(2);
    expect(referrers).toContain('checkCall');
  });
});

describe('改名不断引用', () => {
  it('修改 B08.01 的编号、名称、上级后，各路径点亮的条目 ID 不变，校验仍然通过', () => {
    const sample = loadSample();
    const before = litItemsByPath(sample);
    const item = sample.tables[0].items.find((i) => i.code === 'B08.01');
    if (!item) throw new Error('样例里找不到 B08.01');
    const newParent = sample.tables[0].items.find((i) => i.parentId === undefined && i.id !== item.id);
    if (!newParent) throw new Error('样例里找不到可作为新上级的顶层条目');

    Object.assign(item, { code: 'B08.99', name: '改过名的外呼', parentId: newParent.id });

    expect(litItemsByPath(sample)).toEqual(before);
    expect(Object.values(before).some((ids) => ids.includes(item.id))).toBe(true);
    const result = validate(sample);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });
});
