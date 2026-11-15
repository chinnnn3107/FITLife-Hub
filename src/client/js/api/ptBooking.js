/**
 * PT booking calls (API Contract v1.2, Tables 15 and 17) used by:
 *   pages/member/book-pt.html, pages/member/bookings.html, pages/staff/sessions.html
 *
 * With a real session every function calls the API through apiClient. With a dev-preview
 * (mock) session it answers from an in-memory store kept in sessionStorage, with the same
 * response shapes and the main rules (free slots, sessions left, cancel window, completion
 * after the end, rating once), so the screens and their error states can be tried without a backend.
 */
import { api, ApiError } from './apiClient.js';
import { getSession } from '../core/session.js';
import { t } from '../i18n/index.js';
import { toIsoDate, addDays } from '../utils/format.js';

const isMock = () => Boolean(getSession()?.mock);

// ------------------------------------------------------------------ real API

const real = {
  myPtPackages: () => api.get('/members/me/purchased-packages', { query: { packageType: 'PT', pageSize: 100 } }),
  availableSlots: (purchasedPackageId, date) => api.get(`/purchased-packages/${purchasedPackageId}/available-slots`, { query: { date } }),
  book: (body) => api.post('/pt-appointments', { body }),
  listAppointments: (query) => api.get('/pt-appointments', { query, raw: true }),
  cancel: (id) => api.post(`/pt-appointments/${id}/cancel`),
  noShow: (id, absentParty) => api.post(`/pt-appointments/${id}/no-show`, { body: { absentParty } }),
  complete: (id) => api.post(`/pt-appointments/${id}/complete`),
  rate: (id, rating) => api.post(`/pt-appointments/${id}/rating`, { body: { rating } }),
};

// ------------------------------------------------------------------ mock store (dev preview only)

const STORE_KEY = 'fitlife.mock.ptBooking';
const BRANCH = { branchId: 5, branchName: 'District 5' };
const TRAINER = { trainerId: 201, fullName: 'Lê Minh' };
const SHIFTS = {
  MORNING: { shiftName: 'Morning', startTime: '06:00', endTime: '12:00' },
  EVENING: { shiftName: 'Evening', startTime: '17:00', endTime: '22:00' },
};
const pad = (n) => String(n).padStart(2, '0');
const hourSlot = (h) => ({ timeSlotId: h - 5, startTime: `${pad(h)}:00`, endTime: `${pad(h + 1)}:00` });

function seed() {
  const today = new Date();
  const day = (n) => toIsoDate(addDays(today, n));
  // PT Lê Minh works every day except Sunday: evening shift, plus mornings on Mon / Wed / Fri.
  const schedules = [];
  for (let n = -21; n <= 30; n += 1) {
    const d = addDays(today, n);
    if (d.getDay() === 0) continue;
    schedules.push({ workScheduleId: 9000 + (n + 21) * 2, date: toIsoDate(d), shift: SHIFTS.EVENING });
    if ([1, 3, 5].includes(d.getDay())) schedules.push({ workScheduleId: 9001 + (n + 21) * 2, date: toIsoDate(d), shift: SHIFTS.MORNING });
  }
  const pkg = {
    purchasedPackageId: 501,
    invoiceId: 3001,
    member: { memberId: 1021, fullName: 'Nguyễn An' },
    package: { packageId: 4, packageName: 'PT 1-on-1 (12 sessions)', packageType: 'PT', durationDays: 120 },
    soldAtBranchId: 5,
    pricePaid: 4800000,
    startDate: day(-30),
    endDate: day(89),
    state: 'VALID',
    totalSessions: 12,
    remainingSessions: 0,
    trainer: { ...TRAINER, ...BRANCH },
  };
  const store = { packages: [pkg], schedules, appointments: [], nextId: 77001 };
  const ws = (date, shiftName) => schedules.find((s) => s.date === date && s.shift.shiftName === shiftName);
  const add = (n, hour, status, extra = {}, member = pkg.member) => {
    const s = ws(day(n), hour < 12 ? 'Morning' : 'Evening');
    if (!s) return; // the PT does not work that day (Sunday)
    store.appointments.push({ id: store.nextId++, ppId: member === pkg.member ? 501 : 0, member, wsId: s.workScheduleId, date: s.date, hour, status, rating: null, cancelledBy: null, cancelledAt: null, commissionAmount: null, ...extra });
  };
  add(-14, 18, 'COMPLETED', { rating: 5, commissionAmount: 200000 });
  add(-9, 18, 'CANCELLED', { cancelledBy: 'MEMBER', cancelledAt: `${day(-10)}T20:30:00+07:00` });
  add(-7, 18, 'COMPLETED', { commissionAmount: 200000 });
  add(-2, 19, 'COMPLETED', { commissionAmount: 200000 });
  add(-1, 17, 'BOOKED'); // ended without confirmation -> PT completes it, or the receptionist records a no-show
  add(2, 18, 'BOOKED');
  add(4, 19, 'BOOKED');
  add(0, 20, 'BOOKED', {}, { memberId: 1030, fullName: 'Trần Bảo Linh' });
  add(1, 17, 'BOOKED', {}, { memberId: 1031, fullName: 'Phạm Đức Huy' });
  const used = store.appointments.filter((a) => a.ppId === 501 && a.status !== 'CANCELLED').length;
  pkg.remainingSessions = pkg.totalSessions - used;
  return store;
}

function load() {
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  const store = seed();
  save(store);
  return store;
}

function save(store) {
  try {
    window.sessionStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

const fail = (status, code) => {
  throw new ApiError({ status, code, message: t(`errors.${code}`) });
};
const at = (date, hour) => new Date(`${date}T${pad(hour)}:00:00`);
const nowIso = () => {
  const d = new Date();
  return `${toIsoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00+07:00`;
};

function view(store, a) {
  const pkg = store.packages.find((p) => p.purchasedPackageId === a.ppId);
  const startsAt = at(a.date, a.hour);
  const endsAt = at(a.date, a.hour + 1);
  return {
    appointmentId: a.id,
    purchasedPackageId: a.ppId,
    status: a.status,
    date: a.date,
    timeSlot: hourSlot(a.hour),
    startsAt: `${a.date}T${pad(a.hour)}:00:00+07:00`,
    endsAt: `${a.date}T${pad(a.hour + 1)}:00:00+07:00`,
    hasStarted: startsAt <= new Date(),
    hasEnded: endsAt <= new Date(),
    member: a.member,
    trainer: TRAINER,
    branch: BRANCH,
    workScheduleId: a.wsId,
    cancelledBy: a.cancelledBy,
    cancelledAt: a.cancelledAt,
    rating: a.rating,
    commissionAmount: a.commissionAmount,
    remainingSessions: pkg ? pkg.remainingSessions : null,
  };
}

const delay = (value) => new Promise((done) => setTimeout(() => done(value), 250));

const mock = {
  async myPtPackages() {
    const store = load();
    const count = (pp, status) => store.appointments.filter((a) => a.ppId === pp.purchasedPackageId && a.status === status).length;
    return delay(store.packages.map((pp) => ({ ...pp, bookedSessions: count(pp, 'BOOKED'), completedSessions: count(pp, 'COMPLETED') })));
  },

  async availableSlots(ppId, date) {
    const store = load();
    const pkg = store.packages.find((p) => p.purchasedPackageId === ppId);
    if (!pkg) fail(404, 'NOT_FOUND');
    if (date < pkg.startDate || date > pkg.endDate) fail(409, 'PACKAGE_NOT_VALID');
    if (pkg.remainingSessions <= 0) fail(409, 'NO_SESSIONS_LEFT');
    const slots = [];
    store.schedules
      .filter((s) => s.date === date)
      .forEach((s) => {
        for (let h = Number(s.shift.startTime.slice(0, 2)); h < Number(s.shift.endTime.slice(0, 2)); h += 1) {
          const taken = store.appointments.some((a) => a.wsId === s.workScheduleId && a.hour === h && a.status !== 'CANCELLED');
          if (!taken && at(date, h) > new Date()) {
            slots.push({ workScheduleId: s.workScheduleId, branch: BRANCH, shift: s.shift, timeSlot: hourSlot(h) });
          }
        }
      });
    slots.sort((x, y) => x.timeSlot.startTime.localeCompare(y.timeSlot.startTime));
    return delay(slots);
  },

  async book({ purchasedPackageId, workScheduleId, timeSlotId }) {
    const store = load();
    const pkg = store.packages.find((p) => p.purchasedPackageId === purchasedPackageId);
    const s = store.schedules.find((x) => x.workScheduleId === workScheduleId);
    const hour = timeSlotId + 5;
    if (!pkg || !s) fail(404, 'NOT_FOUND');
    if (at(s.date, hour) <= new Date()) fail(409, 'SLOT_ALREADY_STARTED');
    if (pkg.remainingSessions <= 0) fail(409, 'NO_SESSIONS_LEFT');
    if (store.appointments.some((a) => a.wsId === workScheduleId && a.hour === hour && a.status !== 'CANCELLED')) fail(409, 'PT_SLOT_TAKEN');
    if (store.appointments.some((a) => a.member.memberId === pkg.member.memberId && a.date === s.date && a.hour === hour && a.status !== 'CANCELLED')) {
      fail(409, 'MEMBER_SLOT_OVERLAP');
    }
    const a = { id: store.nextId++, ppId: purchasedPackageId, member: pkg.member, wsId: workScheduleId, date: s.date, hour, status: 'BOOKED', rating: null, cancelledBy: null, cancelledAt: null, commissionAmount: null };
    store.appointments.push(a);
    pkg.remainingSessions -= 1;
    save(store);
    return delay(view(store, a));
  },

  async listAppointments(query = {}) {
    const store = load();
    const user = getSession()?.user;
    let rows = store.appointments.map((a) => view(store, a));
    if (user?.role === 'MEMBER') rows = rows.filter((a) => a.member.memberId === 1021);
    if (query.status) rows = rows.filter((a) => a.status === query.status);
    if (query.from) rows = rows.filter((a) => a.date >= query.from);
    if (query.to) rows = rows.filter((a) => a.date <= query.to);
    rows.sort((x, y) => (query.sort === '-date' ? y.startsAt.localeCompare(x.startsAt) : x.startsAt.localeCompare(y.startsAt)));
    const pageSize = query.pageSize || 20;
    return delay({ data: rows.slice(0, pageSize), meta: { page: 1, pageSize, totalItems: rows.length, totalPages: 1 } });
  },

  async cancel(id) {
    return change(id, (a, v, store) => {
      if (a.status !== 'BOOKED') fail(409, 'APPOINTMENT_STATE_INVALID');
      if (v.hasStarted) fail(409, 'CANCEL_WINDOW_PASSED');
      Object.assign(a, { status: 'CANCELLED', cancelledBy: getSession()?.user?.role === 'PT' ? 'PT' : 'MEMBER', cancelledAt: nowIso() });
      returnSession(store, a);
    });
  },

  async noShow(id, absentParty) {
    const result = await change(id, (a, v, store) => {
      if (a.status !== 'BOOKED') fail(409, 'APPOINTMENT_STATE_INVALID');
      if (!v.hasStarted) fail(409, 'APPOINTMENT_NOT_STARTED');
      Object.assign(a, { status: 'CANCELLED', cancelledBy: 'RECEPTIONIST', cancelledAt: nowIso() });
      returnSession(store, a);
    });
    return { ...result, absentParty };
  },

  async complete(id) {
    return change(id, (a, v) => {
      if (a.status !== 'BOOKED') fail(409, 'APPOINTMENT_STATE_INVALID');
      if (!v.hasEnded) fail(409, 'SESSION_NOT_ENDED');
      Object.assign(a, { status: 'COMPLETED', commissionAmount: 200000 });
    });
  },

  async rate(id, rating) {
    await change(id, (a) => {
      if (a.status !== 'COMPLETED') fail(409, 'NOT_COMPLETED');
      if (a.rating != null) fail(409, 'ALREADY_RATED');
      a.rating = rating;
    });
    return { appointmentId: id, rating };
  },
};

function returnSession(store, a) {
  const pkg = store.packages.find((p) => p.purchasedPackageId === a.ppId);
  if (pkg) pkg.remainingSessions = Math.min(pkg.totalSessions, pkg.remainingSessions + 1);
}

async function change(id, apply) {
  const store = load();
  const a = store.appointments.find((x) => x.id === id);
  if (!a) fail(404, 'NOT_FOUND');
  apply(a, view(store, a), store);
  save(store);
  return delay(view(store, a));
}

// ------------------------------------------------------------------ public API

const pick = (name) => (...args) => (isMock() ? mock : real)[name](...args);

export const ptBooking = {
  /** Member's PT packages (all states), newest valid first. */
  myPtPackages: pick('myPtPackages'),
  /** Free slots of the assigned PT on a date: [{ workScheduleId, branch, shift, timeSlot }]. */
  availableSlots: pick('availableSlots'),
  book: pick('book'),
  /** Returns { data, meta }. */
  listAppointments: pick('listAppointments'),
  cancel: pick('cancel'),
  noShow: pick('noShow'),
  complete: pick('complete'),
  rate: pick('rate'),
};
