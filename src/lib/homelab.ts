import { getCollection, type CollectionEntry } from 'astro:content';

export type Adr = CollectionEntry<'adrs'>;
export type PostMortem = CollectionEntry<'postMortems'>;

// written by scripts/fetch-homelab-docs.mjs; absent until it has run
const sources = import.meta.glob<{ repo: string; branch: string; sha: string }>(
  '../data/homelab-source.json',
  { eager: true, import: 'default' },
);
const source = Object.values(sources)[0];

export const HOMELAB_REPO = source?.repo ?? 'Bemesko/homelab';
export const HOMELAB_URL = `https://github.com/${HOMELAB_REPO}`;
/** file of a document at the commit it was built from, or on main when unknown */
export const sourceUrl = (path: string) =>
  `${HOMELAB_URL}/blob/${source?.sha ?? source?.branch ?? 'main'}/${path}`;

/** "accepted; app secrets evolved to…" → "accepted" */
export const statusKind = (status: string) => status.split(/[;,.(\s]/)[0].toLowerCase();

export async function getAdrs(): Promise<Adr[]> {
  const all = await getCollection('adrs');
  return all.sort((a, b) => a.data.number.localeCompare(b.data.number));
}

export async function getPostMortems(): Promise<PostMortem[]> {
  const all = await getCollection('postMortems');
  return all.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const formatDate = (d: Date) => d.toISOString().slice(0, 10);
