// UC 2.19 View PT ratings: the PT sees their own, a Branch Manager the PTs of the branch, the Admin every branch.
// Each scenario uses new PTs so that the counts and averages are exact.
// Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.19-xx).
import { PT, COACH, freshCoach, STAFF, BRANCH, offsetOf, month, visitAs, api, newMember, newPt, appointment, pastSlot } from './pt';

const MY_RATINGS = '/pages/staff/ratings.html';
const MANAGEMENT = '/pages/management/pt.html';

// The value of the KPI card whose label is exactly the text.
const kpi = (label) => cy.contains('#kpis .stat__label', new RegExp(`^${label}$`)).siblings('.stat__value');

// A completed session of the PT rated by a new member (yields { appointmentId, date, member }).
function rated(pt, rating, from = -6, to = -1) {
  return newMember().then((m) =>
    pastSlot(pt, from, to).then((s) =>
      appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: pt.id, date: s.date, timeSlotId: s.timeSlotId, outcome: 'Completed', rating }).then((a) => ({
        appointmentId: a.appointmentId,
        date: s.date,
        member: m.fullName,
      })),
    ),
  );
}

// Management screen with the "Year" period, so that a session of the last days is inside it.
function openManagement(email) {
  visitAs(email, MANAGEMENT);
  cy.get('#scope-branch option').should('have.length.greaterThan', 1);
  cy.get('button[data-period="year"]').click().should('have.attr', 'aria-pressed', 'true');
}

describe('UC 2.19 View PT ratings', () => {
  freshCoach();

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.19-01 (TC-UC2.19-01) the PT sees the average, the distribution and each rating of the month', () => {
    newPt().then((pt) => {
      rated(pt, 5).then((first) => {
        const d = offsetOf(first.date);
        rated(pt, 3, d, d).then((second) => {
          visitAs(pt.email, MY_RATINGS);
          cy.get('#month').select(month(first.date));
          kpi('Average rating').should('have.text', '4.0 / 5');
          kpi('Sessions taught').should('have.text', '2');
          kpi('Ratings').should('have.text', '2');
          cy.contains('#dist .dist-row', '5★').find('b').should('have.text', '1');
          cy.contains('#dist .dist-row', '3★').find('b').should('have.text', '1');
          cy.contains('#dist .dist-row', '1★').find('b').should('have.text', '0');
          cy.get('#list tbody tr').should('have.length', 2);
          cy.contains('#list tr', `BK-${first.appointmentId}`).should('contain', first.member).find('[aria-label="5 out of 5 stars"]').should('exist');
          cy.contains('#list tr', `BK-${second.appointmentId}`).should('contain', second.member).find('[aria-label="3 out of 5 stars"]').should('exist');
        });
      });
    });
  });

  it('ST-UC2.19-02 (TC-UC2.19-02) the Branch Manager sees only the PTs of their branch', () => {
    newPt({ branchId: 1 }).then((own) => {
      newPt({ branchId: 2 }).then((other) => {
        rated(own, 4).then((a) => {
          rated(other, 2).then((b) => {
            openManagement(STAFF.manager1);
            cy.get('#scope-branch').should('be.disabled').find('option:selected').should('have.text', BRANCH[1]);
            cy.contains('#ratings tr', `BK-${a.appointmentId}`).should('contain', own.name).find('[aria-label="4 out of 5 stars"]').should('exist');
            cy.get('#ratings').should('not.contain', `BK-${b.appointmentId}`).and('not.contain', other.name);
            cy.contains('#analysis tr', own.name).should('contain', '4.0 ★');
            cy.get('#analysis').should('not.contain', other.name);
          });
        });
      });
    });
  });

  it('ST-UC2.19-03 (TC-UC2.19-03) the Admin sees every branch and can filter one branch', () => {
    newPt({ branchId: 1 }).then((pt1) => {
      newPt({ branchId: 2 }).then((pt2) => {
        rated(pt1, 5).then((a) => {
          rated(pt2, 1).then((b) => {
            openManagement(STAFF.admin);
            cy.get('#scope-branch').should('not.be.disabled').and('have.value', '');
            cy.get('#ratings').should('contain', `BK-${a.appointmentId}`).and('contain', `BK-${b.appointmentId}`);
            cy.get('#scope-branch').select(BRANCH[2]);
            cy.contains('#ratings tr', `BK-${b.appointmentId}`).should('contain', pt2.name);
            cy.get('#ratings').should('not.contain', `BK-${a.appointmentId}`);
            cy.contains('#analysis tr', pt2.name).should('contain', '1.0 ★');
            cy.get('#analysis').should('not.contain', pt1.name);
          });
        });
      });
    });
  });

  it('ST-UC2.19-04 (TC-UC2.19-04) without ratings the screens show the empty message', () => {
    newPt().then((pt) => {
      // A completed session that was not rated is not a rating.
      newMember().then((m) =>
        pastSlot(pt).then((s) => appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: pt.id, date: s.date, timeSlotId: s.timeSlotId, outcome: 'Completed' })),
      );
      visitAs(pt.email, MY_RATINGS);
      cy.get('#list').should('contain', 'No ratings this month.');
      kpi('Average rating').should('have.text', '—');
      kpi('Ratings').should('have.text', '0');
      api(pt.email, 'GET', '/pt-ratings').its('body.data').should('have.length', 0);
      // A period far ahead has no rating for the Admin either.
      api(STAFF.admin, 'GET', '/pt-ratings?from=2030-01-01&to=2030-01-31').then((res) => {
        expect(res.status).to.eq(200);
        expect(res.body.data).to.have.length(0);
      });
    });
  });

  it('ST-UC2.19-05 (TC-UC2.19-05) a PT or a manager cannot read outside their scope', () => {
    newPt().then((pt) => {
      rated(COACH, 5, -25, -1).then(() => {
        api(pt.email, 'GET', `/pt-ratings?trainerId=${COACH.id}`).its('status').should('eq', 403);
        // Without a filter the PT gets only their own ratings.
        api(pt.email, 'GET', '/pt-ratings').its('body.data').should('have.length', 0);
      });
      api(STAFF.manager1, 'GET', '/pt-ratings?branchId=2').its('status').should('eq', 403);
      api(STAFF.manager2, 'GET', '/pt-ratings').then((res) => {
        expect(res.status).to.eq(200);
        res.body.data.forEach((r) => expect(r.branch.branchId).to.eq(2));
      });
    });
  });

  it('ST-UC2.19-06 (TC-UC2.19-06) other roles and calls without a token are refused', () => {
    newMember().then((m) => {
      api(m.email, 'GET', '/pt-ratings').its('status').should('eq', 403);
    });
    api(STAFF.receptionist1, 'GET', '/pt-ratings').its('status').should('eq', 403);
    api(STAFF.instructor, 'GET', '/pt-ratings').its('status').should('eq', 403);
    api(null, 'GET', '/pt-ratings').its('status').should('eq', 401);
  });
});
