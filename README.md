# Student Grade Manager

A lightweight student gradebook built with HTML, CSS, and vanilla JavaScript. No build step or external JavaScript libraries are required. Student records and the theme preference are stored in this browser's `localStorage`; records are not sent to a server.

## Open the app

1. Open `index.html` directly in a modern browser, or open this folder in VS Code and use a local static-file server if you prefer.
2. On first run, the app loads the included 70 fictional sample students so the grade table and dashboard are populated immediately. Download the matching [sample-students.csv](./sample-students.csv) from the roster.
3. Add a student using a unique student ID, name, valid email address, and marks from 0 to 100.
4. Use the roster search, grade/status filters, sorting, and Edit/Delete actions to manage records.
5. Refresh the browser to confirm records are retained. Use the theme control in the header to switch themes; its preference is retained too.

The sample roster is only seeded when there are no saved records. Existing records are preserved; the three earlier `DEMO-001` through `DEMO-003` example records are replaced with the larger sample roster. Clearing all records saves an empty roster and does not reload the sample data.

## Deploy with Azure DevOps

The repository includes an Azure Pipelines definition in [azure-pipelines.yml](./azure-pipelines.yml). It deploys the static files directly to Azure Static Web Apps whenever changes are pushed to `main`; there is no build step.

1. Create an Azure Static Web App in the Azure portal. This project has no API or build output, so use `/` for the app location and leave the API and output locations empty if prompted.
2. Copy the Static Web App deployment token from its deployment-management page.
3. In Azure DevOps, create a pipeline for the repository and select the existing `azure-pipelines.yml` file.
4. Add a secret pipeline variable named `AZURE_STATIC_WEB_APPS_API_TOKEN` with the deployment token's value.
5. Run the pipeline, or push a change to `main` to trigger it automatically.

The pipeline currently targets the `main` branch. Update the branch under `trigger` in `azure-pipelines.yml` if your default branch has a different name.

Student records and theme preferences remain in each browser's `localStorage`; deploying the app does not synchronize records between users or devices.

## Grade and pass rules

The grade is based on the average of Mathematics, Science, and English:

| Average | Grade |
| --- | --- |
| 90–100 | A+ |
| 80–89.99 | A |
| 70–79.99 | B |
| 60–69.99 | C |
| 50–59.99 | D |
| Below 50 | F |

A student passes only when **each** subject mark is at least 40, regardless of the letter grade.

## Data and validation

Student records use the `student-grade-manager.students.v1` localStorage key. The theme preference uses `student-grade-manager.theme.v1`. Malformed saved student data is reported and excluded rather than being silently treated as valid records. Clearing records or deleting a student requires confirmation.

Required fields, duplicate IDs (case-insensitive), email format, and subject mark ranges are validated before saving. Dashboard averages and grades are calculated from the saved marks.
