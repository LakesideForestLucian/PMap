import { describe, expect, it } from 'vitest';
import { resolveEdgeType } from './derive';
import {
  changeField,
  changeNodeType,
  createId,
  deleteBranch,
  deleteCardType,
  deleteDiagram,
  deleteEdge,
  deleteEdgeType,
  deleteField,
  deleteItem,
  deleteNode,
  deleteTable,
  unbindLink,
  type OpResult,
} from './ops';
import { loadSample, makeTinyProject } from './testFixtures';
import type { Link, Project } from './types';
import { validate } from './validate';

/** 递归冻结：任何修改原对象的写法都会直接抛错。 */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function frozenSample(): Project {
  return deepFreeze(loadSample());
}

function frozenTiny(mutate?: (project: Project) => void): Project {
  const project = makeTinyProject();
  mutate?.(project);
  return deepFreeze(project);
}

function expectValid(result: OpResult) {
  expect(validate(result.project).errors).toEqual([]);
}

/** judge 的 ng 分支也连一条线到 done，和 ok 分支的 e-ok 终点相同。 */
function addSecondBranchToDone(project: Project) {
  const link: Link = { id: 'e-ng-done', source: 'judge', target: 'done', fromSide: 'bottom', toSide: 'bottom', sourceBranchId: 'ng' };
  project.diagrams[0].edges.push(link);
}

describe('删除分支（必须有的测试 7）', () => {
  it('连线改为不绑定，typeId 取分支当时的连线类型，颜色不变', () => {
    const before = frozenTiny();
    const diagram = before.diagrams[0];
    const colorBefore = resolveEdgeType(before, diagram, diagram.edges[1])?.color;

    const result = deleteBranch(before, 'd1', 'judge', 'ng');
    expect(result.status).toBe('applied');
    const link = result.project.diagrams[0].edges.find((l) => l.id === 'e-ng');
    expect(link).toMatchObject({ typeId: 'stop' });
    expect(link?.sourceBranchId).toBeUndefined();
    expect(resolveEdgeType(result.project, result.project.diagrams[0], link as Link)?.color).toBe(colorBefore);
    expect(result.impact.unboundEdgeIds).toEqual(['e-ng']);
    expectValid(result);
  });

  it('两个分支连向同一张卡，删掉分支字段时报告冲突，项目原样返回', () => {
    const before = frozenTiny(addSecondBranchToDone);
    const result = deleteField(before, 'biz', 'outcomes');
    expect(result.status).toBe('aborted');
    expect(result.project).toBe(before);
    expect(result.impact.conflicts).toHaveLength(1);
    expect(result.impact.conflicts[0].linkIds.sort()).toEqual(['e-ng-done', 'e-ok']);
    const okRefs = result.impact.conflicts[0].references.find((r) => r.linkId === 'e-ok');
    expect(okRefs?.steps).toEqual([{ diagramId: 'd1', pathId: 'p1', pathName: '成功', stepId: 's3', stepNumber: 3 }]);
  });

  it('解绑后和已有的不绑定连线重复，也报告冲突', () => {
    const before = frozenTiny((project) => {
      project.diagrams[0].edges.push({ id: 'e-plain', source: 'judge', target: 'done', fromSide: 'top', toSide: 'top', typeId: 'flow' });
    });
    const result = deleteBranch(before, 'd1', 'judge', 'ok');
    expect(result.status).toBe('aborted');
    expect(result.project).toBe(before);
    expect(result.impact.conflicts[0].linkIds.sort()).toEqual(['e-ok', 'e-plain']);
  });

  it('作者选好保留哪条后执行：另一条被删除，并从路径步骤里移除', () => {
    const before = frozenTiny(addSecondBranchToDone);
    const key = deleteField(before, 'biz', 'outcomes').impact.conflicts[0].key;
    const result = deleteField(before, 'biz', 'outcomes', { keep: { [key]: 'e-ng-done' } });
    expect(result.status).toBe('applied');
    const edgeIds = result.project.diagrams[0].edges.map((l) => l.id);
    expect(edgeIds).toContain('e-ng-done');
    expect(edgeIds).not.toContain('e-ok');
    expect(result.project.diagrams[0].paths[0].steps[2].edgeIds).toEqual([]);
    expect(result.impact.removedEdgeIds).toEqual(['e-ok']);
    expectValid(result);
  });
});

describe('删除卡片（必须有的测试 8）', () => {
  it('相关连线删除，路径步骤移除，空步骤删除，下一步标为需要复核', () => {
    const before = frozenSample();
    const result = deleteNode(before, 'lead', 'checkCall');
    const diagram = result.project.diagrams[0];
    expect(diagram.nodes.some((n) => n.id === 'checkCall')).toBe(false);
    expect(diagram.edges.some((l) => l.source === 'checkCall' || l.target === 'checkCall')).toBe(false);
    expect(result.impact.removedEdgeIds).toEqual(
      expect.arrayContaining(['e-fellow-checkcall', 'e-checkcall-wait', 'e-checkcall-consult']),
    );

    const transfer = diagram.paths.find((p) => p.id === 'p-fellow-transfer');
    expect(transfer?.steps.map((s) => s.nodeIds.join())).toEqual(['fellow', 'consult', 'manager', 'appoint', 'follow']);
    const removed = result.impact.removedSteps.filter((s) => s.pathId === 'p-fellow-transfer').map((s) => s.stepNumber);
    expect(removed).toEqual([2, 3]);
    const review = result.impact.reviewSteps.filter((s) => s.pathId === 'p-fellow-transfer');
    expect(review).toEqual([expect.objectContaining({ stepId: transfer?.steps[1].id, stepNumber: 2 })]);
    expectValid(result);
  });

  it('同一步里还有别的卡时只移除这张卡，这一步和下一步都要复核', () => {
    const before = frozenSample();
    const result = deleteNode(before, 'lead', 'identity');
    const scan = result.project.diagrams[0].paths.find((p) => p.id === 'p-scan');
    expect(scan?.steps[4].nodeIds).toEqual(['merge']);
    const review = result.impact.reviewSteps.filter((s) => s.pathId === 'p-scan').map((s) => s.stepNumber);
    expect(review).toEqual([5, 6]);
    expectValid(result);
  });
});

describe('删除连线', () => {
  it('从步骤里移除，提示影响了哪条路径的第几步', () => {
    const result = deleteEdge(frozenSample(), 'lead', 'e-checkcall-wait');
    const changed = result.impact.changedSteps.map((s) => `${s.pathId}#${s.stepNumber}`).sort();
    expect(changed).toEqual(['p-fellow-transfer#3']);
    expect(result.project.diagrams[0].paths.find((p) => p.id === 'p-fellow-transfer')?.steps[2].edgeIds).toEqual([]);
    expectValid(result);
  });
});

describe('手动解绑', () => {
  it('没有重复时直接改为不绑定，使用指定的连线类型', () => {
    const result = unbindLink(frozenTiny(), 'd1', 'e-ok', 'flow');
    expect(result.project.diagrams[0].edges[0]).toMatchObject({ id: 'e-ok', typeId: 'flow' });
    expect(result.project.diagrams[0].edges[0].sourceBranchId).toBeUndefined();
    expectValid(result);
  });

  it('解绑后重复时中止', () => {
    const before = frozenTiny((project) => {
      project.diagrams[0].edges.push({ id: 'e-plain', source: 'judge', target: 'done', fromSide: 'top', toSide: 'top', typeId: 'flow' });
    });
    expect(unbindLink(before, 'd1', 'e-ok', 'flow').project).toBe(before);
  });
});

describe('字段和卡型', () => {
  it('删除普通字段：清掉所有卡片的值，卡面显示里也去掉', () => {
    const result = deleteField(frozenSample(), 'business', 'actor');
    const business = result.project.cardTypes.find((t) => t.id === 'business');
    expect(business?.displayFields).not.toContain('actor');
    expect(result.impact.clearedValues.length).toBeGreaterThan(0);
    expect(result.project.diagrams[0].nodes.every((n) => n.typeId !== 'business' || !('actor' in n.values))).toBe(true);
    expectValid(result);
  });

  it('修改字段类型：格式不兼容时清空；格式相同只改定义', () => {
    const before = frozenSample();
    const toLong = changeField(before, 'business', { id: 'actor', label: '操作方', type: 'longtext' });
    expect(toLong.impact.clearedValues).toEqual([]);
    const toKv = changeField(before, 'business', { id: 'actor', label: '操作方', type: 'kv' });
    expect(toKv.impact.clearedValues.length).toBeGreaterThan(0);
    expectValid(toKv);
  });

  it('把分支字段改成别的类型：先解绑连线', () => {
    const result = changeField(frozenTiny(), 'biz', { id: 'outcomes', label: '结果', type: 'longtext' });
    expect(result.status).toBe('applied');
    expect(result.impact.unboundEdgeIds.sort()).toEqual(['e-ng', 'e-ok', 'e-wait']);
    expectValid(result);
  });

  it('已经有分支字段时，不能再把别的字段改成分支列表', () => {
    const before = frozenTiny((project) => {
      project.cardTypes[0].fields.push({ id: 'memo', label: '备注', type: 'text' });
    });
    const result = changeField(before, 'biz', { id: 'memo', label: '备注', type: 'branches' });
    expect(result.status).toBe('aborted');
    expect(result.project).toBe(before);
    expect(result.impact.blockers[0]).toContain('最多只能有 1 个');
  });

  it('卡片换成没有分支字段的卡型：分支连线解绑，不兼容的值清空', () => {
    const result = changeNodeType(frozenTiny(), 'd1', 'judge', 'plain');
    expect(result.status).toBe('applied');
    expect(result.impact.unboundEdgeIds.sort()).toEqual(['e-ng', 'e-ok', 'e-wait']);
    expect(result.project.diagrams[0].nodes[0].values).toEqual({});
    expectValid(result);
  });

  it('删除在用的卡型被拦下', () => {
    const before = frozenSample();
    const result = deleteCardType(before, 'api');
    expect(result.project).toBe(before);
    expect(result.impact.blockers[0]).toMatch(/张卡片在用/);
  });
});

describe('数据表和条目', () => {
  it('删除条目：报告引用的卡片；选择移除引用后校验无警告', () => {
    const before = frozenSample();
    const item = before.tables[0].items.find((i) => i.code === 'B08.01');
    if (!item) throw new Error('样例里找不到 B08.01');
    const keepRefs = deleteItem(before, 'catalog', item.id, false);
    expect(keepRefs.impact.affectedNodeIds.length).toBeGreaterThanOrEqual(2);
    expect(validate(keepRefs.project).warnings.map((w) => w.code)).toContain('dangling-item-ref');

    const removeRefs = deleteItem(before, 'catalog', item.id, true);
    expect(validate(removeRefs.project)).toMatchObject({ errors: [], warnings: [] });
  });

  it('删除有下级的条目：下级改挂到它的上级', () => {
    const before = frozenSample();
    const parent = before.tables[0].items.find((i) => i.code === 'B08');
    if (!parent) throw new Error('样例里找不到 B08');
    const result = deleteItem(before, 'catalog', parent.id, true);
    const child = result.project.tables[0].items.find((i) => i.code === 'B08.01');
    expect(child?.parentId).toBe(parent.parentId);
    expectValid(result);
  });

  it('删除仍被引用字段使用的数据表被拦下', () => {
    const before = frozenSample();
    expect(deleteTable(before, 'catalog').project).toBe(before);
  });
});

describe('连线类型和图', () => {
  it('删除在用的连线类型被拦下，没用的可以删', () => {
    const before = frozenTiny((project) => {
      project.edgeTypes.push({ id: 'unused', name: '未用', color: '#000', dashed: true });
    });
    const blocked = deleteEdgeType(before, 'stop');
    expect(blocked.project).toBe(before);
    expect(blocked.impact.blockers[0]).toContain('1 个分支');
    const result = deleteEdgeType(before, 'unused');
    expect(result.project.edgeTypes.map((t) => t.id)).not.toContain('unused');
  });

  it('不能删除首页图；删除其他图时清掉指向它的专题入口', () => {
    const before = frozenTiny((project) => {
      project.diagrams.push({ id: 'd2', name: '专题', views: [], nodes: [], edges: [], paths: [] });
      project.diagrams[0].nodes[1].openDiagramId = 'd2';
    });
    expect(deleteDiagram(before, 'd1').project).toBe(before);
    const result = deleteDiagram(before, 'd2');
    expect(result.project.diagrams[0].nodes[1].openDiagramId).toBeUndefined();
    expect(result.impact.affectedNodeIds).toEqual(['done']);
    expect(validate(result.project)).toMatchObject({ errors: [], warnings: [] });
  });
});

describe('不修改原对象（必须有的测试 9）', () => {
  it('所有操作在输入被冻结时都能正常运行', () => {
    const sample = frozenSample();
    const tiny = frozenTiny(addSecondBranchToDone);
    const results = [
      deleteNode(sample, 'lead', 'merge'),
      deleteEdge(sample, 'lead', 'e-check-merge'),
      deleteBranch(sample, 'lead', 'checkCall', 'pending'),
      deleteField(sample, 'system', 'outcomes'),
      changeField(sample, 'api', { id: 'exchange', label: '交换内容', type: 'longtext' }),
      changeNodeType(sample, 'lead', 'merge', 'result'),
      deleteItem(sample, 'catalog', sample.tables[0].items[5].id, true),
      deleteEdgeType(tiny, 'flow'),
      deleteField(tiny, 'biz', 'outcomes'),
    ];
    for (const result of results) expect(['applied', 'aborted']).toContain(result.status);
  });

  it('中止时返回原对象本身，成功时返回新对象', () => {
    const before = frozenTiny(addSecondBranchToDone);
    expect(deleteField(before, 'biz', 'outcomes').project).toBe(before);
    expect(deleteNode(before, 'd1', 'archive').project).not.toBe(before);
  });
});

describe('ID 生成', () => {
  it('带前缀、不和已有 ID 重复', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 500; i += 1) {
      const id = createId('n', taken);
      expect(id).toMatch(/^n-[a-z0-9]{6}$/);
      expect(taken.has(id)).toBe(false);
      taken.add(id);
    }
  });
});
