"use strict";
// Unit tests of src/modules/groupClass/groupClass.repository.js.
// No SQL Server: db/unitOfWork.query is replaced (before the repository is required, because the
// repository destructures it) by a forwarder to `db.query`, which each test fakes with useFakes.
const { describe, it, afterEach } = require("node:test");
const {
  assert,
  at,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require("../../helpers");

const unitOfWork = require("../../../src/db/unitOfWork");
const { sql } = require("../../../src/db/pool");

const db = {
  query: async () => {
    throw new Error("unexpected query: fake db.query in the test");
  },
};
unitOfWork.query = (...args) => db.query(...args);

const repo = require("../../../src/modules/groupClass/groupClass.repository");

const TX = { fake: "tx" };
let calls = [];

// Each call of query() returns the next result; an Error in the list is thrown instead.
function answer(...results) {
  calls = [];
  let i = 0;
  useFakes(db, {
    query: async (executor, text, params) => {
      calls.push({ executor, text, params });
      const result = results[i++];
      if (result instanceof Error) throw result;
      if (result === undefined) throw new Error("no fake result for this query");
      return result;
    },
  });
}
const rows = (...recordset) => ({ recordset, rowsAffected: [recordset.length] });
const affected = (n) => ({ recordset: [], rowsAffected: [n] });

const INT = (v) => [sql.Int, v];
const DATE = (v) => [sql.VarChar(10), v];
const NAME = (v) => [sql.NVarChar(100), v];

afterEach(() => {
  restoreFakes();
  calls = [];
});

function sessionRow(overrides = {}) {
  return {
    GroupSessionID: 7,
    SessionDate: at("2026-11-15 00:00"),
    TimeSlotID: 3,
    StartTime: at("1970-01-01 18:00"),
    EndTime: at("1970-01-01 19:00"),
    StartsAt: at("2026-11-15 18:00"),
    EndsAt: at("2026-11-15 19:00"),
    GroupClassID: 2,
    ClassName: "Yoga Flow",
    GroupClassCategoryID: 1,
    CategoryName: "Yoga",
    InstructorID: 11,
    InstructorName: "Tran Van B",
    BranchID: 4,
    BranchName: "District 1",
    Capacity: 20,
    RegisteredCount: 5,
    FreePlaces: 15,
    Status: "Scheduled",
    HasStarted: false,
    HasEnded: false,
    MyStatus: "Registered",
    MyPurchasedPackageID: 90,
    TotalItems: 2,
    ...overrides,
  };
}

const expectedSession = {
  groupSessionId: 7,
  sessionDate: "2026-11-15",
  timeSlot: { timeSlotId: 3, startTime: "18:00", endTime: "19:00" },
  startsAt: "2026-11-15T18:00:00+07:00",
  endsAt: "2026-11-15T19:00:00+07:00",
  hasStarted: false,
  hasEnded: false,
  groupClass: { groupClassId: 2, className: "Yoga Flow" },
  category: { groupClassCategoryId: 1, categoryName: "Yoga" },
  instructor: { instructorId: 11, fullName: "Tran Van B" },
  branch: { branchId: 4, branchName: "District 1" },
  capacity: 20,
  registeredCount: 5,
  freePlaces: 15,
  status: "SCHEDULED",
  myRegistrationStatus: "REGISTERED",
  myPurchasedPackageId: 90,
};

// ---------- Categories ----------

describe("listCategories", () => {
  it("UC 2.46: groups the classes under their category in the order of the rows", async () => {
    answer(
      rows(
        { GroupClassCategoryID: 1, CategoryName: "Dance", GroupClassID: 5, ClassName: "Salsa" },
        { GroupClassCategoryID: 1, CategoryName: "Dance", GroupClassID: 6, ClassName: "Zumba" },
        { GroupClassCategoryID: 2, CategoryName: "Yoga", GroupClassID: 7, ClassName: "Hatha" },
      ),
    );
    const result = await repo.listCategories(null);
    assert.deepEqual(result, [
      {
        groupClassCategoryId: 1,
        categoryName: "Dance",
        classes: [
          { groupClassId: 5, className: "Salsa" },
          { groupClassId: 6, className: "Zumba" },
        ],
      },
      {
        groupClassCategoryId: 2,
        categoryName: "Yoga",
        classes: [{ groupClassId: 7, className: "Hatha" }],
      },
    ]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, null);
  });

  it("UC 2.46: listCategories gives an empty class list to a category without classes", async () => {
    answer(rows({ GroupClassCategoryID: 3, CategoryName: "Boxing", GroupClassID: null, ClassName: null }));
    assert.deepEqual(await repo.listCategories(TX), [
      { groupClassCategoryId: 3, categoryName: "Boxing", classes: [] },
    ]);
    assert.equal(calls[0].executor, TX);
  });

  it("UC 2.46: listCategories returns an empty list when there is no category", async () => {
    answer(rows());
    assert.deepEqual(await repo.listCategories(null), []);
  });
});

describe("findCategory", () => {
  it("UC 2.46: findCategory maps the category with its class count", async () => {
    answer(rows({ GroupClassCategoryID: 1, CategoryName: "Yoga", ClassCount: 3 }));
    assert.deepEqual(await repo.findCategory(TX, 1), {
      groupClassCategoryId: 1,
      categoryName: "Yoga",
      classCount: 3,
    });
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { id: INT(1) });
  });

  it("UC 2.46: findCategory returns null when the category does not exist", async () => {
    answer(rows());
    assert.equal(await repo.findCategory(null, 99), null);
  });
});

describe("categoryNameTaken", () => {
  it("UC 2.46: categoryNameTaken is true when another category has the name", async () => {
    answer(rows({ N: 1 }));
    assert.equal(await repo.categoryNameTaken(null, "Yoga", 4), true);
    assert.deepEqual(calls[0].params, { name: NAME("Yoga"), except: INT(4) });
  });

  it("UC 2.46: categoryNameTaken is false when no other category has the name", async () => {
    answer(rows({ N: 0 }));
    assert.equal(await repo.categoryNameTaken(null, "Yoga", 4), false);
  });

  it("UC 2.46: categoryNameTaken sends NULL as the excepted id when none is given", async () => {
    answer(rows({ N: 0 }));
    await repo.categoryNameTaken(null, "Pilates");
    assert.deepEqual(calls[0].params.except, INT(null));
  });
});

describe("insertCategory", () => {
  it("UC 2.46: insertCategory returns the new id", async () => {
    answer(rows({ Id: 12 }));
    assert.equal(await repo.insertCategory(TX, "Pilates"), 12);
    assert.deepEqual(calls[0].params, { name: NAME("Pilates") });
    assert.match(calls[0].text, /INSERT INTO dbo\.GROUP_CLASS_CATEGORY/);
  });

  it("UC 2.46: insertCategory passes on a unique violation as 409 DUPLICATE_VALUE", async () => {
    answer(dbError(2627));
    await rejectsWith(repo.insertCategory(TX, "Yoga"), 409, "DUPLICATE_VALUE");
  });
});

describe("renameCategory", () => {
  it("UC 2.46: renameCategory is true when one row is updated", async () => {
    answer(affected(1));
    assert.equal(await repo.renameCategory(TX, 3, "Hot Yoga"), true);
    assert.deepEqual(calls[0].params, { id: INT(3), name: NAME("Hot Yoga") });
  });

  it("UC 2.46: renameCategory is false when the category does not exist", async () => {
    answer(affected(0));
    assert.equal(await repo.renameCategory(TX, 99, "X"), false);
  });

  it("UC 2.46: renameCategory passes on a unique index violation as 409 DUPLICATE_VALUE", async () => {
    answer(dbError(2601));
    await rejectsWith(repo.renameCategory(TX, 3, "Yoga"), 409, "DUPLICATE_VALUE");
  });
});

describe("deleteCategory", () => {
  it("UC 2.46: deleteCategory is true when the category without classes is deleted", async () => {
    answer(affected(1));
    assert.equal(await repo.deleteCategory(TX, 3), true);
    assert.deepEqual(calls[0].params, { id: INT(3) });
  });

  it("UC 2.46: deleteCategory is false when the category has classes or does not exist (GRP-02)", async () => {
    answer(affected(0));
    assert.equal(await repo.deleteCategory(TX, 3), false);
  });
});

// ---------- Classes ----------

describe("findClass", () => {
  it("UC 2.46: findClass maps the class, its category and its session count", async () => {
    answer(
      rows({ GroupClassID: 5, ClassName: "Salsa", GroupClassCategoryID: 1, CategoryName: "Dance", SessionCount: 4 }),
    );
    assert.deepEqual(await repo.findClass(null, 5), {
      groupClassId: 5,
      className: "Salsa",
      category: { groupClassCategoryId: 1, categoryName: "Dance" },
      sessionCount: 4,
    });
    assert.deepEqual(calls[0].params, { id: INT(5) });
  });

  it("UC 2.46: findClass returns null when the class does not exist", async () => {
    answer(rows());
    assert.equal(await repo.findClass(null, 5), null);
  });
});

describe("classNameTaken", () => {
  it("UC 2.46: classNameTaken is true when another class has the name", async () => {
    answer(rows({ N: 2 }));
    assert.equal(await repo.classNameTaken(null, "Salsa", 5), true);
    assert.deepEqual(calls[0].params, { name: NAME("Salsa"), except: INT(5) });
  });

  it("UC 2.46: classNameTaken is false and sends NULL without an excepted id", async () => {
    answer(rows({ N: 0 }));
    assert.equal(await repo.classNameTaken(null, "Salsa"), false);
    assert.deepEqual(calls[0].params.except, INT(null));
  });
});

describe("insertClass", () => {
  it("UC 2.46: insertClass sends the name and category and returns the new id", async () => {
    answer(rows({ Id: 8 }));
    assert.equal(await repo.insertClass(TX, { className: "Zumba", groupClassCategoryId: 1 }), 8);
    assert.deepEqual(calls[0].params, { name: NAME("Zumba"), category: INT(1) });
  });

  it("UC 2.46: insertClass passes on a foreign key violation as 409 BUSINESS_RULE_VIOLATION", async () => {
    answer(dbError(547));
    await rejectsWith(
      repo.insertClass(TX, { className: "Zumba", groupClassCategoryId: 999 }),
      409,
      "BUSINESS_RULE_VIOLATION",
    );
  });
});

describe("updateClass", () => {
  it("UC 2.46: updateClass is true when one row is updated", async () => {
    answer(affected(1));
    assert.equal(await repo.updateClass(TX, 5, { className: "Salsa 2", groupClassCategoryId: 2 }), true);
    assert.deepEqual(calls[0].params, { id: INT(5), name: NAME("Salsa 2"), category: INT(2) });
  });

  it("UC 2.46: updateClass is false when the class does not exist", async () => {
    answer(affected(0));
    assert.equal(await repo.updateClass(TX, 5, { className: "X", groupClassCategoryId: 2 }), false);
  });
});

describe("deleteClass", () => {
  it("UC 2.46: deleteClass is true when the class without sessions is deleted", async () => {
    answer(affected(1));
    assert.equal(await repo.deleteClass(TX, 5), true);
    assert.deepEqual(calls[0].params, { id: INT(5) });
  });

  it("UC 2.46: deleteClass is false when the class has sessions or does not exist (GRP-02)", async () => {
    answer(affected(0));
    assert.equal(await repo.deleteClass(TX, 5), false);
  });
});

// ---------- Sessions ----------

describe("listSessions", () => {
  it("UC 2.45: listSessions sends every filter and the paging as parameters", async () => {
    answer(rows());
    await repo.listSessions(
      null,
      {
        memberId: 30,
        branchId: 4,
        groupClassCategoryId: 1,
        groupClassId: 2,
        instructorId: 11,
        from: "2026-11-01",
        to: "2026-11-30",
        status: "CANCELLED",
        mine: true,
      },
      { offset: 20, limit: 10 },
    );
    assert.deepEqual(calls[0].params, {
      memberId: INT(30),
      branchId: INT(4),
      categoryId: INT(1),
      classId: INT(2),
      instructorId: INT(11),
      from: DATE("2026-11-01"),
      to: DATE("2026-11-30"),
      status: [sql.VarChar(20), "Cancelled"],
      mine: [sql.Bit, 1],
      offset: INT(20),
      limit: INT(10),
    });
  });

  it("UC 2.45: listSessions sends NULL for the missing filters and 0 for mine", async () => {
    answer(rows());
    await repo.listSessions(null, {}, { offset: 0, limit: 20 });
    const p = calls[0].params;
    assert.deepEqual(p.memberId, INT(null));
    assert.deepEqual(p.branchId, INT(null));
    assert.deepEqual(p.categoryId, INT(null));
    assert.deepEqual(p.classId, INT(null));
    assert.deepEqual(p.instructorId, INT(null));
    assert.deepEqual(p.from, DATE(null));
    assert.deepEqual(p.to, DATE(null));
    assert.deepEqual(p.status, [sql.VarChar(20), null]);
    assert.deepEqual(p.mine, [sql.Bit, 0]);
  });

  it("UC 2.45: listSessions sends NULL for an empty date and an unknown status", async () => {
    answer(rows());
    await repo.listSessions(null, { from: "", status: "UNKNOWN" }, { offset: 0, limit: 20 });
    assert.deepEqual(calls[0].params.from, DATE(null));
    assert.deepEqual(calls[0].params.status, [sql.VarChar(20), null]);
  });

  it("UC 2.45: listSessions maps the rows and takes the total from the first row", async () => {
    answer(rows(sessionRow(), sessionRow({ GroupSessionID: 8 })));
    const result = await repo.listSessions(TX, { memberId: 30 }, { offset: 0, limit: 2 });
    assert.equal(calls[0].executor, TX);
    assert.equal(result.totalItems, 2);
    assert.equal(result.items.length, 2);
    assert.deepEqual(result.items[0], expectedSession);
    assert.equal(result.items[1].groupSessionId, 8);
  });

  it("UC 2.45: listSessions returns a total of 0 when there is no row", async () => {
    answer(rows());
    assert.deepEqual(await repo.listSessions(null, {}, { offset: 0, limit: 20 }), {
      items: [],
      totalItems: 0,
    });
  });

  it("UC 2.45: listSessions maps a session without branch, registration or package", async () => {
    answer(
      rows(
        sessionRow({
          BranchID: null,
          BranchName: null,
          MyStatus: null,
          MyPurchasedPackageID: undefined,
          Status: "Completed",
          HasStarted: true,
          HasEnded: true,
          StartTime: "06:30:00",
          EndTime: "07:30:00",
        }),
      ),
    );
    const [item] = (await repo.listSessions(null, {}, { offset: 0, limit: 20 })).items;
    assert.equal(item.branch, null);
    assert.equal(item.myRegistrationStatus, null);
    assert.equal(item.myPurchasedPackageId, null);
    assert.equal(item.status, "COMPLETED");
    assert.equal(item.hasStarted, true);
    assert.equal(item.hasEnded, true);
    assert.deepEqual(item.timeSlot, { timeSlotId: 3, startTime: "06:30", endTime: "07:30" });
  });

  it("UC 2.45: listSessions keeps a null package id as null and maps a cancelled registration", async () => {
    answer(rows(sessionRow({ MyStatus: "Cancelled", MyPurchasedPackageID: null, Status: "Cancelled" })));
    const [item] = (await repo.listSessions(null, {}, { offset: 0, limit: 20 })).items;
    assert.equal(item.myRegistrationStatus, "CANCELLED");
    assert.equal(item.myPurchasedPackageId, null);
    assert.equal(item.status, "CANCELLED");
  });
});

describe("findSession", () => {
  it("UC 2.45: findSession without lock runs one query and maps the session", async () => {
    answer(rows(sessionRow()));
    assert.deepEqual(await repo.findSession(null, 7, false, 30), expectedSession);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].params, { id: INT(7), memberId: INT(30) });
  });

  it("UC 2.45: findSession with lock first locks the GROUP_SESSION row in the same transaction (GRP-09)", async () => {
    answer(rows({ GroupSessionID: 7 }), rows(sessionRow()));
    const result = await repo.findSession(TX, 7, true, 30);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].executor, TX);
    assert.equal(calls[1].executor, TX);
    assert.match(calls[0].text, /UPDLOCK, HOLDLOCK/);
    assert.deepEqual(calls[0].params, { id: INT(7) });
    assert.deepEqual(calls[1].params, { id: INT(7), memberId: INT(30) });
    assert.equal(result.groupSessionId, 7);
  });

  it("UC 2.45: findSession sends NULL as member when none is given", async () => {
    answer(rows(sessionRow()));
    await repo.findSession(null, 7);
    assert.deepEqual(calls[0].params.memberId, INT(null));
  });

  it("UC 2.45: findSession returns null when the session does not exist", async () => {
    answer(rows());
    assert.equal(await repo.findSession(null, 99, false), null);
  });
});

describe("findRegistrations", () => {
  it("UC 2.45: findRegistrations maps every participation and includes the cancelled ones by default", async () => {
    answer(
      rows(
        { PurchasedPackageID: 90, MemberID: 30, MemberName: "Nguyen A", Status: "Registered" },
        { PurchasedPackageID: 91, MemberID: 31, MemberName: "Le C", Status: "Cancelled" },
      ),
    );
    assert.deepEqual(await repo.findRegistrations(null, 7), [
      { purchasedPackageId: 90, member: { memberId: 30, fullName: "Nguyen A" }, status: "REGISTERED" },
      { purchasedPackageId: 91, member: { memberId: 31, fullName: "Le C" }, status: "CANCELLED" },
    ]);
    assert.deepEqual(calls[0].params, { id: INT(7), onlyRegistered: [sql.Bit, 0] });
  });

  it("UC 2.45: findRegistrations with onlyRegistered sends 1 (UC 2.45 step 5)", async () => {
    answer(rows());
    assert.deepEqual(await repo.findRegistrations(TX, 7, true), []);
    assert.deepEqual(calls[0].params.onlyRegistered, [sql.Bit, 1]);
  });
});

describe("findRegisteredContacts", () => {
  it("UC 2.10: findRegisteredContacts maps the members with their email", async () => {
    answer(rows({ MemberID: 30, MemberName: "Nguyen A", Email: "a@example.test" }));
    assert.deepEqual(await repo.findRegisteredContacts(TX, 7), [
      { memberId: 30, fullName: "Nguyen A", email: "a@example.test" },
    ]);
    assert.deepEqual(calls[0].params, { id: INT(7) });
  });

  it("UC 2.10: findRegisteredContacts returns an empty list when nobody is registered", async () => {
    answer(rows());
    assert.deepEqual(await repo.findRegisteredContacts(null, 7), []);
  });
});

describe("findInstructorOn", () => {
  it("UC 2.10: findInstructorOn returns the row of the employee on the date (GRP-03)", async () => {
    const row = {
      EmployeeID: 11,
      FullName: "Tran Van B",
      Role: "PT",
      Status: "Active",
      BranchID: 4,
      BranchName: "District 1",
      OpenTime: "06:00:00",
      CloseTime: "22:00:00",
      MaxCapacity: 30,
    };
    answer(rows(row));
    assert.deepEqual(await repo.findInstructorOn(null, 11, "2026-11-15"), row);
    assert.deepEqual(calls[0].params, { id: INT(11), d: DATE("2026-11-15") });
  });

  it("UC 2.10: findInstructorOn returns null when the employee does not exist", async () => {
    answer(rows());
    assert.equal(await repo.findInstructorOn(null, 99, "2026-11-15"), null);
  });
});

describe("findTimeSlotOn", () => {
  it("UC 2.10: findTimeSlotOn returns the time slot row on the date", async () => {
    const row = { TimeSlotID: 3, StartTime: "18:00:00", EndTime: "19:00:00", HasStarted: false };
    answer(rows(row));
    assert.deepEqual(await repo.findTimeSlotOn(TX, 3, "2026-11-15"), row);
    assert.deepEqual(calls[0].params, { id: INT(3), d: DATE("2026-11-15") });
  });

  it("UC 2.10: findTimeSlotOn returns null when the time slot does not exist", async () => {
    answer(rows());
    assert.equal(await repo.findTimeSlotOn(null, 99, "2026-11-15"), null);
  });
});

describe("instructorSlotTaken", () => {
  it("UC 2.10: instructorSlotTaken is true when the instructor already teaches on the slot (GRP-04)", async () => {
    answer(rows({ N: 1 }));
    assert.equal(await repo.instructorSlotTaken(TX, 11, "2026-11-15", 3, 7), true);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      e: INT(11),
      d: DATE("2026-11-15"),
      slot: INT(3),
      except: INT(7),
    });
  });

  it("UC 2.10: instructorSlotTaken is false and sends NULL without an excepted session", async () => {
    answer(rows({ N: 0 }));
    assert.equal(await repo.instructorSlotTaken(TX, 11, "2026-11-15", 3), false);
    assert.deepEqual(calls[0].params.except, INT(null));
  });
});

describe("insertSession", () => {
  it("UC 2.10: insertSession sends the session fields and returns the new id", async () => {
    answer(rows({ Id: 40 }));
    const id = await repo.insertSession(TX, {
      sessionDate: "2026-11-15",
      groupClassId: 2,
      instructorId: 11,
      timeSlotId: 3,
      capacity: 20,
    });
    assert.equal(id, 40);
    assert.deepEqual(calls[0].params, {
      d: DATE("2026-11-15"),
      classId: INT(2),
      e: INT(11),
      slot: INT(3),
      capacity: INT(20),
    });
    assert.match(calls[0].text, /'Scheduled'/);
  });

  it("UC 2.10: insertSession passes on UQ_GS_Instructor as 409 DUPLICATE_VALUE", async () => {
    answer(dbError(2627));
    await rejectsWith(
      repo.insertSession(TX, { sessionDate: "2026-11-15", groupClassId: 2, instructorId: 11, timeSlotId: 3, capacity: 20 }),
      409,
      "DUPLICATE_VALUE",
    );
  });

  it("UC 2.10: insertSession passes on a trigger THROW as 409 BUSINESS_RULE_VIOLATION", async () => {
    answer(dbError(50070));
    await rejectsWith(
      repo.insertSession(TX, { sessionDate: "2026-11-15", groupClassId: 2, instructorId: 11, timeSlotId: 3, capacity: 99 }),
      409,
      "BUSINESS_RULE_VIOLATION",
    );
  });
});

describe("setInstructor", () => {
  it("UC 2.10: setInstructor is true when the Scheduled session is updated (GRP-06)", async () => {
    answer(affected(1));
    assert.equal(await repo.setInstructor(TX, 7, 12), true);
    assert.deepEqual(calls[0].params, { id: INT(7), e: INT(12) });
  });

  it("UC 2.10: setInstructor is false when the session is not Scheduled", async () => {
    answer(affected(0));
    assert.equal(await repo.setInstructor(TX, 7, 12), false);
  });
});

describe("cancelSession", () => {
  it("UC 2.10: cancelSession is true when the Scheduled session is cancelled (GRP-06)", async () => {
    answer(affected(1));
    assert.equal(await repo.cancelSession(TX, 7), true);
    assert.deepEqual(calls[0].params, { id: INT(7) });
  });

  it("UC 2.10: cancelSession is false when the session is not Scheduled", async () => {
    answer(affected(0));
    assert.equal(await repo.cancelSession(TX, 7), false);
  });

  it("UC 2.10: cancelSession passes on a deadlock as 503 SERVICE_UNAVAILABLE", async () => {
    answer(dbError(1205));
    await rejectsWith(repo.cancelSession(TX, 7), 503, "SERVICE_UNAVAILABLE");
  });
});

describe("completeSession", () => {
  it("UC 2.44: completeSession is true when the ended Scheduled session is completed (GRP-07)", async () => {
    answer(affected(1));
    assert.equal(await repo.completeSession(TX, 7), true);
    assert.deepEqual(calls[0].params, { id: INT(7) });
  });

  it("UC 2.44: completeSession is false when the session has not ended or is not Scheduled", async () => {
    answer(affected(0));
    assert.equal(await repo.completeSession(TX, 7), false);
  });
});

// ---------- Registrations ----------

describe("memberIsRegistered", () => {
  it("UC 2.42: memberIsRegistered is true when the member has a Registered place", async () => {
    answer(rows({ N: 1 }));
    assert.equal(await repo.memberIsRegistered(TX, 7, 30), true);
    assert.deepEqual(calls[0].params, { id: INT(7), memberId: INT(30) });
  });

  it("UC 2.42: memberIsRegistered is false when the member has no Registered place", async () => {
    answer(rows({ N: 0 }));
    assert.equal(await repo.memberIsRegistered(TX, 7, 30), false);
  });
});

describe("findMemberOverlap", () => {
  it("UC 2.42: findMemberOverlap sends the member, date, slot and excepted session", async () => {
    answer(rows());
    await repo.findMemberOverlap(TX, 30, "2026-11-15", 3, 7);
    assert.deepEqual(calls[0].params, {
      memberId: INT(30),
      d: DATE("2026-11-15"),
      slot: INT(3),
      except: INT(7),
    });
  });

  it("UC 2.42: findMemberOverlap returns null when the member is free", async () => {
    answer(rows());
    assert.equal(await repo.findMemberOverlap(TX, 30, "2026-11-15", 3), null);
    assert.deepEqual(calls[0].params.except, INT(null));
  });

  it("UC 2.42: findMemberOverlap maps a PT appointment (UC 2.42 AF3)", async () => {
    answer(
      rows({ Kind: "PT_APPOINTMENT", ActivityID: 55, Name: "Pham D", TimeSlotID: 3, StartTime: "18:00:00", EndTime: "19:00:00" }),
    );
    assert.deepEqual(await repo.findMemberOverlap(TX, 30, "2026-11-15", 3), {
      type: "PT_APPOINTMENT",
      appointmentId: 55,
      ptName: "Pham D",
      date: "2026-11-15",
      timeSlot: { timeSlotId: 3, startTime: "18:00", endTime: "19:00" },
    });
  });

  it("UC 2.42: findMemberOverlap maps a group session (UC 2.42 AF3)", async () => {
    answer(
      rows({
        Kind: "GROUP_SESSION",
        ActivityID: 8,
        Name: "Zumba",
        TimeSlotID: 3,
        StartTime: at("1970-01-01 18:00"),
        EndTime: at("1970-01-01 19:00"),
      }),
    );
    assert.deepEqual(await repo.findMemberOverlap(TX, 30, "2026-11-15", 3, 7), {
      type: "GROUP_SESSION",
      groupSessionId: 8,
      className: "Zumba",
      date: "2026-11-15",
      timeSlot: { timeSlotId: 3, startTime: "18:00", endTime: "19:00" },
    });
  });
});

describe("register", () => {
  it("UC 2.42: register brings a cancelled registration back to Registered without an insert (GRP-11)", async () => {
    answer(affected(1));
    assert.equal(await repo.register(TX, 7, 90), undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, TX);
    assert.match(calls[0].text, /UPDATE dbo\.GROUP_PARTICIPATION/);
    assert.deepEqual(calls[0].params, { id: INT(7), pp: INT(90) });
  });

  it("UC 2.42: register inserts a new row when there is no cancelled registration", async () => {
    answer(affected(0), affected(1));
    await repo.register(TX, 7, 90);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].executor, TX);
    assert.match(calls[1].text, /INSERT INTO dbo\.GROUP_PARTICIPATION/);
    assert.deepEqual(calls[1].params, { id: INT(7), pp: INT(90) });
  });

  it("UC 2.42: register passes on a duplicate registration as 409 DUPLICATE_VALUE", async () => {
    answer(affected(0), dbError(2627));
    await rejectsWith(repo.register(TX, 7, 90), 409, "DUPLICATE_VALUE");
  });

  it("UC 2.42: register passes on a trigger THROW (full session) as 409 BUSINESS_RULE_VIOLATION", async () => {
    answer(affected(0), dbError(50090));
    await rejectsWith(repo.register(TX, 7, 90), 409, "BUSINESS_RULE_VIOLATION");
  });
});

describe("cancelRegistration", () => {
  it("UC 2.43: cancelRegistration is true when the Registered place is cancelled", async () => {
    answer(affected(1));
    assert.equal(await repo.cancelRegistration(TX, 7, 90), true);
    assert.deepEqual(calls[0].params, { id: INT(7), pp: INT(90) });
  });

  it("UC 2.43: cancelRegistration is false when the package has no Registered place", async () => {
    answer(affected(0));
    assert.equal(await repo.cancelRegistration(TX, 7, 90), false);
  });
});
