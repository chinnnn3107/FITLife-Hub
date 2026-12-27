# PA5: Transition Phase, Final Release

**Course:** Introduction to Software Engineering (CSC13002), class 24C01  
**Project:** FITLife: Web-Based Fitness Center Management System  
**Due date:** 27/12/2026  
**Presentation:** 29/12/2026  
**Assignment brief:** [PA5-24C01.pdf](PA5-24C01.pdf)

## Deliverables

The links point to the files as they were at the release tag `sprint-6`. Later versions are in [`docs/`](https://github.com/chinnnn3107/FITLife-Hub/tree/main/docs).

| Requirement | Deliverable |
| --- | --- |
| a. Implementation | [Release sprint-6](https://github.com/chinnnn3107/FITLife-Hub/releases/tag/sprint-6)<br>[GitHub repository](https://github.com/chinnnn3107/FITLife-Hub)<br>[Installation and run guide](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/README.md) |
| b. Test cases, test execution and report | [FITLife_Test_Cases_v1.1.xlsx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/test/FITLife_Test_Cases_v1.1.xlsx)<br>[FITLife_Test_Report_v1.1.xlsx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/test/FITLife_Test_Report_v1.1.xlsx)<br>[FITLife_Test_Plan_v1.2.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/test/FITLife_Test_Plan_v1.2.docx)<br>[Evidence of the test runs](https://github.com/chinnnn3107/FITLife-Hub/tree/sprint-6/docs/test/evidence) |
| c.1 Automated unit testing | [Unit testing agent](https://github.com/chinnnn3107/FITLife-Hub/tree/sprint-6/src/server/tests/agent)<br>[Generated unit tests](https://github.com/chinnnn3107/FITLife-Hub/tree/sprint-6/src/server/tests/generated)<br>[Guide of the unit tests](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/src/server/tests/README.md) |
| c.2 Automated system testing | [Cypress project](https://github.com/chinnnn3107/FITLife-Hub/tree/sprint-6/docs/test/cypress)<br>[FITLife_Feature_Scenario_Mapping.xlsx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/test/FITLife_Feature_Scenario_Mapping.xlsx)<br>[FITLife_Cypress_Report.html](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/test/reports/FITLife_Cypress_Report.html) |
| c.3 Code coverage | [FITLife_Coverage_Report.html](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/test/reports/FITLife_Coverage_Report.html) |
| c.4 Automated testing report | [FITLife_Automated_Testing_Report_v1.0.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/test/FITLife_Automated_Testing_Report_v1.0.docx) |
| d. Project execution and tracking | Tracked on the team's Jira board and in this repository<br>[FITLife_Software_Development_Plan_v1.2.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/management/FITLife_Software_Development_Plan_v1.2.docx) |
| e. Weekly reports | [FITLife_Report_Week_9.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/management/weekly_reports/FITLife_Report_Week_9.docx)<br>[FITLife_Report_Week_10.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/management/weekly_reports/FITLife_Report_Week_10.docx)<br>[FITLife_Report_Week_11.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/management/weekly_reports/FITLife_Report_Week_11.docx)<br>[FITLife_Report_Week_12.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/management/weekly_reports/FITLife_Report_Week_12.docx) |
| f. Project presentation | [FITLife_Project_Presentation v1.0.pptx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/pa/PA5/slides/FITLife_Project_Presentation%20v1.0.pptx) |

## Updated project documents

| Document | File |
| --- | --- |
| Vision Document | [FITLife_Vision_Document_v1.2.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/requirements/FITLife_Vision_Document_v1.2.docx) |
| Use-Case Specification | [FITLife_Use_Case_Specification_v1.3.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/requirements/FITLife_Use_Case_Specification_v1.3.docx) |
| Software Architecture Document | [FITLife_Software_Architecture_Document_v1.2.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/analysis%20and%20design/FITLife_Software_Architecture_Document_v1.2.docx) |
| API Contract Specification | [FITLife_API_Contract_Specification_v1.2.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/analysis%20and%20design/FITLife_API_Contract_Specification_v1.2.docx) |
| Conceptual and Logical Design | [FITLife_Conceptual_And_Logical_Design_v1.2.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/analysis%20and%20design/FITLife_Conceptual_And_Logical_Design_v1.2.docx) |
| Tools Setup Documentation | [FITLife_Tools_Setup_Documentation_v1.1.docx](https://github.com/chinnnn3107/FITLife-Hub/blob/sprint-6/docs/management/FITLife_Tools_Setup_Documentation_v1.1.docx) |

## Run the automated tests

Install the application first (see the installation and run guide).

| Tests | Folder | Command |
| --- | --- | --- |
| Unit tests with coverage | `src/server` | `npm run test:coverage` |
| Unit testing agent | `src/server` | `npm run test:agent -- all` |
| System tests (Cypress) | `docs/test/cypress` | `npm run cy:run` |
| System tests with coverage | `docs/test/cypress` | `npm run cy:coverage` |
