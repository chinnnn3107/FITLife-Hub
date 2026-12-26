const { defineConfig } = require('cypress');
const resetData = require('./scripts/reset-data');
const testData = require('./scripts/test-data');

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
          testData.tasks.tokenClear(); // the new data may reuse the ids of the old accounts
          return null;
        },
        ...testData.tasks,
      });
      return config;
    },
  },
});
