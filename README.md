# Green Services Assistant (PS075)

Built for the **SPIRIT 2027 Vibe Coding Competition at ANITS**.

## Project Objective

Green Services Assistant (PS075) is an AI-powered civic discovery tool designed to help residents find suitable local **recycling points**, **composting hubs**, and **accessible parks** across six Visakhapatnam localities based on waste requirements, preferred days, operating hours, and accessibility needs.

> **Current Status: Phase 1 Complete (Foundation & Local Dataset)**  
> This phase establishes the project scaffold, TypeScript domain models, synthetic dataset, qualitative locality relationships, Zod validation schemas, and Vitest dataset integrity tests. The frontend dashboard, AI agent, LLM integration, and matching/planning tools are intentionally deferred to later phases.

## Synthetic Dataset Disclaimer

**All green-service records in `src/data/green_services.json` and locality relationships in `src/data/locality_map.json` are strictly fictional (synthetic).**

- Every record carries `"isSynthetic": true` and an explicit synthetic label.
- Records do **not** represent verified real-world facilities.
- No fabricated street addresses, phone numbers, emails, websites, ratings, review counts, verification badges, GPS coordinates, distances, or travel times are included.

## Technology Stack

- **Next.js** (App Router)
- **React**
- **TypeScript** (`strict: true`)
- **Tailwind CSS** (v4 via `@tailwindcss/postcss`)
- **Zod** (v4 schema validation)
- **Vitest** (dataset and validation tests)

## Folder Structure

```text
green-services-assistant/
├── public/
├── src/
│   ├── app/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   ├── data/
│   │   ├── green_services.json
│   │   └── locality_map.json
│   ├── lib/
│   │   ├── validation/
│   │   │   ├── schemas.ts
│   │   │   └── validateDataset.ts
│   │   └── utils/
│   │       └── dataset.ts
│   └── types/
│       └── services.ts
├── tests/
│   └── dataset.test.ts
├── .env.example
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── README.md
├── tsconfig.json
└── vitest.config.mts
```

## Dataset Categories & Locality Coverage

`src/data/green_services.json` contains **exactly 70 synthetic service records** distributed across six Visakhapatnam localities (`MVP Colony`, `Seethammadhara`, `Madhurawada`, `Gajuwaka`, `Dwaraka Nagar`, `Pendurthi`):

| Category | Count | ID Prefix | Category-Specific Fields |
| :--- | :---: | :---: | :--- |
| Recycling Points | 40 | `REC-001` – `REC-040` | `acceptedMaterials`, `dropOffType`, `requiresSorting`, `bulkDropOffAvailable` |
| Composting Hubs | 15 | `CMP-001` – `CMP-015` | `acceptedOrganicWaste`, `compostingMethod`, `dropOffType`, `requiresPreSegregation` |
| Public Parks | 15 | `PRK-001` – `PRK-015` | `amenities`, `facilities`, `shadedAreas`, `trailSurface`, `familyFriendly`, `entryFeeType` |
| **Total** | **70** | — | — |

| Locality | Recycling Points | Composting Hubs | Public Parks | Total |
| :--- | :---: | :---: | :---: | :---: |
| MVP Colony | 7 | 3 | 3 | 13 |
| Seethammadhara | 7 | 3 | 3 | 13 |
| Madhurawada | 7 | 3 | 3 | 13 |
| Gajuwaka | 6 | 3 | 2 | 11 |
| Dwaraka Nagar | 7 | 2 | 2 | 11 |
| Pendurthi | 6 | 1 | 2 | 9 |
| **Total** | **40** | **15** | **15** | **70** |

`src/data/locality_map.json` defines symmetric, qualitative nearby-locality relationships across all six areas to support nearby-area alternatives in later phases without inventing distances, travel times, or coordinates.

## Installation

```bash
npm install
```

## LLM Provider Configuration

**Groq** is the default primary AI provider (`openai/gpt-oss-120b`, endpoint `https://api.groq.com/openai/v1/chat/completions`), with **OpenRouter** retained optionally when explicitly selected (`LLM_PROVIDER=openrouter`).

Copy `.env.example` to `.env.local` and configure your key locally (never commit `.env.local`):

```env
LLM_PROVIDER=groq
GROQ_API_KEY=<your-groq-api-key>
GROQ_MODEL=openai/gpt-oss-120b
```

Optional OpenRouter configuration (only active when explicitly requested):

```env
LLM_PROVIDER=openrouter
OPENROUTER_API_KEY=<your-openrouter-api-key>
OPENROUTER_MODEL=openai/gpt-oss-120b
```

When no API key is configured or the provider is unavailable, the application safely falls back to **Local Demo Mode — AI not connected** using deterministic local tools.

## Available Commands

### Start the development server

```bash
npm run dev
```

### Run dataset validation tests

```bash
npm run validate:dataset
```

### Run all tests

```bash
npm test
```

### Type-check TypeScript

```bash
npm run typecheck
```

### Production build

```bash
npm run build
```
