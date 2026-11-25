/**
 * Branch, amenity and time-slot calls (API Contract v1.2, Section 4.2) used by:
 *   pages/management/branches.html, pages/management/time-slots.html
 * Reading is open to every role; every change is Admin only (UC 2.23, UC 2.24).
 */
import { api } from './apiClient.js';

export const facilities = {
  /** [{ branchId, branchName, phoneNumber, address, openTime, closeTime, maxCapacity, amenities: [{ amenityId, amenityName }], managerName }] */
  branches: () => api.get('/branches', { auth: false }),
  /** body: { branchName, phoneNumber, address, openTime, closeTime, maxCapacity, amenityIds } */
  createBranch: (body) => api.post('/branches', { body }),
  /** body: any field of createBranch. 409 DUPLICATE_VALUE (name, address or phone), 422 (opening before closing, capacity above 0). */
  updateBranch: (id, body) => api.patch(`/branches/${id}`, { body }),

  /** [{ amenityId, amenityName, description }]: the shared list; an amenity may belong to no branch. */
  amenities: () => api.get('/amenities', { auth: false }),
  createAmenity: (body) => api.post('/amenities', { body }),
  updateAmenity: (id, body) => api.patch(`/amenities/${id}`, { body }),

  /** [{ timeSlotId, startTime, endTime, isUsed }]: the one-hour slots. A used slot cannot change (409 IN_USE). */
  timeSlots: () => api.get('/time-slots'),
  /** body: { startTime, endTime } as 'HH:mm', one hour apart. 409 DUPLICATE_VALUE, TIME_SLOT_OVERLAP. */
  createTimeSlot: (body) => api.post('/time-slots', { body }),
  updateTimeSlot: (id, body) => api.patch(`/time-slots/${id}`, { body }),
  deleteTimeSlot: (id) => api.delete(`/time-slots/${id}`),
};
