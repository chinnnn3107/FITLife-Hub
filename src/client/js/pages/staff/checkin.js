/**
 * Receptionist check-in / check-out at the desk - UC 2.20, live occupancy UC 2.22.
 * Design: UI Design v1.0, screen 2B "Counter mode" (selected option).
 *
 * Endpoints (API Contract v1.2, Sections 4.4 and 5.4):
 *   GET  /check-ins/eligibility?memberId= | ?phone=   step 2: the four checks, advice only
 *   POST /check-ins            { memberId }           step 3: record the entry (the server checks again)
 *   POST /check-ins/check-out  { memberId }           record the exit
 *   GET  /branches/{branchId}/occupancy               people inside now / capacity
 *   GET  /check-ins?date=today&pageSize=8             today's entries and exits at this branch
 *   GET  /members/{id}/purchased-packages?packageType=SPA, POST /purchased-packages/{id}/spa-visits
 *                                                     Spa visit of the member on screen (one session used)
 *
 * A USB QR scanner types the member code (FL-00128) followed by Enter, so the scan box is a normal input.
 * Without a scanner, "Bật camera" turns on camera mode (cameraScan.js): the webcam reads QR codes one after
 * another. It pauses while a member is on screen, ignores the same code for 3 seconds, turns itself on again
 * when the page opens (if the browser already allows the camera) and is off while the tab is hidden.
 * In a developer preview without backend (mock session, no 'fitlife.apiBaseUrl'), MOCK data is used.
 */
import { mountShell } from '../../layout/shell.js';
import { api, ApiError } from '../../api/apiClient.js';
import { PUBLIC_MOCK_DATA } from '../../config.js';
import { badge } from '../../components/badge.js';
import { icon } from '../../components/icons.js';
import { toast } from '../../components/toast.js';
import { confirmDialog } from '../../components/modal.js';
import { statusBadge } from '../../components/badge.js';
import { $, el, initials, replaceChildren } from '../../utils/dom.js';
import { formatDate, formatTime, toIsoDate } from '../../utils/format.js';
import { formatMemberCode, parseScan } from '../../utils/memberCode.js';
import { appUrl } from '../../core/paths.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';
import { tierLabel } from '../../components/rewards.js';
import { createCameraScanner, cameraAlreadyAllowed } from './cameraScan.js';

const ctx = mountShell({ portal: 'staff', active: 'checkin' });
const REFRESH_MS = 30000;

// ---------------------------------------------------------------------------
// Data access: real API, or an in-memory copy of the same answers for the dev preview
// ---------------------------------------------------------------------------
function createMockApi(user) {
  const now = () => new Date().toISOString();
  const pkg = (name, endDate) => [{ purchasedPackageId: 1, packageName: name, endDate, state: 'VALID' }];
  const spa = [{ purchasedPackageId: 9, package: { packageName: 'Spa Relax · 5 buổi', packageType: 'SPA' }, startDate: '2026-10-05', endDate: '2026-12-03', totalSessions: 5, remainingSessions: 3, state: 'VALID' }];
  const members = [
    {
      memberId: 128,
      fullName: 'Nguyễn Minh Anh',
      phoneNumber: '0901234567',
      tier: 'Gold',
      status: 'ACTIVE',
      packages: pkg('GYM All Access', '2027-03-29'),
    },
    {
      memberId: 342,
      fullName: 'Phạm Đức Huy',
      phoneNumber: '0912345678',
      tier: 'Silver',
      status: 'ACTIVE',
      packages: pkg('Gym 3 Months', '2027-01-10'),
      inside: true,
    },
    { memberId: 77, fullName: 'Võ Gia Bảo', phoneNumber: '0987654321', tier: 'Silver', status: 'ACTIVE', packages: [] },
    {
      memberId: 19,
      fullName: 'Hồ Nhật Nam',
      phoneNumber: '0933333333',
      tier: 'Platinum',
      status: 'DISABLED',
      packages: pkg('Gym 12 Months', '2027-06-01'),
    },
  ];
  const branch = {
    branchId: user.branchId,
    branchName: user.branchName || 'FITLife',
    openTime: '06:00',
    closeTime: '22:00',
  };
  const feed = [
    {
      checkInId: 1,
      member: { memberId: 342, fullName: 'Phạm Đức Huy' },
      checkInTime: now(),
      checkOutTime: null,
      status: 'IN_GYM',
    },
  ];
  const apiError = (status, code) => new ApiError({ status, code, message: t(`errors.${code}`) });
  const conflict = (code) => apiError(409, code);
  const find = (q) => members.find((m) => (q.memberId ? m.memberId === q.memberId : m.phoneNumber === q.phone));
  const isOpen = () => {
    const hm = formatTime(new Date());
    return hm >= branch.openTime && hm < branch.closeTime;
  };
  const evaluate = (m) => {
    const failed = {
      BRANCH_CLOSED: !isOpen(),
      ACCOUNT_DISABLED: m.status !== 'ACTIVE',
      NO_VALID_PACKAGE: !m.packages.length,
      ALREADY_CHECKED_IN: !!m.inside,
    };
    const order = ['BRANCH_CLOSED', 'ACCOUNT_DISABLED', 'NO_VALID_PACKAGE', 'ALREADY_CHECKED_IN'];
    return { failed, reason: order.find((c) => failed[c]) || null, order };
  };
  return {
    async eligibility(q) {
      const m = find(q);
      if (!m) throw apiError(404, 'NOT_FOUND');
      const { failed, reason, order } = evaluate(m);
      return {
        member: { memberId: m.memberId, fullName: m.fullName, phoneNumber: m.phoneNumber, tier: { tierName: m.tier } },
        accountStatus: m.status,
        branch: { ...branch, isOpen: !failed.BRANCH_CLOSED },
        validPackages: m.packages,
        isCheckedIn: !!m.inside,
        openCheckIn: m.inside ? { branchName: branch.branchName, checkInTime: now() } : null,
        lastVisit: { checkInTime: '2026-11-11T18:05:00+07:00', checkOutTime: '2026-11-11T19:20:00+07:00' },
        checks: order.map((code) => ({ code, passed: !failed[code] })),
        canCheckIn: !reason,
        reason,
      };
    },
    async checkIn(memberId) {
      const m = find({ memberId });
      const { reason } = evaluate(m);
      if (reason) throw conflict(reason === 'ACCOUNT_DISABLED' ? 'MEMBER_ACCOUNT_DISABLED' : reason);
      m.inside = true;
      feed.unshift({
        checkInId: Date.now(),
        member: { memberId, fullName: m.fullName },
        checkInTime: now(),
        checkOutTime: null,
        status: 'IN_GYM',
      });
      return { checkInId: Date.now(), memberId, checkInTime: now() };
    },
    async checkOut(memberId) {
      const m = find({ memberId });
      if (!m) throw apiError(404, 'NOT_FOUND');
      if (!m.inside) throw conflict('NOT_CHECKED_IN');
      m.inside = false;
      const row = feed.find((f) => f.member.memberId === memberId && f.status === 'IN_GYM');
      if (row) Object.assign(row, { checkOutTime: now(), status: 'CHECKED_OUT' });
      return { memberId, checkOutTime: now() };
    },
    async occupancy() {
      const count = 42 + members.filter((m) => m.inside).length;
      return {
        branchName: branch.branchName,
        currentCount: count,
        maxCapacity: 80,
        occupancyRate: Math.round((count / 80) * 1000) / 10,
        isFull: count >= 80,
        crowdLevel: count >= 64 ? 'HIGH' : 'MEDIUM',
      };
    },
    async feed() {
      return feed.slice(0, 8);
    },
    async spaPackages(memberId) {
      return memberId === 128 ? spa : [];
    },
    async confirmSpa(id) {
      const p = spa.find((x) => x.purchasedPackageId === id);
      p.remainingSessions -= 1;
      if (p.remainingSessions === 0) p.state = 'USED_UP';
      return { purchasedPackageId: id, remainingSessions: p.remainingSessions };
    },
  };
}

function createRealApi(user) {
  return {
    eligibility: (q) => api.get('/check-ins/eligibility', { query: q }),
    checkIn: (memberId) => api.post('/check-ins', { body: { memberId } }),
    checkOut: (memberId) => api.post('/check-ins/check-out', { body: { memberId } }),
    occupancy: () => api.get(`/branches/${user.branchId}/occupancy`),
    feed: () => api.get('/check-ins', { query: { date: toIsoDate(), pageSize: 8 } }),
    spaPackages: (memberId) => api.get(`/members/${memberId}/purchased-packages`, { query: { packageType: 'SPA', pageSize: 100 } }),
    confirmSpa: (purchasedPackageId) => api.post(`/purchased-packages/${purchasedPackageId}/spa-visits`),
  };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function checkDetail(code, data) {
  switch (code) {
    case 'BRANCH_CLOSED':
      return `${data.branch.openTime} – ${data.branch.closeTime}`;
    case 'ACCOUNT_DISABLED':
      return data.accountStatus === 'ACTIVE' ? '' : t('staff.checkin.detail.disabled');
    case 'NO_VALID_PACKAGE': {
      const p = data.validPackages[0];
      return p
        ? t('staff.checkin.detail.package', { name: p.packageName, date: formatDate(p.endDate) })
        : t('staff.checkin.detail.noPackage');
    }
    case 'ALREADY_CHECKED_IN':
      if (data.openCheckIn) {
        return t('staff.checkin.detail.inside', {
          branch: data.openCheckIn.branchName,
          time: formatTime(data.openCheckIn.checkInTime),
        });
      }
      return data.lastVisit
        ? t('staff.checkin.detail.lastVisit', {
            date: formatDate(data.lastVisit.checkInTime),
            from: formatTime(data.lastVisit.checkInTime),
            to: formatTime(data.lastVisit.checkOutTime),
          })
        : '';
    default:
      return '';
  }
}

function renderResult(data, handlers) {
  const box = $('#result');
  const { member } = data;
  const ready = data.canCheckIn;
  const status = ready
    ? badge(t('staff.checkin.ready'), 'success')
    : badge(t(`staff.checkin.reasons.${data.reason}`), data.reason === 'ALREADY_CHECKED_IN' ? 'warning' : 'danger');

  const checks = el(
    'ul',
    { class: 'checkin-checks' },
    data.checks.map((c) =>
      el(
        'li',
        { class: `checkin-checks__item ${c.passed ? 'is-ok' : 'is-failed'}` },
        el('span', { class: `dot ${c.passed ? 'ok' : 'no'}`, 'aria-hidden': 'true' }, c.passed ? '✓' : '✕'),
        el(
          'div',
          {},
          el(
            'strong',
            {},
            t(`staff.checkin.checks.${c.code}.${c.passed ? 'ok' : 'failed'}`, { branch: data.branch.branchName }),
          ),
          el('span', { class: 'u-small u-muted' }, checkDetail(c.code, data)),
        ),
      ),
    ),
  );

  // Three outcomes, as in the prototype: ready / already inside / refused (renew at the counter, UC 2.31)
  const inside = data.reason === 'ALREADY_CHECKED_IN';
  const locked = data.accountStatus !== 'ACTIVE';
  const cancelBtn = el(
    'button',
    { class: 'btn btn--outline btn--lg', type: 'button', onClick: handlers.cancel },
    t('common.cancel'),
    el('kbd', {}, 'Esc'),
  );
  let primaryBtn;
  let notice = null;
  let actions;
  if (ready) {
    primaryBtn = el(
      'button',
      { class: 'btn btn--primary btn--lg', type: 'button', onClick: handlers.confirm },
      t('staff.checkin.confirm'),
      el('kbd', {}, 'Enter'),
    );
    actions = [primaryBtn, cancelBtn];
  } else if (inside) {
    primaryBtn = el(
      'button',
      { class: 'btn btn--dark btn--lg', type: 'button', onClick: handlers.exit },
      t('staff.checkin.checkOutNow'),
      el('kbd', {}, 'Enter'),
    );
    notice = el(
      'div',
      { class: 'alert alert--info' },
      el('strong', { class: 'alert__title' }, t('staff.checkin.insideTitle')),
      el('p', { class: 'alert__text' }, t('staff.checkin.insideText')),
    );
    actions = [primaryBtn, cancelBtn];
  } else {
    notice = el(
      'div',
      { class: 'alert alert--danger' },
      el('strong', { class: 'alert__title' }, t('staff.checkin.refusedTitle')),
      el('p', { class: 'alert__text' }, t(`staff.checkin.reasonText.${data.reason}`)),
    );
    const notEligibleBtn = el('button', { class: 'btn btn--lg', type: 'button', disabled: true }, t('staff.checkin.notEligible'));
    if (locked) {
      // A locked member cannot buy or renew a package (the counter refuses it): only Cancel, no renew link.
      actions = [notEligibleBtn, cancelBtn];
    } else {
      primaryBtn = el(
        'a',
        { class: 'btn btn--dark btn--lg', href: appUrl('pages/staff/checkout.html') },
        t('staff.checkin.renew'),
      );
      actions = [notEligibleBtn, primaryBtn];
    }
  }

  replaceChildren(
    box,
    el(
      'header',
      { class: 'checkin-result__header' },
      el(
        'div',
        {},
        el('span', { class: 'u-label' }, t('staff.checkin.step2')),
        el('h2', { class: 'checkin-result__name' }, member.fullName),
        el(
          'p',
          { class: 'u-muted' },
          `${formatMemberCode(member.memberId)} · ${t('staff.checkin.tier', { tier: tierLabel(member.tier) })}`,
        ),
      ),
      status,
    ),
    el(
      'div',
      { class: 'checkin-result__body' },
      el(
        'div',
        { class: 'checkin-result__who' },
        el(
          'span',
          { class: `checkin-avatar ${ready ? '' : 'is-blocked'}`, 'aria-hidden': 'true' },
          initials(member.fullName),
        ),
        el('span', { class: 'u-small u-muted' }, member.phoneNumber || t('staff.checkin.identified')),
      ),
      el(
        'div',
        { class: 'checkin-result__checks' },
        el('span', { class: 'u-label' }, t('staff.checkin.autoChecks')),
        checks,
        notice,
        el('div', { class: 'checkin-result__actions' }, actions),
        !ready && !inside && !locked
          ? el('p', { class: 'u-small u-muted' }, el('kbd', {}, 'Esc'), ' ', t('staff.checkin.backToScan'))
          : null,
      ),
    ),
  );
  box.hidden = false;
  $('#idle').hidden = true;
  // A refused member: keep Enter away from the renew link, the next scan goes straight into the box.
  (ready || inside ? primaryBtn : $('#scan-input')).focus();
}

/** Spa packages of the member on screen; each valid one with sessions left can be used once now. */
function renderSpa(member, accountActive, packages, onConfirm) {
  const box = $('#spa');
  const sp = (key, values) => t(`staff.checkin.spa.${key}`, values);
  // UC 2.54 AF1 (B008): with no usable Spa package, say why and where one is sold.
  const anyUsable = accountActive && packages.some((pkg) => pkg.state === 'VALID' && (pkg.remainingSessions ?? 0) > 0);
  replaceChildren(
    box,
    el('header', { class: 'card__header' }, el('div', {}, el('h2', { class: 'card__title' }, sp('title')), el('p', { class: 'u-muted' }, sp('note')))),
    anyUsable ? null : el('p', { class: 'u-small', role: 'status' }, sp(packages.length ? 'noUsable' : 'noPackage'), ' ', sp('soldAtCounter')),
    el(
      'div',
      { class: 'checkin-spa__list' },
      packages.map((pkg) => {
        const left = pkg.remainingSessions ?? 0;
        const total = pkg.totalSessions ?? 0;
        const usable = accountActive && pkg.state === 'VALID' && left > 0;
        return el(
          'div',
          { class: 'checkin-spa__item' },
          el(
            'div',
            {},
            el('b', {}, pkg.package?.packageName || '—'),
            el('span', { class: 'u-small u-muted' }, `${formatDate(pkg.startDate)} – ${formatDate(pkg.endDate)} · ${sp('counts', { total, used: total - left, count: left })}`),
          ),
          usable
            ? el('button', { class: 'btn btn--primary btn--sm', type: 'button', onClick: (e) => onConfirm(pkg, e.currentTarget) }, sp('confirm'))
            : statusBadge(accountActive ? pkg.state : 'DISABLED'),
        );
      }),
    ),
  );
  box.hidden = false;
}

function renderOccupancy(o) {
  $('#occupancy').textContent = `${o.currentCount} / ${o.maxCapacity} ${t('staff.checkin.inGym')}`;
}

function renderFeed(rows) {
  const list = $('#feed');
  if (!rows.length) {
    replaceChildren(list, el('li', { class: 'checkin-feed__empty u-muted' }, t('staff.checkin.feedEmpty')));
    return;
  }
  replaceChildren(
    list,
    rows.map((r) => {
      const out = r.status === 'CHECKED_OUT';
      return el(
        'li',
        { class: 'checkin-feed__item' },
        el('span', { class: `io ${out ? 'out' : 'in'}` }, out ? 'OUT' : 'IN'),
        el(
          'div',
          {},
          el('b', {}, r.member.fullName),
          el('span', { class: 'u-small u-muted' }, formatMemberCode(r.member.memberId)),
        ),
        el('span', { class: 'u-small u-muted' }, formatTime(out ? r.checkOutTime : r.checkInTime)),
      );
    }),
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
if (ctx) {
  const { user } = ctx;
  const source = ctx.session.mock && PUBLIC_MOCK_DATA ? createMockApi(user) : createRealApi(user);
  const input = $('#scan-input');
  let current = null; // last eligibility answer
  let busy = false;
  let spaRequest = 0; // ignores a late Spa answer for a member no longer on screen

  replaceChildren($('#scan-icon'), icon('qr'));
  $('#scan-hint').textContent = t('staff.checkin.scanHint', { example: formatMemberCode(128) });

  const reset = () => {
    current = null;
    spaRequest += 1;
    $('#result').hidden = true;
    $('#spa').hidden = true;
    $('#idle').hidden = false;
    input.value = '';
    input.focus();
  };

  async function refreshSide() {
    try {
      const [occ, feed] = await Promise.all([source.occupancy(), source.feed()]);
      renderOccupancy(occ);
      renderFeed(feed);
      $('#branch-label').textContent = t('staff.checkin.branchLabel', {
        branch: occ.branchName || user.branchName || '',
      });
    } catch (err) {
      showError(err);
    }
  }

  function readScan() {
    const query = parseScan(input.value);
    if (!query) toast.warning(t('staff.checkin.badScan'));
    return query;
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    try {
      await action();
    } catch (err) {
      showError(err);
    } finally {
      busy = false;
    }
  }

  const handlers = () => ({ confirm, exit, cancel: reset });

  const lookup = () =>
    run(async () => {
      const query = readScan();
      if (!query) return;
      current = await source.eligibility(query);
      renderResult(current, handlers());
      loadSpa(current);
    });

  async function loadSpa(data) {
    const request = ++spaRequest;
    $('#spa').hidden = true;
    try {
      const packages = await source.spaPackages(data.member.memberId);
      if (request !== spaRequest) return;
      const show = () => renderSpa(data.member, data.accountStatus === 'ACTIVE', packages, confirmSpa);
      async function confirmSpa(pkg, button) {
        const left = pkg.remainingSessions ?? 0;
        const sp = (key, values) => t(`staff.checkin.spa.${key}`, values);
        const ok = await confirmDialog({
          title: sp('confirm'),
          confirmText: sp('confirm'),
          content: el(
            'dl',
            { class: 'checkin-spa__summary' },
            el('dt', {}, sp('member')), el('dd', {}, `${data.member.fullName} · ${formatMemberCode(data.member.memberId)}`),
            el('dt', {}, sp('package')), el('dd', {}, pkg.package?.packageName || '—'),
            el('dt', {}, sp('remaining')), el('dd', {}, `${left} → `, el('strong', {}, String(left - 1))),
          ),
        });
        if (!ok) return;
        button.disabled = true;
        try {
          const result = await source.confirmSpa(pkg.purchasedPackageId);
          pkg.remainingSessions = result.remainingSessions;
          if (result.remainingSessions === 0) pkg.state = 'USED_UP';
          toast.success(sp('done', { count: result.remainingSessions }));
        } catch (err) {
          showError(err);
        } finally {
          if (request === spaRequest) show();
        }
      }
      show();
    } catch (err) {
      showError(err);
    }
  }

  const confirm = () =>
    run(async () => {
      if (!current?.canCheckIn) return;
      const { member } = current;
      try {
        await source.checkIn(member.memberId);
        toast.success(t('staff.checkin.doneIn', { name: member.fullName }));
        reset();
      } catch (err) {
        showError(err);
        // State changed meanwhile (another desk, package expired...): show the fresh checks.
        if (err.status === 409) {
          current = await source.eligibility({ memberId: member.memberId });
          renderResult(current, handlers());
          loadSpa(current);
        }
      }
      refreshSide();
    });

  // Exit of the member on screen, or of the member typed / scanned in the box.
  const exit = () =>
    run(async () => {
      let memberId = current?.member.memberId;
      let name = current?.member.fullName;
      if (!memberId) {
        const query = readScan();
        if (!query) return;
        const found = query.memberId ? { member: { memberId: query.memberId } } : await source.eligibility(query);
        memberId = found.member.memberId;
        name = found.member.fullName || formatMemberCode(memberId);
      }
      await source.checkOut(memberId);
      toast.success(t('staff.checkin.doneOut', { name }));
      reset();
      refreshSide();
    });

  $('#scan-form').addEventListener('submit', (e) => {
    e.preventDefault();
    lookup();
  });
  $('#exit-btn').addEventListener('click', () => {
    current = null;
    exit();
  });
  // ---- Camera mode ----
  // The camera gives the same text as the USB scanner, so the rest of the check-in is unchanged.
  const CAMERA_KEY = 'fitlife.checkin.camera'; // 'on' when the Receptionist left the camera on
  const SAME_CODE_MS = 3000;
  const cameraButton = $('#camera-btn');
  let cameraOn = false;
  let lastCode = '';
  let lastSeenAt = 0;

  function onCameraCode(code) {
    const now = Date.now();
    // A phone held in front of the camera is read again and again: only the first reading counts.
    const sameAsBefore = code === lastCode && now - lastSeenAt < SAME_CODE_MS;
    lastCode = code;
    lastSeenAt = now;
    // Paused while a member is on screen: the Receptionist checks them in (Enter) or cancels (Esc) first.
    if (sameAsBefore || busy || current) {
      return;
    }
    input.value = code;
    lookup();
  }

  const scanner = createCameraScanner({
    video: $('#camera-video'),
    onCode: onCameraCode,
    onStatus: (key) => {
      $('#camera-status').textContent = t(`staff.checkin.camera.${key}`);
    },
  });

  function setCamera(on) {
    cameraOn = on;
    localStorage.setItem(CAMERA_KEY, on ? 'on' : 'off');
    $('#camera').hidden = !on;
    cameraButton.setAttribute('aria-pressed', String(on));
    if (on) {
      cameraButton.textContent = t('staff.checkin.camera.turnOff');
      scanner.start();
    } else {
      cameraButton.textContent = t('staff.checkin.camera.turnOn');
      scanner.stop();
      input.focus();
    }
  }

  cameraButton.addEventListener('click', () => setCamera(!cameraOn));
  // The webcam is free while the page is in a hidden tab.
  document.addEventListener('visibilitychange', () => {
    if (!cameraOn) {
      return;
    }
    if (document.hidden) {
      scanner.stop();
    } else {
      scanner.start();
    }
  });
  // Turn the camera on again without a permission prompt when it was left on and is already allowed.
  if (localStorage.getItem(CAMERA_KEY) === 'on') {
    cameraAlreadyAllowed().then((allowed) => {
      if (allowed) {
        setCamera(true);
      }
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F2') {
      e.preventDefault();
      input.focus();
      input.select();
    } else if (e.key === 'Escape' && current) {
      reset();
    }
  });

  input.focus();
  refreshSide();
  setInterval(refreshSide, REFRESH_MS);
}
