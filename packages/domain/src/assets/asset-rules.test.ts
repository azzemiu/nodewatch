import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { AssetType, WorkspaceRole } from '@nodewatch/shared';
import { permissionsOf } from '../workspace-permissions.js';
import {
  ASSET_FIELD_PERMISSIONS,
  ASSET_FILTER_PERMISSIONS,
  ASSET_SORT_PERMISSIONS,
  forbiddenFilters,
  searchFields,
} from './asset-access.js';
import {
  ASSET_EVENT_PERMISSIONS,
  assetChangeEvents,
  type AssetState,
  visibleFields,
} from './asset-history.js';
import { archiveChange, isEditable } from './asset-lifecycle.js';
import { canRelate, RELATIONSHIP_TYPES, relationshipEnds } from './asset-relationships.js';
import { ASSET_TYPES, categoryOf } from './asset-types.js';

const TYPES = Object.keys(ASSET_TYPES) as AssetType[];

describe('access', () => {
  /** The approved list, written out and not derived from the code. */
  const VIEWER_SEES = [
    ...['id', 'inventoryNumber', 'name', 'type', 'status', 'statusChangedAt', 'criticality'],
    ...['environment', 'responsible', 'createdAt', 'updatedAt', 'archivedAt', 'version'],
  ];
  const fields = Object.entries(ASSET_FIELD_PERMISSIONS);

  test('a Viewer sees only the approved fields, and everybody else sees all', () => {
    const seenBy = (role: WorkspaceRole) =>
      fields.filter(([, needed]) => permissionsOf(role).includes(needed)).map(([name]) => name);
    assert.deepEqual(seenBy('VIEWER').sort(), [...VIEWER_SEES].sort());
    for (const role of ['OWNER', 'ADMIN', 'MEMBER'] as const) {
      assert.equal(seenBy(role).length, fields.length, role);
    }
  });

  test('a Viewer cannot filter by hidden values, not even with an empty filter', () => {
    const viewer = permissionsOf('VIEWER');
    assert.deepEqual(forbiddenFilters({ search: 'x', location: 'x', tag: [] }, viewer), [
      'location',
      'tag',
    ]);
    assert.deepEqual(forbiddenFilters({ search: 'x', responsible: 'NOBODY' }, viewer), []);
    assert.deepEqual(forbiddenFilters({ location: 'x', tag: ['x'] }, permissionsOf('MEMBER')), []);
    assert.equal(Object.keys(ASSET_FILTER_PERMISSIONS).length, 10);
  });

  test('the search of a Viewer looks only at the name and the number', () => {
    assert.deepEqual(searchFields(permissionsOf('VIEWER')), ['name', 'inventoryNumber']);
    assert.equal(searchFields(permissionsOf('MEMBER')).length, 7);
  });

  test('a Viewer can use every order, because none reveals a hidden value', () => {
    for (const [field, permission] of Object.entries(ASSET_SORT_PERMISSIONS)) {
      assert.ok(VIEWER_SEES.includes(field), field);
      assert.ok(permissionsOf('VIEWER').includes(permission), field);
    }
  });

  test('whoever may change assets sees their details, so answers and errors may name them', () => {
    for (const role of ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] as const) {
      const permissions = permissionsOf(role);
      if (permissions.includes('assets:manage')) {
        assert.ok(permissions.includes('assets:view-details'), role);
      }
    }
  });

  test('a Viewer sees neither places nor relationships in the history', () => {
    const hidden = Object.entries(ASSET_EVENT_PERMISSIONS)
      .filter(([, permission]) => !permissionsOf('VIEWER').includes(permission))
      .map(([type]) => type);
    assert.deepEqual(hidden, [
      'ASSET_LOCATION_CHANGED',
      'RELATIONSHIP_ADDED',
      'RELATIONSHIP_REMOVED',
    ]);
    const hiddenFields = ['serialNumber', 'externalInventoryNumber'] as const;
    assert.deepEqual(visibleFields(['name', ...hiddenFields], permissionsOf('VIEWER')), {
      fields: ['name'],
      hasHiddenFields: true,
    });
    assert.deepEqual(visibleFields(['name', 'serialNumber'], permissionsOf('MEMBER')), {
      fields: ['name', 'serialNumber'],
      hasHiddenFields: false,
    });
  });
});

describe('archiving', () => {
  const now = new Date('2026-12-29T00:00:00Z');
  test('an archived asset cannot be changed until it is restored', () => {
    assert.equal(isEditable({ archivedAt: null }), true);
    assert.equal(isEditable({ archivedAt: now }), false);
  });
  test('only archiving changes, and repeating it does nothing', () => {
    assert.deepEqual(archiveChange({ archivedAt: null }, true, now), { archivedAt: now });
    assert.deepEqual(archiveChange({ archivedAt: now }, false, now), { archivedAt: null });
    assert.equal(archiveChange({ archivedAt: now }, true, new Date()), null);
    assert.equal(archiveChange({ archivedAt: null }, false, now), null);
  });
});

describe('relationships', () => {
  const [a, b] = ['00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b'];

  test('directed ones follow the direction, and connections have one form', () => {
    const forward = { sourceId: a, targetId: b };
    assert.deepEqual(relationshipEnds('RUNS_ON', 'OUTGOING', a, b), forward);
    assert.deepEqual(relationshipEnds('RUNS_ON', 'INCOMING', b, a), forward);
    assert.deepEqual(relationshipEnds('RUNS_ON', 'OUTGOING', b, a), { sourceId: b, targetId: a });
    for (const direction of ['OUTGOING', 'INCOMING'] as const) {
      assert.deepEqual(relationshipEnds('CONNECTED_TO', direction, a, b), forward);
      assert.deepEqual(relationshipEnds('CONNECTED_TO', direction, b, a), forward);
    }
  });

  test('an asset is not related to itself, also in another spelling', () => {
    assert.equal(relationshipEnds('DEPENDS_ON', 'OUTGOING', a, a.toUpperCase()), null);
  });

  test('only a relationship without a direction has the same label on both sides', () => {
    for (const { label, reverseLabel, isDirected } of Object.values(RELATIONSHIP_TYPES)) {
      assert.equal(label !== reverseLabel, isDirected);
    }
  });

  test('the combinations match the approved table', () => {
    for (const source of TYPES) {
      for (const target of TYPES) {
        const [from, to] = [categoryOf(source), categoryOf(target)];
        assert.equal(canRelate('DEPENDS_ON', source, target), true);
        assert.equal(canRelate('PART_OF', source, target), true);
        assert.equal(
          canRelate('RUNS_ON', source, target),
          ['VIRTUAL', 'SERVICE'].includes(from) && ['HARDWARE', 'VIRTUAL'].includes(to),
        );
        assert.equal(canRelate('CONNECTED_TO', source, target), ![from, to].includes('SERVICE'));
      }
    }
  });
});

describe('history', () => {
  const state: AssetState = {
    name: 'Portal',
    type: 'WEBSITE',
    environment: null,
    externalInventoryNumber: null,
    description: null,
    manufacturer: null,
    model: null,
    serialNumber: null,
    specs: { software: 'nginx', softwareVersion: '1' },
    addresses: [
      { kind: 'URL', value: 'https://a.test/', port: null, label: null },
      { kind: 'URL', value: 'https://b.test/', port: null, label: null },
    ],
    tagIds: ['1', '2'],
    status: 'ACTIVE',
    criticality: 'MEDIUM',
    responsibleId: 'x',
    locationId: null,
  };

  test('the same content in another order of keys and tags is no change', () => {
    const same = {
      ...state,
      tagIds: ['2', '1'],
      specs: { softwareVersion: '1', software: 'nginx' },
    };
    assert.deepEqual(assetChangeEvents(state, same), []);
  });

  test('another primary address is a change', () => {
    const [event] = assetChangeEvents(state, { ...state, addresses: state.addresses.toReversed() });
    assert.deepEqual(event, { type: 'ASSET_UPDATED', metadata: { fields: ['addresses'] } });
  });

  test('one request creates one event of each type, without entered texts', () => {
    const next: AssetState = {
      ...state,
      name: 'Secret name',
      externalInventoryNumber: 'Secret number',
      description: 'Secret text',
      status: 'RETIRED',
      criticality: 'LOW',
      responsibleId: null,
      locationId: 'place',
    };
    const events = assetChangeEvents(state, next);
    assert.deepEqual(events, [
      {
        type: 'ASSET_UPDATED',
        metadata: { fields: ['name', 'externalInventoryNumber', 'description'] },
      },
      {
        type: 'ASSET_RESPONSIBLE_CHANGED',
        metadata: { previousId: 'x', responsibleId: null, reason: 'REQUESTED' },
      },
      { type: 'ASSET_STATUS_CHANGED', metadata: { previous: 'ACTIVE', status: 'RETIRED' } },
      { type: 'ASSET_CRITICALITY_CHANGED', metadata: { previous: 'MEDIUM', criticality: 'LOW' } },
      { type: 'ASSET_LOCATION_CHANGED', metadata: { previousId: null, locationId: 'place' } },
    ]);
    assert.doesNotMatch(JSON.stringify(events), /Secret/);
  });
});
