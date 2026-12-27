'use strict';
// S3-15 against the real database (the FITLifeDB of .env, built with the demo seed).
// Every test that changes data runs inside ONE transaction that is rolled back at the end, so nothing is kept.
// The test is skipped unless SQL_TEST_ENABLED=1:
//   $env:SQL_TEST_ENABLED = '1'; npm run test:sql
require('dotenv').config({ quiet: true });
process.env.LOG_LEVEL = 'silent';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');

const enabled = process.env.SQL_TEST_ENABLED === '1';

describe('S3-15 with the real database (changes rolled back)', { skip: !enabled }, () => {
  const { sql, getPool } = require('../../src/db/pool');
  const unitOfWork = require('../../src/db/unitOfWork');
  const { today } = require('../../src/shared/dates');
  const staffService = require('../../src/modules/staff/staff.service');
  const staffRepository = require('../../src/modules/staff/staff.repository');
  const workScheduleService = require('../../src/modules/workSchedule/workSchedule.service');
  const workScheduleRepository = require('../../src/modules/workSchedule/workSchedule.repository');
  const exerciseService = require('../../src/modules/exercise/exercise.service');
  const freedSlots = require('../../src/modules/booking/freedSlots');

  // The callers (req.user), people of the demo seed.
  const admin = { accountId: 6, role: 'ADMIN', personId: 6, branchId: null };
  const managerOfBranch1 = { accountId: 1, role: 'BRANCH_MANAGER', personId: 1, branchId: 1 };

  // Runs work(tx) in one transaction that is always rolled back. The services use this transaction
  // instead of their own, so their changes are rolled back too.
  async function inRolledBackTransaction(work) {
    const tx = new sql.Transaction(await getPool());
    await tx.begin();
    const realWithTransaction = unitOfWork.withTransaction;
    unitOfWork.withTransaction = async function (serviceWork) {
      return serviceWork(tx);
    };
    try {
      await work(tx);
    } finally {
      unitOfWork.withTransaction = realWithTransaction;
      try {
        await tx.rollback();
      } catch (_) {
        // already rolled back by the server after a trigger error
      }
    }
  }

  // Waits for a promise that must fail, and returns its error.
  async function errorOf(promise) {
    try {
      await promise;
    } catch (err) {
      return err;
    }
    assert.fail('the call should have failed');
  }

  // A new employee that does not clash with the seed.
  function newEmployee(role, branchId) {
    return {
      fullName: 'DB Test ' + role,
      phoneNumber: '0999' + String(Date.now()).slice(-6),
      email: 'db.test.' + role.toLowerCase() + '@fitlife.test',
      role: role,
      hireDate: '2025-01-01',
      branchId: branchId,
    };
  }

  // Freed slots go to an in-memory queue; keep the test from filling it.
  freedSlots.queueFreedSlot = function () {};

  after(async () => {
    const pool = await getPool();
    await pool.close();
  });

  // ---- Employees (UC 2.1, 2.25, 2.37) ----

  it('DB-01 the employee list has the Branch Manager of District 1 (vw and joins)', async () => {
    const page = await staffService.listEmployees({ page: 1, pageSize: 100 }, admin);

    let michael = null;
    for (const employee of page.data) {
      if (employee.employeeId === 1) {
        michael = employee;
      }
    }
    assert.equal(michael.role, 'BRANCH_MANAGER');
    assert.equal(michael.branch.branchId, 1);
  });

  it('DB-02 creating a Receptionist saves the account, the employee and the first assignment', async () => {
    await inRolledBackTransaction(async (tx) => {
      const created = await staffService.createEmployee(newEmployee('RECEPTIONIST', 2));

      const saved = await staffRepository.findEmployee(tx, created.employeeId);
      assert.equal(saved.status, 'WORKING');
      assert.equal(saved.accountStatus, 'ACTIVE');
      assert.equal(saved.branch.branchId, 2);
    });
  });

  it('DB-03 a second Branch Manager for District 1 is refused', async () => {
    await inRolledBackTransaction(async () => {
      const err = await errorOf(staffService.createEmployee(newEmployee('BRANCH_MANAGER', 1)));

      assert.equal(err.code, 'BRANCH_ALREADY_HAS_MANAGER');
    });
  });

  it('DB-04 a role change to PT also changes the role of the account (trigger)', async () => {
    await inRolledBackTransaction(async (tx) => {
      const created = await staffService.createEmployee(newEmployee('RECEPTIONIST', 1));
      await staffService.updateEmployee(created.employeeId, { role: 'PT', sessionCommission: 120000 }, admin);

      const result = await tx.request().query('SELECT Role FROM dbo.ACCOUNT WHERE AccountID = ' + Number(created.accountId));
      assert.equal(result.recordset[0].Role, 'PT');
    });
  });

  it('DB-05 a transfer opens the new assignment at the new branch', async () => {
    await inRolledBackTransaction(async (tx) => {
      // James (3) works at branch 2.
      await staffService.transferEmployee(3, { branchId: 1, startDate: '2099-01-05' });

      const open = await staffRepository.findOpenAssignment(tx, 3);
      assert.equal(open.branch.branchId, 1);
      assert.equal(open.startDate, '2099-01-05');
    });
  });

  it('DB-06 a termination sets the status Left and disables the account', async () => {
    await inRolledBackTransaction(async (tx) => {
      // Olivia (4), PT at branch 1.
      await staffService.terminateEmployee(4, today(), admin);

      const saved = await staffRepository.findEmployee(tx, 4);
      assert.equal(saved.status, 'LEFT');
      assert.equal(saved.accountStatus, 'DISABLED');
    });
  });

  // ---- Instructor (UC 2.10) ----

  it('DB-07 the database refuses a work schedule for an Instructor (trigger 50034)', async () => {
    await inRolledBackTransaction(async (tx) => {
      // Sophia (11) is an Instructor; the service would refuse first, so call the repository directly.
      const err = await errorOf(workScheduleRepository.insertSchedule(tx, 11, 1, '2099-01-05'));

      assert.equal(err.dbNumber, 50034);
    });
  });

  // ---- Work shifts and schedules (UC 2.24, 2.26) ----

  it('DB-08 a shift that overlaps the seed shifts is refused', async () => {
    await inRolledBackTransaction(async () => {
      const err = await errorOf(workScheduleService.createShift({ shiftName: 'Midday', startTime: '11:00', endTime: '13:00' }));

      assert.equal(err.code, 'SHIFT_OVERLAP');
    });
  });

  it('DB-09 the Branch Manager gives a Receptionist two shifts on one day', async () => {
    await inRolledBackTransaction(async () => {
      // Emily (2), Receptionist at branch 1; Morning (1) and Evening (3).
      const schedules = await workScheduleService.createSchedules({ employeeId: 2, workDate: '2099-01-05', shiftIds: [1, 3] }, managerOfBranch1);

      assert.equal(schedules.length, 2);
      assert.equal(schedules[0].status, 'SCHEDULED');
      assert.equal(schedules[0].branch.branchId, 1);
    });
  });

  it('DB-10 cancelling a work schedule returns the session of its Booked appointment', async (t) => {
    await inRolledBackTransaction(async (tx) => {
      const found = await tx.request().query(
        `SELECT TOP (1) ws.WorkScheduleID, a.PurchasedPackageID
           FROM dbo.WORK_SCHEDULE ws JOIN dbo.PT_APPOINTMENT a ON a.WorkScheduleID = ws.WorkScheduleID
          WHERE ws.Status = 'Scheduled' AND a.Status = 'Booked'`,
      );
      if (found.recordset.length === 0) {
        t.skip('no Scheduled work schedule with a Booked appointment in this database');
        return;
      }
      const row = found.recordset[0];
      const sessionsSql = 'SELECT RemainingSessions FROM dbo.PURCHASED_PACKAGE WHERE PurchasedPackageID = ' + Number(row.PurchasedPackageID);
      const before = (await tx.request().query(sessionsSql)).recordset[0].RemainingSessions;

      const result = await workScheduleService.cancelSchedule(row.WorkScheduleID, admin);

      const afterCancel = (await tx.request().query(sessionsSql)).recordset[0].RemainingSessions;
      assert.equal(result.status, 'CANCELLED');
      assert.equal(afterCancel, before + result.returnedSessions);
    });
  });

  // ---- Salary (UC 2.27, 2.29) ----

  it('DB-11 the salary report of the month of Tung\'s first session: 8,500,000 + 180,000 per completed session', async () => {
    // The seed dates follow the day it ran, so read the month and the number of sessions from the database.
    const pool = await getPool();
    const first = await pool.request().query(
      "SELECT TOP (1) CONVERT(char(7), WorkDate, 23) AS Month FROM dbo.vw_PTAppointment_Detail WHERE TrainerID = 8 AND Status = 'Completed' ORDER BY WorkDate"
    );
    const month = first.recordset[0].Month;
    const counted = await pool.request().query(
      "SELECT COUNT(*) AS Sessions FROM dbo.vw_PTAppointment_Detail WHERE TrainerID = 8 AND Status = 'Completed' AND CONVERT(char(7), WorkDate, 23) = '" + month + "'"
    );
    const sessions = counted.recordset[0].Sessions;
    const report = await staffService.getSalaryReport({ month: month });

    let tung = null;
    for (const row of report) {
      if (row.employee.employeeId === 8) {
        tung = row;
      }
    }
    assert.equal(tung.baseSalary, 8500000);
    assert.equal(tung.ptCommission, 180000 * sessions);
    assert.equal(tung.grossPay, 8500000 + 180000 * sessions);
  });

  it('DB-12 the Admin saves the base salary and the session commission of a PT', async () => {
    await inRolledBackTransaction(async (tx) => {
      await staffService.updateSalary(3, { baseSalary: 11000000, sessionCommission: 250000 });

      const saved = await staffRepository.findEmployee(tx, 3);
      assert.equal(saved.baseSalary, 11000000);
      assert.equal(saved.sessionCommission, 250000);
    });
  });

  // ---- Exercise library (UC 2.52, 2.53) ----

  it('DB-13 an exercise name used in another letter case is refused', async () => {
    const err = await errorOf(exerciseService.createExercise({ exerciseName: 'deadlift', category: 'GYM', level: 'ADVANCED' }));

    assert.equal(err.code, 'DUPLICATE_VALUE');
  });

  it('DB-14 the Yoga filter finds Tư thế chó úp mặt (Downward Dog)', async () => {
    const page = await exerciseService.listExercises({ page: 1, pageSize: 20, category: 'YOGA' });

    assert.equal(page.data[0].exerciseName, 'Tư thế chó úp mặt');
  });
});
