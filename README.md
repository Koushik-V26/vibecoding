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

`src/data/green_services.json` contains **exactly 35 synthetic service records** distributed across six Visakhapatnam localities (`MVP Colony`, `Seethammadhara`, `Madhurawada`, `Gajuwaka`, `Dwaraka Nagar`, `Pendurthi`):

| Category | Count | ID Prefix | Category-Specific Fields |
| :--- | :---: | :---: | :--- |
| Recycling Points | 15 | `REC-001` – `REC-015` | `acceptedMaterials`, `dropOffType`, `requiresSorting`, `bulkDropOffAvailable` |
| Composting Hubs | 10 | `CMP-001` – `CMP-010` | `acceptedOrganicWaste`, `compostingMethod`, `dropOffType`, `requiresPreSegregation` |
| Public Parks | 10 | `PRK-001` – `PRK-010` | `amenities`, `facilities`, `shadedAreas`, `trailSurface`, `familyFriendly`, `entryFeeType` |
| **Total** | **35** | — | — |

| Locality | Recycling Points | Composting Hubs | Public Parks | Total |
| :--- | :---: | :---: | :---: | :---: |
| MVP Colony | 3 | 2 | 2 | 7 |
| Seethammadhara | 3 | 2 | 2 | 7 |
| Madhurawada | 3 | 2 | 2 | 7 |
| Gajuwaka | 2 | 2 | 1 | 5 |
| Dwaraka Nagar | 2 | 1 | 2 | 5 |
| Pendurthi | 2 | 1 | 1 | 4 |
| **Total** | **15** | **10** | **10** | **35** |

`src/data/locality_map.json` defines symmetric, qualitative nearby-locality relationships across all six areas to support nearby-area alternatives in later phases without inventing distances, travel times, or coordinates.

## Installation

```bash
npm install
```

Copy `.env.example` to `.env.local` only when configuring an LLM provider in a future phase. No API keys are needed for Phase 1.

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
