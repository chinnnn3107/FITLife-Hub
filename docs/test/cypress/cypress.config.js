const { defineConfig } = require('cypress');
const resetData = require('./scripts/reset-data');
const serverTasks = require('./scripts/server-task');
const { aiModel } = require('./scripts/fake-ai-model');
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
