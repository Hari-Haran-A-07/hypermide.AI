# HYPERMIND AI — Day 5: Agent Orchestration Architecture

## Overview

Day 5 implements the **HYPERMIND Agent Ecosystem** — a multi-agent orchestration
system built on the existing NestJS backend. A central orchestrator coordinates
7 specialised sub-agents to execute complex tasks through structured workflows.

## Architecture

```
USER REQUEST
  → Intent Analysis
  → Task Planning (break into sub-tasks)
  → Agent Selection (via AgentRegistry)
  → Task Delegation (parallel / sequential)
  → Agent Execution (each sub-agent runs)
  → Result Collection
  → Verification (VerificationAgent reviews)
  → Final Response (unified output)
```

## Sub-Agents

| Agent | Type | Risk Tier | Default Model | Key Capabilities |
|-------|------|-----------|---------------|------------------|
| Research Agent | RESEARCH | 1 | gemini-2.5-pro | web_search, summarization, fact_verification |
| Coding Agent | CODING | 3 | claude-3-5-sonnet | code_generation, debugging, code_review, testing |
| Cinema Agent | CINEMA | 2 | gpt-4o | story_development, screenplay, storyboard_planning |
| Creative Studio Agent | CREATIVE | 2 | gpt-4o | creative_concepts, visual_design, animation_planning |
| Data Analysis Agent | DATA_ANALYSIS | 2 | gpt-4o | data_processing, statistical_analysis, visualization |
| Security Agent | SECURITY | 1 | claude-3-5-sonnet | vulnerability_scan, input_validation, permission_audit |
| Verification Agent | VERIFICATION | 1 | gemini-2.5-pro | output_review, fact_checking, quality_assessment |

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | /api/v1/agents | List registered agents with capabilities |
| GET | /api/v1/agents/stats | Dashboard statistics |
| GET | /api/v1/agents/activity | Orchestration activity feed |
| POST | /api/v1/agents/tasks | Create a new agent task |
| GET | /api/v1/agents/tasks | List user's tasks (paginated) |
| GET | /api/v1/agents/tasks/:id | Task detail with execution logs |
| POST | /api/v1/agents/tasks/:id/approve | Approve high-risk task |
| POST | /api/v1/agents/tasks/:id/cancel | Cancel a task |

## Task Lifecycle

```
PENDING → PLANNED → ASSIGNED → RUNNING → COMPLETED
                                       → FAILED
                               WAITING (approval needed)
                               CANCELLED
```

## Key Files

### Backend (apps/api/src/)
- `modules/agents/agent-orchestrator.service.ts` — Central orchestrator
- `modules/agents/agents.controller.ts` — REST API endpoints
- `modules/agents/agents.module.ts` — NestJS module
- `modules/agents/types/index.ts` — Shared type definitions
- `modules/agents/dto/create-agent-task.dto.ts` — Request validation
- `modules/agents/sub-agents/base-agent.ts` — Abstract base class
- `modules/agents/sub-agents/agent-registry.ts` — Agent registration
- `modules/agents/sub-agents/research.agent.ts` — Research agent
- `modules/agents/sub-agents/coding.agent.ts` — Coding agent
- `modules/agents/sub-agents/cinema.agent.ts` — Cinema agent
- `modules/agents/sub-agents/creative.agent.ts` — Creative studio agent
- `modules/agents/sub-agents/data-analysis.agent.ts` — Data analysis agent
- `modules/agents/sub-agents/security.agent.ts` — Security agent
- `modules/agents/sub-agents/verification.agent.ts` — Verification agent

### Frontend (apps/web/)
- `app/(workspace)/agents/page.tsx` — Agent dashboard (API-integrated)
- `lib/api/agents-client.ts` — API client for agent endpoints

### Tests (apps/api/test/)
- `agent-registry.spec.ts` — Registry unit tests
- `sub-agents.spec.ts` — Sub-agent execution tests
- `agent-types.spec.ts` — Type enum tests

## Environment Variables

No new environment variables required for Day 5. The system uses:
- `DATABASE_URL` — PostgreSQL with pgvector
- `REDIS_URL` — Redis for task queue
- `JWT_ACCESS_SECRET` — JWT authentication
- `OPENAI_API_KEY` — Optional: for AI-powered agent execution
- `ANTHROPIC_API_KEY` — Optional: for Claude-based agents
- `GOOGLE_AI_API_KEY` — Optional: for Gemini-based agents

## Running Locally (Windows)

```powershell
cd "c:\Users\User\OneDrive\Attachments\Desktop\hyper mind AI"

# Install dependencies
pnpm install --recursive

# Generate Prisma client
npx prisma generate --schema=prisma/schema.prisma

# Run database migrations
npx prisma migrate dev --schema=prisma/schema.prisma

# Start API
cd apps/api; pnpm start:dev

# Start Frontend (new terminal)
cd apps/web; pnpm dev

# Run tests
cd apps/api; pnpm test
```

## Day 6 Recommendations

1. **AI-Powered Agent Execution** — Connect agents to AiService for real
   LLM-powered task processing instead of framework stubs
2. **Task Queue Worker** — Replace `setImmediate` with a proper Redis/Bull
   queue consumer for production reliability
3. **WebSocket Live Updates** — Wire frontend to Socket.io for real-time
   task status updates on the dashboard
4. **Agent Memory** — Integrate MemoryService for persistent agent context
   across sessions
5. **Custom Agent Builder** — Allow users to define new agents via the UI
6. **Cost Tracking Dashboard** — Surface model usage costs per agent
7. **Cinema Pipeline** — Integrate video generation APIs for Cinema Agent
