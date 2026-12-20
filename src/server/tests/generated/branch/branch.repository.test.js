'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, restoreFakes } = require('../../helpers');
const { describe, it, beforeEach, afterEach, after } = require('node:test');

const { sql } = require('../../../src/db/pool');
const unitOfWork = require('../../../src/db/unitOfWork');

// branch.repository destructures `query` when it loads, so replace it on the exports first.
const realQuery = unitOfWork.query;
let calls = [];
let responses = [];
unitOfWork.query = async (ex, text, params) => {
  calls.push({ ex, text, params });
  const next = responses.shift();
  if (next instanceof Error) throw next;
  if (typeof next === 'function') return next(ex, text, params);
  return next || { recordset: [], rowsAffected: [0] };
};

const repo = require('../../../src/modules/branch/branch.repository');

const TX = { fake: 'tx' };
const reply = (...r) => {
  responses.push(...r);
};
const rows = (recordset) => ({ recordset, rowsAffected: [recordset.length] });
const affected = (n) => ({ recordset: [], rowsAffected: [n] });

beforeEach(() => {
  calls = [];
  responses = [];
});

afterEach(() => {
  restoreFakes();
});

after(() => {
  unitOfWork.query = realQuery;
});

describe('listBranches', () => {
  it('UC 2.6: listBranches returns the rows of the query with no parameters', async () => {
    const data = [
      { BranchID: 1, BranchName: 'A', OpenTime: '06:00', CloseTime: '22:00', ManagerID: 5, ManagerName: 'M' },
      { BranchID: 2, BranchName: 'B', OpenTime: '05:30', CloseTime: '21:00', ManagerID: null, ManagerName: null },
    ];
    reply(rows(data));
    const result = await repo.listBranches(null);
    assert.deepEqual(result, data);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].ex, null);
    assert.equal(calls[0].params, undefined);
  });

  it('UC 2.6: listBranches joins the branch manager view and formats times as HH:mm', async () => {
    reply(rows([]));
    await repo.listBranches(null);
    assert.match(calls[0].text, /vw_Branch_Manager/);
    assert.match(calls[0].text, /CONVERT\(VARCHAR\(5\), b\.OpenTime, 108\)/);
    assert.match(calls[0].text, /ORDER BY b\.BranchID/);
  });

  it('UC 2.6: listBranches passes the transaction to query', async () => {
    reply(rows([]));
    await fakeTransaction((tx) => repo.listBranches(tx));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.6: listBranches rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.listBranches(null), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findBranchById', () => {
  it('UC 2.6, 2.23: findBranchById sends the id as an Int and returns the first row', async () => {
    const row = { BranchID: 3, BranchName: 'C' };
    reply(rows([row]));
    const result = await repo.findBranchById(TX, 3);
    assert.deepEqual(result, row);
    assert.deepEqual(calls[0].params, { branchId: [sql.Int, 3] });
    assert.equal(calls[0].ex, TX);
    assert.match(calls[0].text, /WHERE b\.BranchID = @branchId/);
  });

  it('UC 2.6, 2.23: findBranchById returns null when the branch does not exist', async () => {
    reply(rows([]));
    assert.equal(await repo.findBranchById(null, 999), null);
  });

  it('UC 2.6, 2.23: findBranchById rethrows SQL errors', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findBranchById(null, 1), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findBranchDuplicates', () => {
  it('UC 2.23: findBranchDuplicates sends name, phone, address and a null exclude id by default', async () => {
    reply(rows([{ NameUsed: 0, PhoneUsed: 0, AddressUsed: 0 }]));
    await repo.findBranchDuplicates(null, { branchName: 'A', phoneNumber: '0901', address: '1 Street' });
    assert.deepEqual(calls[0].params, {
      branchName: [sql.NVarChar(100), 'A'],
      phoneNumber: [sql.VarChar(15), '0901'],
      address: [sql.NVarChar(255), '1 Street'],
      excludeId: [sql.Int, null],
    });
  });

  it('UC 2.23: findBranchDuplicates excludes the given branch id when updating', async () => {
    reply(rows([{ NameUsed: 0, PhoneUsed: 0, AddressUsed: 0 }]));
    await repo.findBranchDuplicates(TX, { branchName: 'A', phoneNumber: '0901', address: 'X' }, 7);
    assert.deepEqual(calls[0].params.excludeId, [sql.Int, 7]);
    assert.equal(calls[0].ex, TX);
  });

  it('UC 2.23: findBranchDuplicates turns missing fields into null parameters', async () => {
    reply(rows([]));
    await repo.findBranchDuplicates(null, { branchName: 'Only name' });
    assert.deepEqual(calls[0].params.branchName, [sql.NVarChar(100), 'Only name']);
    assert.deepEqual(calls[0].params.phoneNumber, [sql.VarChar(15), null]);
    assert.deepEqual(calls[0].params.address, [sql.NVarChar(255), null]);
  });

  it('UC 2.23: findBranchDuplicates maps each used flag to true (BRA-01)', async () => {
    reply(rows([{ NameUsed: 1, PhoneUsed: 0, AddressUsed: 1 }]));
    const result = await repo.findBranchDuplicates(null, { branchName: 'A', phoneNumber: 'P', address: 'X' });
    assert.deepEqual(result, { name: true, phone: false, address: true });
  });

  it('UC 2.23: findBranchDuplicates reports all fields used', async () => {
    reply(rows([{ NameUsed: 1, PhoneUsed: 1, AddressUsed: 1 }]));
    const result = await repo.findBranchDuplicates(null, { branchName: 'A', phoneNumber: 'P', address: 'X' });
    assert.deepEqual(result, { name: true, phone: true, address: true });
  });

  it('UC 2.23: findBranchDuplicates reports nothing used when the row has null flags', async () => {
    reply(rows([{ NameUsed: null, PhoneUsed: null, AddressUsed: null }]));
    const result = await repo.findBranchDuplicates(null, { branchName: 'A', phoneNumber: 'P', address: 'X' });
    assert.deepEqual(result, { name: false, phone: false, address: false });
  });

  it('UC 2.23: findBranchDuplicates reports nothing used when no row is returned', async () => {
    reply(rows([]));
    const result = await repo.findBranchDuplicates(null, { branchName: 'A', phoneNumber: 'P', address: 'X' });
    assert.deepEqual(result, { name: false, phone: false, address: false });
  });

  it('UC 2.23: findBranchDuplicates rethrows SQL errors', async () => {
    reply(dbError(1205));
    await rejectsWith(
      repo.findBranchDuplicates(null, { branchName: 'A', phoneNumber: 'P', address: 'X' }),
      503,
      'SERVICE_UNAVAILABLE',
    );
  });
});

describe('insertBranch', () => {
  const branch = {
    branchName: 'FITLife Q1',
    phoneNumber: '0901234567',
    address: '1 Le Loi',
    openTime: '06:00',
    closeTime: '22:00',
    maxCapacity: 120,
  };

  it('UC 2.23: insertBranch sends every field with its SQL type and returns the new id', async () => {
    reply(rows([{ BranchID: 11 }]));
    const id = await repo.insertBranch(TX, branch);
    assert.equal(id, 11);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, {
      branchName: [sql.NVarChar(100), 'FITLife Q1'],
      phoneNumber: [sql.VarChar(15), '0901234567'],
      address: [sql.NVarChar(255), '1 Le Loi'],
      openTime: [sql.VarChar(8), '06:00'],
      closeTime: [sql.VarChar(8), '22:00'],
      maxCapacity: [sql.Int, 120],
    });
    assert.match(calls[0].text, /OUTPUT INSERTED\.BranchID/);
  });

  it('UC 2.23: insertBranch rejects a duplicate value with 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2627));
    await rejectsWith(repo.insertBranch(null, branch), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.23: insertBranch rejects a unique index violation with 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2601));
    await rejectsWith(repo.insertBranch(null, branch), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.23: insertBranch rejects a CHECK violation with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.insertBranch(null, branch), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('updateBranch', () => {
  it('UC 2.23: updateBranch returns 0 without a query when no field is given', async () => {
    const result = await repo.updateBranch(null, 4, {});
    assert.equal(result, 0);
    assert.equal(calls.length, 0);
  });

  it('UC 2.23: updateBranch updates only the given field', async () => {
    reply(affected(1));
    const result = await repo.updateBranch(TX, 4, { branchName: 'New' });
    assert.equal(result, 1);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, {
      branchId: [sql.Int, 4],
      branchName: [sql.NVarChar(100), 'New'],
    });
    assert.match(calls[0].text, /BranchName = @branchName/);
    assert.doesNotMatch(calls[0].text, /PhoneNumber|Address|OpenTime|CloseTime|MaxCapacity/);
  });

  it('UC 2.23: updateBranch sends every field when all are given', async () => {
    reply(affected(1));
    await repo.updateBranch(null, 4, {
      branchName: 'N',
      phoneNumber: '0909',
      address: 'Addr',
      openTime: '05:00',
      closeTime: '23:00',
      maxCapacity: 50,
    });
    assert.deepEqual(calls[0].params, {
      branchId: [sql.Int, 4],
      branchName: [sql.NVarChar(100), 'N'],
      phoneNumber: [sql.VarChar(15), '0909'],
      address: [sql.NVarChar(255), 'Addr'],
      openTime: [sql.VarChar(8), '05:00'],
      closeTime: [sql.VarChar(8), '23:00'],
      maxCapacity: [sql.Int, 50],
    });
    assert.match(calls[0].text, /CAST\(@openTime AS TIME\(0\)\)/);
    assert.match(calls[0].text, /CAST\(@closeTime AS TIME\(0\)\)/);
    assert.match(calls[0].text, /WHERE BranchID = @branchId/);
  });

  it('UC 2.23: updateBranch handles phone, address, times and capacity one by one', async () => {
    const cases = [
      [{ phoneNumber: '0901' }, 'phoneNumber', [sql.VarChar(15), '0901']],
      [{ address: 'A' }, 'address', [sql.NVarChar(255), 'A']],
      [{ openTime: '07:00' }, 'openTime', [sql.VarChar(8), '07:00']],
      [{ closeTime: '20:00' }, 'closeTime', [sql.VarChar(8), '20:00']],
      [{ maxCapacity: 0 }, 'maxCapacity', [sql.Int, 0]],
    ];
    for (const [patch, key, expected] of cases) {
      calls = [];
      reply(affected(1));
      await repo.updateBranch(null, 9, patch);
      assert.deepEqual(calls[0].params, { branchId: [sql.Int, 9], [key]: expected });
    }
  });

  it('UC 2.23: updateBranch returns 0 when the branch does not exist', async () => {
    reply(affected(0));
    assert.equal(await repo.updateBranch(null, 999, { maxCapacity: 10 }), 0);
  });

  it('UC 2.23: updateBranch never deletes a branch (BRA-05)', async () => {
    reply(affected(1));
    await repo.updateBranch(null, 1, { branchName: 'X' });
    assert.doesNotMatch(calls[0].text, /DELETE/i);
  });

  it('UC 2.23: updateBranch rejects a duplicate value with 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2627));
    await rejectsWith(repo.updateBranch(null, 1, { phoneNumber: '0901' }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.23: updateBranch rejects a CHECK violation with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.updateBranch(null, 1, { closeTime: '01:00' }), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('listBranchAmenities', () => {
  it('UC 2.6, 2.23: listBranchAmenities lists all branches when no ids are given', async () => {
    const data = [{ BranchID: 1, AmenityID: 2, AmenityName: 'Pool', Description: null }];
    reply(rows(data));
    const result = await repo.listBranchAmenities(null);
    assert.deepEqual(result, data);
    assert.deepEqual(calls[0].params, {});
    assert.doesNotMatch(calls[0].text, /WHERE/);
  });

  it('UC 2.6, 2.23: listBranchAmenities lists all branches when the id list is empty', async () => {
    reply(rows([]));
    await repo.listBranchAmenities(null, []);
    assert.deepEqual(calls[0].params, {});
    assert.doesNotMatch(calls[0].text, /WHERE/);
  });

  it('UC 2.6, 2.23: listBranchAmenities sends one Int parameter per branch id', async () => {
    reply(rows([]));
    await repo.listBranchAmenities(TX, [3, 8, 5]);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, {
      b0: [sql.Int, 3],
      b1: [sql.Int, 8],
      b2: [sql.Int, 5],
    });
    assert.match(calls[0].text, /ba\.BranchID IN \(@b0, @b1, @b2\)/);
  });

  it('UC 2.6, 2.23: listBranchAmenities rethrows SQL errors', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.listBranchAmenities(null, [1]), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('replaceBranchAmenities', () => {
  it('UC 2.23: replaceBranchAmenities deletes the old links and inserts the new ones', async () => {
    reply(affected(2), affected(2));
    await fakeTransaction((tx) => repo.replaceBranchAmenities(tx, 6, [10, 20]));
    assert.equal(calls.length, 2);
    assert.match(calls[0].text, /DELETE FROM dbo\.BRANCH_AMENITY/);
    assert.deepEqual(calls[0].params, { branchId: [sql.Int, 6] });
    assert.deepEqual(calls[0].ex, TX);
    assert.match(calls[1].text, /INSERT INTO dbo\.BRANCH_AMENITY/);
    assert.deepEqual(calls[1].params, {
      branchId: [sql.Int, 6],
      a0: [sql.Int, 10],
      a1: [sql.Int, 20],
    });
    assert.match(calls[1].text, /\(@branchId, @a0\), \(@branchId, @a1\)/);
    assert.deepEqual(calls[1].ex, TX);
  });

  it('UC 2.23: replaceBranchAmenities only deletes when the new list is empty', async () => {
    reply(affected(3));
    const result = await repo.replaceBranchAmenities(TX, 6, []);
    assert.equal(result, undefined);
    assert.equal(calls.length, 1);
    assert.match(calls[0].text, /DELETE/);
  });

  it('UC 2.23: replaceBranchAmenities rejects an unknown amenity with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(affected(0), dbError(547));
    await rejectsWith(repo.replaceBranchAmenities(TX, 6, [999]), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.23: replaceBranchAmenities rejects a repeated amenity with 409 DUPLICATE_VALUE', async () => {
    reply(affected(0), dbError(2627));
    await rejectsWith(repo.replaceBranchAmenities(TX, 6, [1, 1]), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.23: replaceBranchAmenities stops when the delete fails', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.replaceBranchAmenities(TX, 6, [1]), 503, 'SERVICE_UNAVAILABLE');
    assert.equal(calls.length, 1);
  });
});

describe('listAmenities', () => {
  it('UC 2.6, 2.23: listAmenities returns the rows of the query', async () => {
    const data = [{ AmenityID: 1, AmenityName: 'Sauna', Description: 'Hot' }];
    reply(rows(data));
    const result = await repo.listAmenities(TX);
    assert.deepEqual(result, data);
    assert.equal(calls[0].ex, TX);
    assert.equal(calls[0].params, undefined);
    assert.match(calls[0].text, /ORDER BY AmenityName/);
  });

  it('UC 2.6, 2.23: listAmenities rethrows SQL errors', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.listAmenities(null), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findAmenityById', () => {
  it('UC 2.23: findAmenityById sends the id as an Int and returns the row', async () => {
    const row = { AmenityID: 4, AmenityName: 'Pool', Description: null };
    reply(rows([row]));
    const result = await repo.findAmenityById(null, 4);
    assert.deepEqual(result, row);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 4] });
  });

  it('UC 2.23: findAmenityById returns null when the amenity does not exist', async () => {
    reply(rows([]));
    assert.equal(await repo.findAmenityById(null, 404), null);
  });

  it('UC 2.23: findAmenityById rethrows SQL errors', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findAmenityById(null, 1), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findAmenityByName', () => {
  it('UC 2.23: findAmenityByName sends the name and a null exclude id by default', async () => {
    reply(rows([{ AmenityID: 2 }]));
    const result = await repo.findAmenityByName(null, 'Pool');
    assert.deepEqual(result, { AmenityID: 2 });
    assert.deepEqual(calls[0].params, {
      name: [sql.NVarChar(100), 'Pool'],
      excludeId: [sql.Int, null],
    });
  });

  it('UC 2.23: findAmenityByName excludes the given amenity id', async () => {
    reply(rows([]));
    await repo.findAmenityByName(TX, 'Pool', 2);
    assert.deepEqual(calls[0].params.excludeId, [sql.Int, 2]);
    assert.equal(calls[0].ex, TX);
  });

  it('UC 2.23: findAmenityByName returns null when the name is free', async () => {
    reply(rows([]));
    assert.equal(await repo.findAmenityByName(null, 'Free'), null);
  });

  it('UC 2.23: findAmenityByName rethrows SQL errors', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findAmenityByName(null, 'Pool'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findExistingAmenityIds', () => {
  it('UC 2.23: findExistingAmenityIds returns an empty list without a query for no ids', async () => {
    const result = await repo.findExistingAmenityIds(null, []);
    assert.deepEqual(result, []);
    assert.equal(calls.length, 0);
  });

  it('UC 2.23: findExistingAmenityIds sends one Int parameter per id and maps the found ids', async () => {
    reply(rows([{ AmenityID: 1 }, { AmenityID: 3 }]));
    const result = await repo.findExistingAmenityIds(TX, [1, 2, 3]);
    assert.deepEqual(result, [1, 3]);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, {
      a0: [sql.Int, 1],
      a1: [sql.Int, 2],
      a2: [sql.Int, 3],
    });
    assert.match(calls[0].text, /AmenityID IN \(@a0, @a1, @a2\)/);
  });

  it('UC 2.23: findExistingAmenityIds returns an empty list when none exist', async () => {
    reply(rows([]));
    assert.deepEqual(await repo.findExistingAmenityIds(null, [77]), []);
  });

  it('UC 2.23: findExistingAmenityIds rethrows SQL errors', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findExistingAmenityIds(null, [1]), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('insertAmenity', () => {
  it('UC 2.23: insertAmenity sends name and description and returns the new id', async () => {
    reply(rows([{ AmenityID: 15 }]));
    const id = await repo.insertAmenity(TX, { amenityName: 'Yoga room', description: 'Quiet' });
    assert.equal(id, 15);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, {
      name: [sql.NVarChar(100), 'Yoga room'],
      description: [sql.NVarChar(255), 'Quiet'],
    });
    assert.match(calls[0].text, /OUTPUT INSERTED\.AmenityID/);
  });

  it('UC 2.23: insertAmenity sends a null description when it is missing', async () => {
    reply(rows([{ AmenityID: 16 }]));
    await repo.insertAmenity(null, { amenityName: 'Locker' });
    assert.deepEqual(calls[0].params.description, [sql.NVarChar(255), null]);
  });

  it('UC 2.23: insertAmenity rejects a duplicate name with 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2627));
    await rejectsWith(repo.insertAmenity(null, { amenityName: 'Pool' }), 409, 'DUPLICATE_VALUE');
  });
});

describe('updateAmenity', () => {
  it('UC 2.23: updateAmenity returns 0 without a query when no field is given', async () => {
    assert.equal(await repo.updateAmenity(null, 3, {}), 0);
    assert.equal(calls.length, 0);
  });

  it('UC 2.23: updateAmenity updates only the name', async () => {
    reply(affected(1));
    const result = await repo.updateAmenity(TX, 3, { amenityName: 'Gym' });
    assert.equal(result, 1);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 3], name: [sql.NVarChar(100), 'Gym'] });
    assert.doesNotMatch(calls[0].text, /Description =/);
  });

  it('UC 2.23: updateAmenity updates only the description, including null', async () => {
    reply(affected(1));
    await repo.updateAmenity(null, 3, { description: null });
    assert.deepEqual(calls[0].params, { id: [sql.Int, 3], description: [sql.NVarChar(255), null] });
    assert.doesNotMatch(calls[0].text, /AmenityName =/);
  });

  it('UC 2.23: updateAmenity updates both fields', async () => {
    reply(affected(1));
    await repo.updateAmenity(null, 3, { amenityName: 'Spa', description: 'Relax' });
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 3],
      name: [sql.NVarChar(100), 'Spa'],
      description: [sql.NVarChar(255), 'Relax'],
    });
    assert.match(calls[0].text, /WHERE AmenityID = @id/);
  });

  it('UC 2.23: updateAmenity returns 0 when the amenity does not exist', async () => {
    reply(affected(0));
    assert.equal(await repo.updateAmenity(null, 404, { amenityName: 'X' }), 0);
  });

  it('UC 2.23: updateAmenity rejects a duplicate name with 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2601));
    await rejectsWith(repo.updateAmenity(null, 3, { amenityName: 'Pool' }), 409, 'DUPLICATE_VALUE');
  });
});
