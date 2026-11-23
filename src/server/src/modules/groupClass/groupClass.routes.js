'use strict';
// Group class endpoints (API Contract v1.2, Table 25). One router per base path; routes.js mounts them:
//   /group-class-categories, /group-classes, /group-sessions
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { pageQuery } = require('../../shared/pagination');
const { GroupSessionStatus } = require('../../shared/enums');
const controller = require('./groupClass.controller');

const id = z.coerce.number().int().positive();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use yyyy-MM-dd.');
const label = z.string().trim().min(1).max(100);
const boolQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

const EMPLOYEES = ['RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'];
const TIMETABLE_READERS = ['MEMBER', 'INSTRUCTOR', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'];

// ---- /group-class-categories ----
const categories = Router();
const categoryParams = z.object({ categoryId: id });
const categoryBody = z.object({ categoryName: z.string().trim().min(1).max(50) });
categories.get('/', authenticate, authorize('MEMBER', ...EMPLOYEES), controller.listCategories);
categories.post('/', authenticate, authorize('ADMIN'), validate({ body: categoryBody }), controller.createCategory);
categories.patch('/:categoryId', authenticate, authorize('ADMIN'), validate({ params: categoryParams, body: categoryBody }), controller.renameCategory);
categories.delete('/:categoryId', authenticate, authorize('ADMIN'), validate({ params: categoryParams }), controller.deleteCategory);

// ---- /group-classes ----
const classes = Router();
const classParams = z.object({ groupClassId: id });
classes.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate({ body: z.object({ className: label, groupClassCategoryId: id }) }),
  controller.createClass,
);
classes.patch(
  '/:groupClassId',
  authenticate,
  authorize('ADMIN'),
  validate({
    params: classParams,
    body: z
      .object({ className: label.optional(), groupClassCategoryId: id.optional() })
      .refine((b) => b.className !== undefined || b.groupClassCategoryId !== undefined, { message: 'Give className or groupClassCategoryId.' }),
  }),
  controller.updateClass,
);
classes.delete('/:groupClassId', authenticate, authorize('ADMIN'), validate({ params: classParams }), controller.deleteClass);

// ---- /group-sessions ----
const sessions = Router();
const sessionParams = z.object({ groupSessionId: id });
const packageBody = z.object({ purchasedPackageId: id });

sessions.get(
  '/',
  authenticate,
  authorize(...TIMETABLE_READERS),
  validate({
    query: pageQuery.extend({
      branchId: id.optional(),
      groupClassCategoryId: id.optional(),
      groupClassId: id.optional(),
      instructorId: id.optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
      status: z.enum(GroupSessionStatus.values).optional(),
      mine: boolQuery.optional(),
    }),
  }),
  controller.listSessions,
);
sessions.get('/:groupSessionId', authenticate, authorize(...TIMETABLE_READERS), validate({ params: sessionParams }), controller.getSession);
sessions.post(
  '/',
  authenticate,
  authorize('BRANCH_MANAGER', 'ADMIN'),
  validate({
    body: z.object({
      groupClassId: id,
      sessionDate: isoDate,
      timeSlotId: id,
      instructorId: id,
      capacity: z.number().int().positive(),
    }),
  }),
  controller.createSession,
);
sessions.post(
  '/:groupSessionId/reassign',
  authenticate,
  authorize('BRANCH_MANAGER', 'ADMIN'),
  validate({ params: sessionParams, body: z.object({ instructorId: id }) }),
  controller.reassign,
);
sessions.post('/:groupSessionId/cancel', authenticate, authorize('BRANCH_MANAGER', 'ADMIN'), validate({ params: sessionParams }), controller.cancelSession);
sessions.post('/:groupSessionId/complete', authenticate, authorize('INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'), validate({ params: sessionParams }), controller.completeSession);
sessions.post(
  '/:groupSessionId/registrations',
  authenticate,
  authorize('MEMBER'),
  validate({ params: sessionParams, body: packageBody }),
  controller.register,
);
sessions.post(
  '/:groupSessionId/cancel-registration',
  authenticate,
  authorize('MEMBER'),
  validate({ params: sessionParams, body: packageBody }),
  controller.cancelRegistration,
);

module.exports = { categories, classes, sessions };
