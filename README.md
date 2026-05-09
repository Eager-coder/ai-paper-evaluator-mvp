# AI Paper Evaluator — MVP Prototype

## Overview
AI-Assisted Written Paper Evaluator: a platform that scores academic papers against rubrics using AI, generating criterion-specific scores and personalized feedback for instructors.

## Quick Start

### Prerequisites
- Node.js >= 18
- npm

### Setup
```bash
# Install all dependencies (backend + frontend)
npm run setup

# Optional but recommended: set a strong JWT secret
export JWT_SECRET="replace-with-a-strong-random-secret"

# Start both servers (backend on :3001, frontend on :5173)
npm run dev
```

Then open http://localhost:5173 in your browser.

### Demo Account
- Email: `instructor@demo.com`
- Password: `demo123`

## Project Structure
```
mvp/
├── backend/           # Express API server
│   ├── server.js      # Entry point
│   ├── db.js          # SQLite database
│   ├── middleware/     # JWT auth middleware
│   ├── routes/        # API routes
│   └── services/      # Scoring engine, text extraction
├── frontend/          # React + Vite SPA
│   └── src/
│       ├── pages/     # Login, Upload, Dashboard, Detail
│       └── api.js     # API client
├── sample-papers/     # Test documents
└── data/              # SQLite DB + uploads (created at runtime)
```

## Core Workflow
1. **Login** → Instructor signs in
2. **Rubrics** → Create/edit grading rubrics and criteria
3. **Upload** → Upload a single paper or a batch (up to 10 files) and select a rubric
4. **Score** → AI scoring engine evaluates the paper criterion by criterion
5. **Review** → View score breakdown with evidence and feedback
6. **Override** → Override any score with justification (creates audit trail)
7. **Export** → Download evaluation report as CSV or JSON

## Tech Stack
- **Backend:** Node.js, Express, SQLite (better-sqlite3), JWT
- **Frontend:** React 18, Vite, React Router
- **Scoring:** Rule-based mock engine (simulates LLM evaluation)

## API Endpoints
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /api/auth/register | Register new instructor |
| POST | /api/auth/login | Login |
| GET | /api/rubrics | List rubrics |
| POST | /api/rubrics | Create rubric with criteria |
| PUT | /api/rubrics/:id | Update rubric and criteria |
| POST | /api/rubrics/:id/duplicate | Duplicate rubric |
| DELETE | /api/rubrics/:id | Delete rubric (if unused) |
| POST | /api/submissions | Upload paper |
| POST | /api/submissions/batch | Upload up to 10 papers in one request |
| POST | /api/submissions/:id/score | Trigger scoring |
| GET | /api/submissions | List submissions |
| GET | /api/submissions/:id | Submission detail + scores |
| PATCH | /api/submissions/:subId/scores/:scoreId/override | Override score |
| DELETE | /api/submissions/:id | Delete submission |
| GET | /api/reports/:id/export?format=csv | Export report |

## Test Commands
```bash
# Run smoke tests
npm test

# Run tests with coverage
npm run test:coverage
```

## Known MVP Limitations
- Batch upload is supported in UI and API, but background queue orchestration is not implemented.
- Batch auto-scoring runs sequentially in the request flow, so large batches may take longer.
- Image-only/scanned PDFs are rejected because OCR is out of current scope.
- Reliability target (99% with retries) is partial; failed submissions are marked as `FAILED` and require manual retry.
- Built-in rubric templates are editable only after duplication into user-owned rubrics.
