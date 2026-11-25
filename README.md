# HYPERMIND — Universal AI Ecosystem 🧠⚡

<div align="center">

![HYPERMIND Banner](https://img.shields.io/badge/HYPERMIND-Universal%20AI%20Ecosystem-7C65F6?style=for-the-badge&logo=openai&logoColor=white)

[![Next.js](https://img.shields.io/badge/Next.js-14+-black?style=flat-square&logo=next.js)](https://nextjs.org)
[![NestJS](https://img.shields.io/badge/NestJS-10+-E0234E?style=flat-square&logo=nestjs)](https://nestjs.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-5+-3178C6?style=flat-square&logo=typescript)](https://typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16+-4169E1?style=flat-square&logo=postgresql)](https://postgresql.org)
[![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)

**ONE PLATFORM. MULTIPLE INTELLIGENCE. INFINITE POSSIBILITIES.**

[Live Demo](https://hypermind.ai) · [Documentation](./docs) · [Architecture](./docs/04_HYPERMIND_SYSTEM_ARCHITECTURE.md)

</div>

---

## ✨ What is HYPERMIND?

HYPERMIND is a **next-generation universal AI workspace** that unifies the world's most powerful AI models into a single, coherent, production-grade platform.

Instead of switching between ChatGPT, Claude, Gemini, and specialized tools — HYPERMIND brings everything together in one place with **intelligent routing, multi-agent orchestration, long-term memory, and a beautiful workspace UI**.

### 🎯 Core Capabilities

| System | Description | Status |
|--------|-------------|--------|
| 🗣️ **HYPERMIND CHAT** | Multi-model streaming chat with auto-routing | ✅ MVP |
| 🔬 **HYPERMIND RESEARCH** | Deep web research with citations | ✅ MVP |
| 💻 **HYPERMIND CODE** | AI-powered coding with Monaco editor | ✅ MVP |
| 👁️ **HYPERMIND VISION** | Image & document understanding | ✅ MVP |
| 📄 **HYPERMIND DOCUMENTS** | PDF/file Q&A with vector search | ✅ MVP |
| 🤖 **HYPERMIND AGENTS** | 9 specialized AI agents with HITL | ✅ MVP |
| 🧠 **HYPERMIND MEMORY** | Persistent user memory with pgvector | ✅ MVP |
| 🎙️ **HYPERMIND VOICE** | Text-to-speech AI responses | ✅ MVP |
| 🎓 **HYPERMIND LEARNING** | Adaptive AI tutoring | 🔜 v2 |
| 🎨 **HYPERMIND CREATIVE STUDIO** | AI design & image generation | 🔜 v2 |
| 🎬 **HYPERMIND VIDEO** | Video understanding & generation | 🔜 v2 |
| 🧭 **HYPERMIND ROUTER** | Intelligent model selection engine | ✅ Core |

---

## 🏗️ Architecture

```
hypermind/
├── apps/
│   ├── web/          # Next.js 14+ Frontend (App Router)
│   └── api/          # NestJS 10+ Backend (Modular Monolith)
├── packages/
│   ├── shared-types/ # TypeScript contracts shared across apps
│   └── ai-providers/ # Multi-provider AI adapter library
├── prisma/
│   └── schema.prisma # PostgreSQL 16 + pgvector schema (17 entities)
└── docs/             # 20 engineering architecture documents
```

### Tech Stack

**Frontend:** Next.js 14, React 18, TypeScript 5, Tailwind CSS, shadcn/ui, Framer Motion  
**Backend:** NestJS 10, Node.js 20 LTS, Prisma ORM  
**Database:** PostgreSQL 16 + pgvector (HNSW indexing), Redis 7  
**AI Providers:** OpenAI, Anthropic, Google Gemini, DeepSeek  
**Storage:** Cloudflare R2 (zero egress fees)  
**Deployment:** Vercel (frontend) + Railway (backend)  
**Monorepo:** Turborepo + pnpm workspaces  

---

## 🚀 Getting Started

### Prerequisites

- Node.js 20 LTS
- pnpm 9+
- PostgreSQL 16
- Redis 7

### Installation

```bash
# Clone the repo
git clone https://github.com/Hari-Haran-A-07/hypermide.AI.git
cd hypermide.AI

# Install dependencies
pnpm install

# Set up environment
cp .env.example .env
# Fill in your API keys in .env

# Set up database
pnpm prisma migrate dev
pnpm prisma generate

# Start development servers
pnpm dev
```

### Environment Variables

```env
# Database
DATABASE_URL="postgresql://user:password@localhost:5432/hypermind"
REDIS_URL="redis://localhost:6379"

# Auth
JWT_ACCESS_SECRET="your-access-secret"
JWT_REFRESH_SECRET="your-refresh-secret"

# AI Providers
OPENAI_API_KEY="sk-..."
ANTHROPIC_API_KEY="sk-ant-..."
GOOGLE_AI_API_KEY="AIza..."
DEEPSEEK_API_KEY="sk-..."

# Storage
R2_ACCOUNT_ID="your-cloudflare-account-id"
R2_ACCESS_KEY_ID="your-r2-access-key"
R2_SECRET_ACCESS_KEY="your-r2-secret"
R2_BUCKET_NAME="hypermind-files"
R2_PUBLIC_URL="https://files.yourdomain.com"

# Frontend
NEXTAUTH_SECRET="your-nextauth-secret"
NEXTAUTH_URL="http://localhost:3000"
NEXT_PUBLIC_API_URL="http://localhost:4000"
```

---

## 🤖 AI Model Support

| Provider | Models | Context | Use Case |
|----------|--------|---------|----------|
| **OpenAI** | GPT-4o, GPT-4o-mini, o1, o3 | 128K–200K | General, reasoning |
| **Anthropic** | Claude 3.5 Sonnet, Haiku, Opus 4 | 200K | Coding, analysis |
| **Google** | Gemini 2.0 Flash, 2.5 Pro | 1M | Long context, free tier |
| **DeepSeek** | DeepSeek V3, R1 | 64K | Cost-efficient |

### Intelligent Routing

HYPERMIND automatically routes your query to the **best model for the task**:

- Simple questions → Gemini Flash or DeepSeek (~$0.0002/query)
- Complex coding → Claude 3.5 Sonnet (~$0.005/query)  
- Deep reasoning → o1 or Claude Opus (~$0.03/query)
- Long documents → Gemini 2.5 Pro (1M context)

---

## 🛡️ Security

- **Authentication:** NextAuth.js v5, Argon2id password hashing, JWT rotation
- **Authorization:** Role-based access control (Free/Pro/BYOK/Team)
- **LLM Security:** Prompt injection protection, XML boundary isolation, canary tokens
- **Data:** AES-256-GCM field encryption, TLS 1.3, GDPR-compliant deletion
- **Infrastructure:** Cloudflare WAF, rate limiting, CSRF protection

---

## 📊 Cost Analysis

| Users | Monthly Cost | Revenue (20% Pro @ $19) | Profit |
|-------|-------------|--------------------------|--------|
| 100 | $256 | $380 | **+$124** |
| 1,000 | $2,238 | $3,800 | **+$1,562** |
| 10,000 | $21,523 | $38,000 | **+$16,477** |
| 100,000 | $213,584 | $380,000 | **+$166,416** |

Break-even at just **6.28% conversion** from free to paid tier.

---

## 📚 Documentation

All 20 engineering architecture documents are in [`/docs`](./docs):

| Document | Description |
|----------|-------------|
| [01 - Product Vision](./docs/01_HYPERMIND_PRODUCT_VISION.md) | Mission, 12 systems, differentiation |
| [04 - System Architecture](./docs/04_HYPERMIND_SYSTEM_ARCHITECTURE.md) | 9-layer architecture, diagrams |
| [07 - AI Intelligence](./docs/07_HYPERMIND_AI_INTELLIGENCE_ARCHITECTURE.md) | Routing, intent classification |
| [10 - Database Design](./docs/10_HYPERMIND_DATABASE_DESIGN.md) | Schema, pgvector, 17 entities |
| [11 - Security](./docs/11_HYPERMIND_SECURITY_ARCHITECTURE.md) | 7-layer defense-in-depth |
| [18 - Roadmap](./docs/18_HYPERMIND_TEN_DAY_DEVELOPMENT_ROADMAP.md) | 10-day build plan |

---

## 🗺️ Roadmap

- [x] Day 1: Research, Architecture & Engineering Blueprint (20 docs, 593KB)
- [x] Day 2: Frontend Foundation (Next.js 14, design system, workspace shell)
- [x] Day 3: Backend & Database (NestJS, Prisma, PostgreSQL, Redis)
- [x] Day 4: AI Provider Integration (5 providers, streaming, routing)
- [ ] Day 5: Document Intelligence & RAG (PDF, pgvector search)
- [ ] Day 6: Agent Orchestration (9 agents, DAG planner, HITL)
- [ ] Day 7: Research & Voice (web search, TTS)
- [ ] Day 8: Testing & Security hardening
- [ ] Day 9: Performance optimization & monitoring
- [ ] Day 10: Production deployment (Vercel + Railway)

---

## 🤝 Contributing

HYPERMIND is currently in active development. Contributions welcome after v1.0 release.

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.

---

<div align="center">

**Built with ❤️ by Hari-Haran-A-07**

*HYPERMIND — ONE PLATFORM. MULTIPLE INTELLIGENCE. INFINITE POSSIBILITIES.*

</div>
