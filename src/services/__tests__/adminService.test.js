import { vi } from 'vitest';

const deleted = [];
let callable;

vi.mock('../../config/firebase', () => ({ app: {}, db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (db, ...path) => path.join('/'),
  deleteDoc: async (path) => { if (path === 'users/locked') throw Object.assign(new Error('denied'), { code: 'permission-denied' }); deleted.push(path); },
}));
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  connectFunctionsEmulator: () => {},
  httpsCallable: () => (data) => callable(data),
}));

import { deleteUserEverywhere } from '../adminService';

const user = {
  uid: 'u1',
  flights: [
    { flightNumber: 'LH 325', date: '2026-12-27' },
    { flightNumber: 'lh325', date: '2026-12-27' },   // same flight, written differently
    { flightNumber: 'AC845', date: '2026-12-28' },
    { origin: 'VCE', destination: 'FRA', date: '2026-01-01' }, // no flight number: never registered
  ],
};

beforeEach(() => { deleted.length = 0; });

describe('deleteUserEverywhere', () => {
  test('uses the server function when it is deployed and deletes nothing itself', async () => {
    callable = async (data) => ({ data: { accountDeleted: true, logbookDeleted: true, registryEntries: 2, chats: 1, got: data } });
    const result = await deleteUserEverywhere(user);
    expect(result).toMatchObject({ viaServer: true, accountDeleted: true, got: { uid: 'u1' } });
    expect(deleted).toEqual([]);
  });

  test('falls back to browser-side clean-up when the function is not deployed', async () => {
    callable = async () => { throw Object.assign(new Error('not found'), { code: 'functions/not-found' }); };
    const result = await deleteUserEverywhere(user);
    expect(result).toMatchObject({ viaServer: false, accountDeleted: false, registryEntries: 2 });
    expect(deleted).toEqual([
      'flightRegistry/LH325_2026-12-27/passengers/u1',
      'flightRegistry/AC845_2026-12-28/passengers/u1',
      'publicStats/u1',
      'users/u1',
    ]);
  });

  test('a refusal from the server is not worked around', async () => {
    for (const code of ['functions/permission-denied', 'functions/failed-precondition', 'functions/unauthenticated']) {
      callable = async () => { throw Object.assign(new Error('no'), { code }); };
      await expect(deleteUserEverywhere(user)).rejects.toMatchObject({ code });
    }
    expect(deleted).toEqual([]);
  });

  test('a failed browser-side delete is reported, not swallowed', async () => {
    callable = async () => { throw Object.assign(new Error('x'), { code: 'functions/internal' }); };
    await expect(deleteUserEverywhere({ uid: 'locked', flights: [] })).rejects.toMatchObject({ code: 'permission-denied' });
  });
});
