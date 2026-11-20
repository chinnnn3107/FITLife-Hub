/**
 * Group class calls (API Contract v1.2, Table 25) used by:
 *   pages/member/group-classes.html, pages/staff/group-sessions.html, pages/management/group-classes.html
 * The branch of a session is the branch of its instructor on that date; the free places are computed by the server.
 */
import { api } from './apiClient.js';

export const groupClasses = {
  /** [{ groupClassCategoryId, categoryName, classes: [{ groupClassId, className }] }] */
  categories: () => api.get('/group-class-categories'),
  createCategory: (categoryName) => api.post('/group-class-categories', { body: { categoryName } }),
  renameCategory: (id, categoryName) => api.patch(`/group-class-categories/${id}`, { body: { categoryName } }),
  deleteCategory: (id) => api.delete(`/group-class-categories/${id}`),

  createClass: (body) => api.post('/group-classes', { body }),
  updateClass: (id, body) => api.patch(`/group-classes/${id}`, { body }),
  deleteClass: (id) => api.delete(`/group-classes/${id}`),

  /** Returns { data, meta }. query: branchId, groupClassCategoryId, groupClassId, instructorId, from, to, status, mine */
  listSessions: (query) => api.get('/group-sessions', { query, raw: true }),
  /** Staff also get registrations: [{ purchasedPackageId, member, status }]. */
  getSession: (id) => api.get(`/group-sessions/${id}`),
  createSession: (body) => api.post('/group-sessions', { body }),
  reassign: (id, instructorId) => api.post(`/group-sessions/${id}/reassign`, { body: { instructorId } }),
  cancelSession: (id) => api.post(`/group-sessions/${id}/cancel`),
  completeSession: (id) => api.post(`/group-sessions/${id}/complete`),

  /** { groupSessionId, purchasedPackageId, status: REGISTERED, freePlaces } */
  register: (id, purchasedPackageId) => api.post(`/group-sessions/${id}/registrations`, { body: { purchasedPackageId } }),
  cancelRegistration: (id, purchasedPackageId) => api.post(`/group-sessions/${id}/cancel-registration`, { body: { purchasedPackageId } }),

  /** The member's GroupClass packages (all states). */
  myGroupPackages: () => api.get('/members/me/purchased-packages', { query: { packageType: 'GROUP_CLASS', pageSize: 100 } }),
  timeSlots: () => api.get('/time-slots'),
  branches: () => api.get('/branches', { auth: false }),
};
