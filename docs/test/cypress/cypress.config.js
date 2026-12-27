const { defineConfig } = require('cypress');
const resetData = require('./scripts/reset-data');
const serverTasks = require('./scripts/server-task');
const { aiModel } = require('./scripts/fake-ai-model');
const { resetLinks } = require('./scripts/server-log');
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
    // A computer with little free memory needs more than the default 4 seconds for a page of data.
    defaultCommandTimeout: 10000,
    specPattern: 'cypress/e2e/**/*.cy.js',
    setupNodeEvents(on, config) {
      require('cypress-mochawesome-reporter/plugin')(on);
      on('task', {
        ...serverTasks,
        aiModel,
        resetData() {
          resetData(true);
          testData.tasks.tokenClear(); // the new data may reuse the ids of the old accounts
          return null;
        },
        resetLinks(email) {
          return resetLinks(email);
        },
        ...testData.tasks, // PT booking specs
      });
      return config;
    },
  },
});
