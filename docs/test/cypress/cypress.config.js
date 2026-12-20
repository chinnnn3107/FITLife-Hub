const { defineConfig } = require('cypress');
const resetData = require('./scripts/reset-data');
const { resetLinks } = require('./scripts/server-log');

module.exports = defineConfig({
  reporter: 'cypress-mochawesome-reporter',
  reporterOptions: { reportDir: 'cypress/reports', embeddedScreenshots: true, inlineAssets: true, charts: true },
  video: false,
  e2e: {
    baseUrl: 'http://localhost:3000',
    // Desktop layout: under 1024px the portals hide the sidebar.
    viewportWidth: 1366,
    viewportHeight: 768,
    specPattern: 'cypress/e2e/**/*.cy.js',
    setupNodeEvents(on, config) {
      require('cypress-mochawesome-reporter/plugin')(on);
      on('task', {
        resetData() {
          resetData(true);
          return null;
        },
        resetLinks(email) {
          return resetLinks(email);
        },
      });
      return config;
    },
  },
});
