import sample from '../../线索获取与分配.pmap.json';
import type { Project } from './types';

/** 真实样例的深拷贝，测试里可以随意修改。 */
export function loadSample(): Project {
  return structuredClone(sample) as unknown as Project;
}

/**
 * 三张卡的小样例：
 * - judge（有分支 ok/ng）→ done（ok）、→ archive（ng），外加 judge 上边出左边进的待定自环；
 * - 条目 child 的上级是 group，judge 引用 child。
 */
export function makeTinyProject(): Project {
  return {
    schemaVersion: 1,
    id: 'tiny',
    name: '小样例',
    homeDiagramId: 'd1',
    tables: [
      {
        id: 'catalog',
        name: '功能清单',
        items: [
          { id: 'group', name: '分组' },
          { id: 'child', code: 'X01', name: '功能', parentId: 'group' },
        ],
      },
    ],
    cardTypes: [
      {
        id: 'biz',
        name: '业务操作',
        color: '#7792b2',
        badge: '业务',
        fields: [
          { id: 'feature', label: '功能', type: 'ref', tableId: 'catalog', multiple: true },
          { id: 'outcomes', label: '结果', type: 'branches' },
        ],
        displayFields: ['feature', 'outcomes'],
      },
      { id: 'plain', name: '结果', color: '#8a8f98', badge: '结果', fields: [], displayFields: [] },
    ],
    edgeTypes: [
      { id: 'flow', name: '通常', color: '#1f2430', dashed: false },
      { id: 'pass', name: '通过', color: '#16a34a', dashed: false, icon: 'check' },
      { id: 'wait', name: '待定', color: '#c58d00', dashed: false, icon: 'clock' },
      { id: 'stop', name: '停止', color: '#ef4444', dashed: false, icon: 'stop' },
    ],
    diagrams: [
      {
        id: 'd1',
        name: '小图',
        views: [{ id: 'v1', name: '全部', x: 0, y: 0, width: 1000, height: 600 }],
        nodes: [
          {
            id: 'judge',
            typeId: 'biz',
            title: '判断',
            x: 0,
            y: 0,
            values: {
              feature: ['child'],
              outcomes: [
                { id: 'ok', condition: '成功', outcome: '继续', edgeTypeId: 'pass' },
                { id: 'ng', condition: '失败', outcome: '归档', edgeTypeId: 'stop' },
                { id: 'pending', condition: '待定', outcome: '再跟进', edgeTypeId: 'wait' },
              ],
            },
          },
          { id: 'done', typeId: 'plain', title: '完成', x: 500, y: 0, values: {} },
          { id: 'archive', typeId: 'plain', title: '归档', x: 500, y: 300, values: {} },
        ],
        edges: [
          { id: 'e-ok', source: 'judge', target: 'done', fromSide: 'right', toSide: 'left', sourceBranchId: 'ok' },
          { id: 'e-ng', source: 'judge', target: 'archive', fromSide: 'bottom', toSide: 'left', sourceBranchId: 'ng' },
          { id: 'e-wait', source: 'judge', target: 'judge', fromSide: 'top', toSide: 'left', sourceBranchId: 'pending' },
        ],
        paths: [
          {
            id: 'p1',
            name: '成功',
            steps: [
              { id: 's1', nodeIds: ['judge'], edgeIds: [] },
              { id: 's2', nodeIds: ['judge'], edgeIds: ['e-wait'] },
              { id: 's3', nodeIds: ['done'], edgeIds: ['e-ok'] },
            ],
          },
        ],
      },
    ],
  };
}
