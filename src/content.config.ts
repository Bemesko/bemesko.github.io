import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const projects = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    year: z.number().int(),
    role: z.string(),
    team: z.string().optional(),
    /** company where the work happened, shown in the project metadata */
    company: z.string().optional(),
    stack: z.array(z.string()).default([]),
    /** short label shown in project lists, e.g. "azure · networking" */
    area: z.string(),
    featured: z.boolean().default(false),
    order: z.number().default(100),
    draft: z.boolean().default(false),
    /** key in src/data/diagrams.ts, shown with the project on the home page */
    diagram: z.string().optional(),
    star: z
      .object({
        situation: z.string(),
        task: z.string(),
        action: z.string(),
        result: z.string(),
      })
      .optional(),
  }),
});

// ADRs and post mortems of Bemesko/homelab, pulled into src/content/homelab/ by
// scripts/fetch-homelab-docs.mjs (git-ignored: run `npm run docs` first)
const adrs = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/homelab/adr' }),
  schema: z.object({
    /** three digits, as in the file name */
    number: z.string(),
    title: z.string(),
    /** free text: "accepted" or "accepted; app secrets evolved to KSOPS in …" */
    status: z.string(),
    date: z.coerce.date(),
  }),
});

const postMortems = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/homelab/post-mortem' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    author: z.string().default(''),
    status: z.string().default('published'),
  }),
});

export const collections = { projects, adrs, postMortems };
