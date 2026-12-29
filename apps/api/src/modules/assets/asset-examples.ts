import type { AssetListItem, AssetResponse, CreateAssetRequest } from '@nodewatch/shared';

/** Requests for the documentation. A test sends all of them to the API. */
export const CREATE_EXAMPLES = {
  minimal: {
    summary: 'Only what is required',
    value: { id: '7d1f3c52-0a6e-4c0c-8a53-2f3f2f1f7a01', name: 'Office printer', type: 'PRINTER' },
  },
  server: {
    summary: 'Physical server with specifications and several addresses',
    value: {
      id: '7d1f3c52-0a6e-4c0c-8a53-2f3f2f1f7a02',
      name: 'Database server 1',
      type: 'SERVER',
      criticality: 'CRITICAL',
      environment: 'PRODUCTION',
      externalInventoryNumber: 'INV-000123',
      description: 'Primary server of the billing system',
      manufacturer: 'Dell',
      model: 'PowerEdge R750',
      serialNumber: 'SN-4711',
      specs: {
        operatingSystem: 'Ubuntu Server',
        osVersion: '24.04',
        cpu: 'Intel Xeon Gold 6338',
        cpuCores: 32,
        architecture: 'X86_64',
        memoryGb: 256,
        storageGb: 7680,
      },
      addresses: [
        { kind: 'HOSTNAME', value: 'db1.example.com', port: 5432, label: null },
        { kind: 'IP', value: '192.0.2.10', port: null, label: 'Management' },
        { kind: 'MAC', value: '08-00-2B-01-02-03', port: null, label: null },
      ],
    },
  },
  laptop: {
    summary: 'Laptop',
    value: {
      id: '7d1f3c52-0a6e-4c0c-8a53-2f3f2f1f7a03',
      name: 'Laptop of the support team',
      type: 'LAPTOP',
      criticality: 'LOW',
      manufacturer: 'Lenovo',
      model: 'ThinkPad T14',
      specs: { operatingSystem: 'Windows 11 Pro', memoryGb: 32, storageGb: 1000 },
    },
  },
  networkDevice: {
    summary: 'Network device',
    value: {
      id: '7d1f3c52-0a6e-4c0c-8a53-2f3f2f1f7a04',
      name: 'Core switch',
      type: 'SWITCH',
      criticality: 'HIGH',
      manufacturer: 'Cisco',
      model: 'Catalyst 9300',
      specs: { firmwareVersion: '17.9.4', portCount: 48 },
      addresses: [{ kind: 'IP', value: '192.0.2.1', port: null, label: null }],
    },
  },
  website: {
    summary: 'Website',
    value: {
      id: '7d1f3c52-0a6e-4c0c-8a53-2f3f2f1f7a05',
      name: 'Company website',
      type: 'WEBSITE',
      environment: 'PRODUCTION',
      specs: { software: 'WordPress', softwareVersion: '6.7', provider: 'Example Hosting' },
      addresses: [{ kind: 'URL', value: 'https://www.example.com/', port: null, label: null }],
    },
  },
  api: {
    summary: 'API service',
    value: {
      id: '7d1f3c52-0a6e-4c0c-8a53-2f3f2f1f7a06',
      name: 'Orders API',
      type: 'API',
      environment: 'STAGING',
      specs: { software: 'Node.js', apiStyle: 'REST', region: 'eu-central-1' },
      addresses: [{ kind: 'URL', value: 'https://api.example.com/v1/', port: null, label: null }],
    },
  },
  database: {
    summary: 'Database',
    value: {
      id: '7d1f3c52-0a6e-4c0c-8a53-2f3f2f1f7a07',
      name: 'Billing database',
      type: 'DATABASE',
      criticality: 'CRITICAL',
      specs: { software: 'PostgreSQL', softwareVersion: '17', storageGb: 512 },
      addresses: [{ kind: 'HOSTNAME', value: 'billing-db.example.com', port: 5432, label: null }],
    },
  },
  virtualMachine: {
    summary: 'Virtual machine',
    value: {
      id: '7d1f3c52-0a6e-4c0c-8a53-2f3f2f1f7a08',
      name: 'Build runner 3',
      type: 'VIRTUAL_MACHINE',
      environment: 'DEVELOPMENT',
      specs: { operatingSystem: 'Debian', osVersion: '12', cpuCores: 8, memoryGb: 16 },
      addresses: [{ kind: 'HOSTNAME', value: 'runner-3.example.com', port: null, label: null }],
    },
  },
} satisfies Record<string, { summary: string; value: CreateAssetRequest }>;

export const UPDATE_EXAMPLES = {
  general: {
    summary: 'Change some fields',
    value: { version: 1, name: 'Database server 2', criticality: 'HIGH' },
  },
  assign: {
    summary: 'Make a member responsible. Null takes the person away',
    value: { version: 1, responsibleId: '0b9f1c52-5a0e-4c0c-8a53-2f3f2f1f7a10' },
  },
  specs: {
    summary: 'Change one specification and empty another one',
    value: { version: 1, specs: { memoryGb: 512, osVersion: null } },
  },
  addresses: {
    summary: 'Replace the list of addresses',
    value: { version: 1, addresses: [{ kind: 'IP', value: '192.0.2.20', port: 443, label: null }] },
  },
  type: {
    summary: 'Change the type and empty the fields that it does not have',
    value: {
      version: 1,
      type: 'VIRTUAL_MACHINE',
      manufacturer: null,
      model: null,
      serialNumber: null,
    },
  },
};

const overview: AssetResponse['asset'] = {
  id: '7d1f3c52-0a6e-4c0c-8a53-2f3f2f1f7a02',
  inventoryNumber: 142,
  name: 'Database server 1',
  type: 'SERVER',
  status: 'ACTIVE',
  statusChangedAt: '2026-01-01T12:00:00.000Z',
  criticality: 'CRITICAL',
  environment: 'PRODUCTION',
  responsible: {
    userId: '0b9f1c52-5a0e-4c0c-8a53-2f3f2f1f7a10',
    firstName: 'Alex',
    lastName: 'Morgan',
  },
  createdAt: '2026-01-01T12:00:00.000Z',
  updatedAt: '2026-01-01T12:00:00.000Z',
  archivedAt: null,
  version: 1,
};

const details: NonNullable<AssetResponse['details']> = {
  externalInventoryNumber: 'INV-000123',
  description: 'Primary server of the billing system',
  location: null,
  tags: [],
  manufacturer: 'Dell',
  model: 'PowerEdge R750',
  serialNumber: 'SN-4711',
  specs: { operatingSystem: 'Ubuntu Server', cpuCores: 32, memoryGb: 256 },
  addresses: [{ kind: 'HOSTNAME', value: 'db1.example.com', port: 5432, label: null }],
  createdBy: {
    isMember: true,
    userId: '0b9f1c52-5a0e-4c0c-8a53-2f3f2f1f7a10',
    firstName: 'Alex',
    lastName: 'Morgan',
  },
};

export const RESPONSE_EXAMPLES = {
  details: { summary: 'Owner, admin or member', value: { asset: overview, details } },
  viewer: { summary: 'Viewer', value: { asset: overview, details: null } },
} satisfies Record<string, { summary: string; value: AssetResponse }>;

const listDetails: NonNullable<AssetListItem['details']> = {
  externalInventoryNumber: 'INV-000123',
  location: null,
  tags: [],
  primaryAddress: { kind: 'HOSTNAME', value: 'db1.example.com', port: 5432, label: null },
};

export const LIST_EXAMPLES = {
  details: {
    summary: 'Owner, admin or member, with another page',
    value: { items: [{ asset: overview, details: listDetails }], nextCursor: 'WyJ4Il0' },
  },
  viewer: {
    summary: 'Viewer, last page',
    value: { items: [{ asset: overview, details: null }], nextCursor: null },
  },
};

const failure = (statusCode: number, code: string, message: string, errors?: object[]) => ({
  summary: code,
  value: {
    statusCode,
    code,
    message,
    path: '/api/v1/workspaces/0b9f1c52-5a0e-4c0c-8a53-2f3f2f1f7a10/assets',
    timestamp: '2026-01-01T12:00:00.000Z',
    requestId: '6b4ef5ca-8ef1-49cb-8df5-55758b67cfe4',
    ...(errors && { errors }),
  },
});

export const CONFLICT_EXAMPLES = {
  changed: failure(
    409,
    'ASSET_CHANGED',
    'This asset was changed in the meantime. Load it again and compare',
  ),
  archived: failure(
    409,
    'ASSET_ARCHIVED',
    'This asset is archived. Restore it before you change it',
  ),
  fields: failure(
    409,
    'FIELDS_NOT_SUPPORTED',
    'The new type does not have fields that contain a value. Empty them with null to continue',
    [{ field: 'specs.memoryGb', messages: ['is not used for this type'] }],
  ),
  external: failure(
    409,
    'EXTERNAL_INVENTORY_NUMBER_TAKEN',
    'Another asset has this external inventory number. It may be archived',
    [{ field: 'externalInventoryNumber', messages: ['is used by another asset'] }],
  ),
};
