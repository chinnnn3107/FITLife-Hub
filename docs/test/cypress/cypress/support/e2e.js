import 'cypress-mochawesome-reporter/register';
import './commands';

// The API allows 300 requests a minute and IP. A report page sends about 15, so wait when the next test could run out.
afterEach(() => {
  cy.request({ url: '/api/v1/branches', failOnStatusCode: false, log: false }).then(({ headers }) => {
    const [, remaining, reset] = /remaining=(\d+), reset=(\d+)/.exec(headers.ratelimit) || [null, 300, 0];
    if (Number(remaining) < 120) cy.wait((Number(reset) + 1) * 1000);
  });
});
