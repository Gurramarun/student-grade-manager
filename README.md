# Student Grade Manager

A full-stack student gradebook that keeps the existing HTML/CSS/JavaScript interface and adds account-based access, a Node.js API, and PostgreSQL persistence. Each teacher account has its own roster. New accounts start with the fictional sample class; existing records saved by the earlier browser-only version are imported when creating an account.

## Technology stack

- **Frontend:** HTML, CSS, vanilla JavaScript
- **API:** Node.js 22+, Express 5
- **Database:** PostgreSQL 16+, with versioned SQL migrations
- **Authentication:** bcrypt password hashing and server-side sessions stored in PostgreSQL
- **Containers:** Docker, Docker Compose, and Nginx reverse proxy
- **Automation:** GitHub Actions CI with PostgreSQL-backed API tests

The browser stores only the display theme. Student records are read and written through the authenticated API. Every student query is scoped to the signed-in account.

## Run locally with Docker

Install Docker Desktop and start it, then run these commands from the repository folder in PowerShell:

```powershell
docker compose up --build
```

Open `http://localhost:8080`, create an account, and use the gradebook. The local Compose stack starts PostgreSQL, runs database migrations, starts the API, and places Nginx in front of the app. New accounts receive the fictional sample roster; records from the earlier browser-only app are imported during account creation when available.

Stop the stack with `Ctrl+C`, or run:

```powershell
docker compose down
```

To delete the local database and its saved records as well:

```powershell
docker compose down --volumes
```

The Compose database password and session secret are for local development only. Do not reuse them in AWS.

## Run the API without containers

Node.js 22 or later and a reachable PostgreSQL database are required.

```powershell
npm ci
Copy-Item .env.example .env
```

Edit `.env` with a local PostgreSQL connection string and a session secret of at least 32 characters. Then run:

```powershell
npm run db:migrate
npm start
```

The API listens on port `3000` by default. `GET /api/healthz` checks that the process is running; `GET /api/readyz` also checks the database connection.

## Tests and checks

```powershell
npm run check
npm test
```

The unit tests run without PostgreSQL. To run the database-backed API test, start the Compose stack and set the test connection string in the same PowerShell window:

```powershell
$env:TEST_DATABASE_URL = "postgres://gradebook:local-development-only@localhost:5432/gradebook"
npm test
Remove-Item Env:TEST_DATABASE_URL
```

GitHub Actions runs the syntax checks, migrations, and database-backed API tests against a temporary PostgreSQL service on pushes and pull requests.

## API overview

All student operations require a signed-in session:

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account and initialize its roster |
| `POST` | `/api/auth/login` | Sign in |
| `POST` | `/api/auth/logout` | Sign out |
| `GET` | `/api/auth/me` | Get the current account |
| `GET` | `/api/students` | List the signed-in account’s students |
| `POST` | `/api/students` | Add a student |
| `PUT` | `/api/students/:id` | Update a student |
| `DELETE` | `/api/students/:id` | Delete a student |
| `DELETE` | `/api/students` | Clear the signed-in account’s roster |

## Security notes

- Passwords are hashed; they are never stored as plain text.
- Session cookies are HTTP-only and same-site. Production mode also marks them secure, so production must use HTTPS.
- Student records are scoped to their owner in database queries, and the database enforces per-account student ID uniqueness.
- Do not commit `.env` files, AWS credentials, real student data, or production secrets.
- Sample roster entries are fictional. Use synthetic data for demonstrations unless the organization has approved the handling of real student data.

## AWS deployment status

The application code, Docker setup, and CI are the code-first stage. AWS EC2/RDS deployment, HTTPS termination, production IAM roles, CloudWatch alarms, and cost alerts are **not configured by this change**.

The repository still contains the previous static S3/CloudFront deployment workflow in [deploy-aws.yml](./.github/workflows/deploy-aws.yml), which deploys only static files. Do not merge this full-stack version to `main` while that workflow is active: it would publish a frontend that expects an API without deploying the API. Replace or disable that workflow during the AWS EC2 cutover.

The next AWS phase should provision a small EC2 host, a private RDS PostgreSQL database, an ECR repository, least-privilege IAM/SSM deployment access, HTTPS for a domain, CloudWatch logging/alarms, and AWS budget alerts. The existing [CloudFormation template](./infra/hosting.yaml) describes the older S3/CloudFront hosting setup and will need a separate EC2/RDS design for that phase.
