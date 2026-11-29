"use strict";
// Enumerations: the API value (UPPER_SNAKE_CASE) and the value stored in the database (PascalCase).
// API Contract v1.2, Table 7. Repositories call toDb() before writing and toApi() after reading.
//
// Example:
//   PaymentMethod.toDb('VNPAY')   -> 'VNPay'
//   PaymentMethod.toApi('VNPay')  -> 'VNPAY'
//   PaymentMethod.values          -> ['CASH', 'VNPAY', 'CARD']

// apiToDb: { API value: database value }
function makeEnum(apiToDb) {
  const values = Object.keys(apiToDb);

  function toDb(apiValue) {
    if (apiValue === null || apiValue === undefined) return apiValue;
    return apiToDb[apiValue];
  }

  function toApi(dbValue) {
    if (dbValue === null || dbValue === undefined) return null;

    for (const apiValue of values)
      if (apiToDb[apiValue] === dbValue) return apiValue;

    return dbValue; // unknown value: returned unchanged
  }

  return { values: values, toDb: toDb, toApi: toApi };
}

const Role = makeEnum({
  MEMBER: "Member",
  RECEPTIONIST: "Receptionist",
  PT: "PT",
  INSTRUCTOR: "Instructor",
  BRANCH_MANAGER: "BranchManager",
  ADMIN: "Admin",
});
const AccountStatus = makeEnum({ ACTIVE: "Active", DISABLED: "Disabled" });
const EmployeeStatus = makeEnum({ WORKING: "Working", LEFT: "Left" });
const WorkScheduleStatus = makeEnum({
  SCHEDULED: "Scheduled",
  CANCELLED: "Cancelled",
});
const Gender = makeEnum({ MALE: "Male", FEMALE: "Female" });

const PackageType = makeEnum({
  GYM: "Gym",
  GROUP_CLASS: "GroupClass",
  PT: "PT",
  SPA: "Spa",
});
const PackageState = makeEnum({
  VALID: "Valid",
  EXPIRED: "Expired",
  USED_UP: "UsedUp",
});
const ProductType = makeEnum({
  WHEY_PROTEIN: "WheyProtein",
  WATER_BOTTLE: "WaterBottle",
  YOGA_MAT: "YogaMat",
});
const PaymentMethod = makeEnum({ CASH: "Cash", VNPAY: "VNPay", CARD: "Card" });

const AppointmentStatus = makeEnum({
  BOOKED: "Booked",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "NoShow",
});
const BookingRequestStatus = makeEnum({ PENDING: "Pending", CLOSED: "Closed" });
const CancelledBy = makeEnum({
  MEMBER: "Member",
  PT: "PT",
  RECEPTIONIST: "Receptionist",
  SYSTEM: "System",
});

const GroupSessionStatus = makeEnum({
  SCHEDULED: "Scheduled",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
});
const ExerciseCategory = makeEnum({
  GYM: "Gym",
  YOGA: "Yoga",
  CARDIO: "Cardio",
  STRETCHING: "Stretching",
});
const ExerciseLevel = makeEnum({
  BEGINNER: "Beginner",
  INTERMEDIATE: "Intermediate",
  ADVANCED: "Advanced",
});

const GroupParticipationStatus = makeEnum({
  REGISTERED: "Registered",
  CANCELLED: "Cancelled",
});

module.exports = {
  Role,
  AccountStatus,
  EmployeeStatus,
  WorkScheduleStatus,
  Gender,
  PackageType,
  PackageState,
  ProductType,
  PaymentMethod,
  AppointmentStatus,
  BookingRequestStatus,
  CancelledBy,
  GroupSessionStatus,
  GroupParticipationStatus,
  ExerciseCategory,
  ExerciseLevel,
};
