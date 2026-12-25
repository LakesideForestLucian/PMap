import { describe, expect, it } from 'vitest';
import { loadSample, makeTinyProject } from './testFixtures';
import type { Side } from './types';
import { validate, type IssueCode } from './validate';

function errorCodes(input: unknown): IssueCode[] {
  return validate(input).errors.map((issue) => issue.code);
}

function warningCodes(input: unknown): IssueCode[] {
  return validate(input).warnings.map((issue) => issue.code);
}

describe('样例和小样例', () => {
  it('真实样例：0 个错误、0 个警告', () => {
    const result = validate(loadSample());
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.project?.name).toBe('八爪鱼 · 线索获取、分配与跟进');
  });

  it('小样例：0 个错误、0 个警告', () => {
    const result = validate(makeTinyProject());
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });
});

describe('结构检查', () => {
  it('不是对象、缺字段、类型不对都报具体位置', () => {
    expect(errorCodes(null)).toEqual(['shape']);
    const project = makeTinyProject() as unknown as Record<string, unknown>;
    delete project.name;
    const messages = validate(project).errors.map((issue) => issue.message);
    expect(messages).toEqual(['项目缺少 name']);
  });

  it('嵌套对象的错误带上所在图和连线', () => {
    const project = makeTinyProject();
    (project.diagrams[0].edges[0] as { fromSide: string }).fromSide = 'middle';
    expect(validate(project).errors[0].message).toBe(
      '图 d1的连线 e-ok的 fromSide 不能是「middle」，可选值：top、right、bottom、left',
    );
  });

  it('不支持的 schemaVersion 拒绝打开', () => {
    const project = { ...makeTinyProject(), schemaVersion: 2 };
    expect(errorCodes(project)).toEqual(['shape']);
  });

  it('结构有错时不返回 project，也不做后续语义检查', () => {
    const project = makeTinyProject() as unknown as { diagrams: unknown };
    project.diagrams = 'oops';
    const result = validate(project);
    expect(result.project).toBeNull();
    expect(result.errors.map((issue) => issue.code)).toEqual(['shape']);
  });
});

describe('ID 唯一范围', () => {
  it('两条路径都有 s1 可以通过', () => {
    const sample = loadSample();
    const stepIds = sample.diagrams[0].paths.map((path) => path.steps[0].id);
    expect(new Set(stepIds).size).toBe(1);
    expect(stepIds[0]).toBe('s1');
    expect(errorCodes(sample)).toEqual([]);
  });

  it('同一张图里有两条 e1 报错，错误信息带图名', () => {
    const project = makeTinyProject();
    project.diagrams[0].edges[0].id = 'e1';
    project.diagrams[0].edges[1].id = 'e1';
    project.diagrams[0].paths[0].steps[2].edgeIds = ['e1'];
    const result = validate(project);
    expect(result.errors).toEqual([{ code: 'duplicate-id', message: '图『小图』里的连线 ID「e1」重复' }]);
  });

  it('不同卡型可以有同名字段，同一卡型不行', () => {
    const project = makeTinyProject();
    project.cardTypes[1].fields = [{ id: 'feature', label: '功能', type: 'text' }];
    expect(errorCodes(project)).toEqual([]);
    project.cardTypes[1].fields.push({ id: 'feature', label: '功能2', type: 'text' });
    expect(errorCodes(project)).toEqual(['duplicate-id']);
  });

  it('同一张卡里分支 ID 重复报错', () => {
    const project = makeTinyProject();
    const branches = project.diagrams[0].nodes[0].values.outcomes as { id: string }[];
    branches[1].id = 'ok';
    expect(errorCodes(project)).toContain('duplicate-id');
  });
});

describe('数据表', () => {
  it('编号重复、上级不存在、上级成环', () => {
    const project = makeTinyProject();
    const items = project.tables[0].items;
    items.push({ id: 'dup', code: 'X01', name: '重复编号' });
    items.push({ id: 'orphan', name: '孤儿', parentId: 'nowhere' });
    items[0].parentId = 'child';
    expect(errorCodes(project).sort()).toEqual(['duplicate-code', 'missing-ref', 'parent-cycle']);
  });
});

describe('卡型', () => {
  it('超过一个分支列表字段、卡面显示不存在的字段、引用不存在的表', () => {
    const project = makeTinyProject();
    const biz = project.cardTypes[0];
    biz.fields.push({ id: 'more', label: '更多', type: 'branches' });
    biz.fields.push({ id: 'ext', label: '外部', type: 'ref', tableId: 'nope', multiple: false });
    biz.displayFields.push('ghost');
    expect(errorCodes(project).sort()).toEqual(['branches-field-count', 'missing-ref', 'missing-ref']);
  });
});

describe('卡片', () => {
  it('卡型不存在、字段值格式不对', () => {
    const project = makeTinyProject();
    project.diagrams[0].nodes[1].typeId = 'ghost';
    project.diagrams[0].nodes[0].values.feature = 'child';
    expect(errorCodes(project).sort()).toEqual(['missing-ref', 'value-shape']);
  });

  it('失效引用、专题入口失效、未定义字段的值只是警告', () => {
    const project = makeTinyProject();
    const judge = project.diagrams[0].nodes[0];
    judge.values.feature = ['child', 'gone'];
    judge.values.legacy = '旧字段';
    judge.openDiagramId = 'nowhere';
    const result = validate(project);
    expect(result.errors).toEqual([]);
    expect(result.project).not.toBeNull();
    expect(result.warnings.map((issue) => issue.code).sort()).toEqual([
      'dangling-item-ref',
      'dangling-open-diagram',
      'unknown-value-field',
    ]);
  });

  it('分支的连线类型不存在', () => {
    const project = makeTinyProject();
    (project.diagrams[0].nodes[0].values.outcomes as { edgeTypeId: string }[])[0].edgeTypeId = 'ghost';
    expect(errorCodes(project)).toEqual(['missing-ref']);
  });
});

describe('连线', () => {
  it('指向不存在的卡片，报具体的图、连线和卡片', () => {
    const project = makeTinyProject();
    project.diagrams[0].edges[0].target = 'n99';
    expect(validate(project).errors).toContainEqual({
      code: 'missing-ref',
      message: '图『小图』的连线 e-ok的终点指向不存在的卡片 n99',
    });
  });

  it('分支和类型必须二选一', () => {
    const project = makeTinyProject();
    project.diagrams[0].edges[0].typeId = 'flow';
    expect(errorCodes(project)).toEqual(['link-binding']);
    delete project.diagrams[0].edges[0].typeId;
    delete project.diagrams[0].edges[0].sourceBranchId;
    expect(errorCodes(project)).toEqual(['link-binding']);
  });

  it('绑定的分支在起点卡片上不存在', () => {
    const project = makeTinyProject();
    project.diagrams[0].edges[0].sourceBranchId = 'ghost';
    expect(errorCodes(project)).toEqual(['missing-ref']);
  });

  it('起点卡型没有分支字段却绑定了分支', () => {
    const project = makeTinyProject();
    project.diagrams[0].edges.push({
      id: 'e-x', source: 'done', target: 'archive', fromSide: 'bottom', toSide: 'top', sourceBranchId: 'ok',
    });
    expect(errorCodes(project)).toEqual(['missing-ref']);
  });

  it('判重：同起点、同分支、同终点报错；不同分支连同一张卡可以', () => {
    const project = makeTinyProject();
    const edges = project.diagrams[0].edges;
    edges.push({ id: 'e-ng2', source: 'judge', target: 'done', fromSide: 'bottom', toSide: 'bottom', sourceBranchId: 'ng' });
    expect(errorCodes(project)).toEqual([]);
    edges.push({ id: 'e-ok2', source: 'judge', target: 'done', fromSide: 'top', toSide: 'top', sourceBranchId: 'ok' });
    expect(errorCodes(project)).toEqual(['duplicate-link']);
  });

  it('没绑定分支的两条同向连线也算重复', () => {
    const project = makeTinyProject();
    const edges = project.diagrams[0].edges;
    edges.push({ id: 'f1', source: 'done', target: 'archive', fromSide: 'bottom', toSide: 'top', typeId: 'flow' });
    edges.push({ id: 'f2', source: 'done', target: 'archive', fromSide: 'left', toSide: 'left', typeId: 'stop' });
    expect(errorCodes(project)).toEqual(['duplicate-link']);
  });
});

describe('自环的连接边（F5.2）', () => {
  const ADJACENT: [Side, Side][] = [
    ['top', 'left'], ['top', 'right'], ['right', 'top'], ['right', 'bottom'],
    ['bottom', 'right'], ['bottom', 'left'], ['left', 'bottom'], ['left', 'top'],
  ];
  const INVALID: [Side, Side][] = [
    ['top', 'top'], ['right', 'right'], ['bottom', 'bottom'], ['left', 'left'],
    ['top', 'bottom'], ['bottom', 'top'], ['left', 'right'], ['right', 'left'],
  ];

  function withSelfLoopSides(fromSide: Side, toSide: Side) {
    const project = makeTinyProject();
    Object.assign(project.diagrams[0].edges[2], { fromSide, toSide });
    return project;
  }

  it.each(ADJACENT)('相邻两边 %s → %s 可以通过', (fromSide, toSide) => {
    expect(errorCodes(withSelfLoopSides(fromSide, toSide))).toEqual([]);
  });

  it.each(INVALID)('同边或对边 %s → %s 报错', (fromSide, toSide) => {
    expect(errorCodes(withSelfLoopSides(fromSide, toSide))).toEqual(['self-loop-sides']);
  });

  it('不是自环的连线，同边进出不受限制', () => {
    const project = makeTinyProject();
    Object.assign(project.diagrams[0].edges[0], { fromSide: 'top', toSide: 'top' });
    expect(errorCodes(project)).toEqual([]);
  });
});

describe('路径步骤（软问题）', () => {
  it('步骤里的卡片、连线已不存在', () => {
    const project = makeTinyProject();
    project.diagrams[0].paths[0].steps[2].nodeIds.push('ghost');
    project.diagrams[0].paths[0].steps[2].edgeIds.push('e-ghost');
    expect(errorCodes(project)).toEqual([]);
    expect(warningCodes(project).sort()).toEqual(['step-missing-edge', 'step-missing-node']);
  });

  it('自环出现在第一次进入那一步，给出警告', () => {
    const project = makeTinyProject();
    project.diagrams[0].paths[0].steps[0].edgeIds = ['e-wait'];
    const warnings = validate(project).warnings;
    expect(warnings).toEqual([
      {
        code: 'step-edge-not-allowed',
        message: '图『小图』的路径『成功』第 1 步的连线 e-wait 不满足高亮规则：回到本卡的连线要求这张卡同时出现在上一步和这一步',
      },
    ]);
  });

  it('非自环连线的起点不在上一步或这一步，给出警告', () => {
    const project = makeTinyProject();
    project.diagrams[0].paths[0].steps[2].edgeIds.push('e-ng');
    expect(warningCodes(project)).toEqual(['step-edge-not-allowed']);
  });
});
