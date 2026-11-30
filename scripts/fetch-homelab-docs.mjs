// Pull the ADRs and post mortems of Bemesko/homelab into src/content/homelab/ so
// the site can publish them under /homelab. The homelab repo stays the source of
// truth: the output is git-ignored and rebuilt on every deploy.
//
//   node scripts/fetch-homelab-docs.mjs
//   HOMELAB_DIR=../homelab node scripts/fetch-homelab-docs.mjs   # use a local checkout
//
// Unlike fetch-posts.mjs this one fails the build when it cannot get the docs:
// a red deploy is better than publishing an empty /homelab.
//
// What it does to each file (the homelab's markdown is written for GitHub):
//   - ADRs have no front matter, only a "- **Status:**" list under the H1, so
//     title/number/status/date are lifted into front matter;
//   - post mortems get their H1 lifted into front matter as the title;
//   - relative links between ADRs become /homelab/adr/<slug>/ links, other
//     relative links point at the file on GitHub, "owner/repo#N" becomes a link;
//   - "<placeholder>" text outside code is escaped so it is not read as a tag.
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'Bemesko/homelab';
const BRANCH = 'main';
const GITHUB = `https://github.com/${REPO}`;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'src/content/homelab');
const SOURCE_JSON = path.join(ROOT, 'src/data/homelab-source.json');
// links inside the markdown are not rewritten by Astro, so bake the base path in
const BASE = (process.env.BASE_PATH || '/').replace(/\/+$/, '');

const KINDS = [
  { dir: 'docs/adr', out: 'adr', pattern: /^\d{3}-.+\.md$/ },
  { dir: 'docs/post-mortem', out: 'post-mortem', pattern: /^\d{4}-\d{2}-\d{2}-.+\.md$/ },
];

// tags that are meant as HTML; any other <word> outside code is a placeholder
const HTML_TAGS = new Set(
  `a b br code details div em hr i img kbd li ol p pre span strong sub summary sup table tbody
   td th thead tr ul blockquote h1 h2 h3 h4 h5 h6`.split(/\s+/),
);

const git = (args, cwd) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();

async function getSource() {
  if (process.env.HOMELAB_DIR) {
    const dir = path.resolve(process.env.HOMELAB_DIR);
    return { dir, sha: git(['rev-parse', 'HEAD'], dir), cleanup: async () => {} };
  }
  const dir = await mkdtemp(path.join(tmpdir(), 'homelab-'));
  const url = process.env.HOMELAB_URL || `${GITHUB}.git`;
  git([
    'clone',
    '--quiet',
    '--depth',
    '1',
    '--branch',
    BRANCH,
    '--filter=blob:none',
    '--sparse',
    url,
    dir,
  ]);
  git(['sparse-checkout', 'set', ...KINDS.map((k) => k.dir)], dir);
  return {
    dir,
    sha: git(['rev-parse', 'HEAD'], dir),
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

/** Apply `fn` to the parts of a line that are not inline code. */
const outsideCode = (line, fn) =>
  line
    .split(/(`+[^`]*?`+)/)
    .map((part, i) => (i % 2 === 1 ? part : fn(part)))
    .join('');

/** Where a relative link found in docs/<kind>/ ends up on the site or on GitHub. */
function rewriteLink(target, fromDir) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) return target;
  const [file, hash] = target.split('#');
  const repoPath = path.posix.normalize(path.posix.join(fromDir, file));
  const m = repoPath.match(/^docs\/adr\/(\d{3}-.+)\.md$/);
  if (m) return `${BASE}/homelab/adr/${m[1]}/${hash ? `#${hash}` : ''}`;
  const pm = repoPath.match(/^docs\/post-mortem\/(.+)\.md$/);
  if (pm) return `${BASE}/homelab/post-mortem/${pm[1]}/${hash ? `#${hash}` : ''}`;
  return `${GITHUB}/blob/${BRANCH}/${repoPath}${hash ? `#${hash}` : ''}`;
}

function transformLine(line, fromDir) {
  // relative links first: the link syntax is outside inline code, so do it per part
  return outsideCode(line, (part) =>
    part
      .replace(/\]\(([^)\s]+)\)/g, (_, target) => `](${rewriteLink(target, fromDir)})`)
      // "owner/repo#123" outside of a link becomes an issue link
      .replace(
        /(^|[\s(])([\w.-]+\/[\w.-]+)#(\d+)(?![\w\]])/g,
        (_, pre, repo, n) => `${pre}[${repo}#${n}](https://github.com/${repo}/issues/${n})`,
      )
      // a bare "#42" is an issue of the homelab itself
      .replace(/(^|[\s(])#(\d+)(?![\w\]])/g, (_, pre, n) => `${pre}[#${n}](${GITHUB}/issues/${n})`)
      // "<placeholder>" that is not an HTML tag, an autolink or a comment
      .replace(/<(\/?)([A-Za-z][\w-]*)([^<>\n]*)>/g, (all, slash, name, rest) => {
        if (HTML_TAGS.has(name.toLowerCase())) return all;
        if (!slash && /^:/.test(rest)) return all; // <https://…> autolink
        if (!slash && /^@/.test(rest)) return all;
        return all.replace('<', '&lt;').replace(/>$/, '&gt;');
      }),
  );
}

function transformBody(body, fromDir) {
  const out = [];
  let fence = null;
  for (const line of body.split('\n')) {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      out.push(line);
    } else {
      out.push(fence ? line : transformLine(line, fromDir));
    }
  }
  // an <img> run into its neighbours would not be parsed as HTML: isolate it
  return out
    .flatMap((l) => (/^\s*<img\b/.test(l) ? ['', l, ''] : [l]))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

const fm = (data) =>
  `---\n${Object.entries(data)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`) // JSON is valid YAML
    .join('\n')}\n---\n\n`;

function convertAdr(file, text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const h1 = lines.findIndex((l) => /^# /.test(l));
  const m = h1 >= 0 && lines[h1].match(/^# (\d{3}) [—–-] (.+)$/);
  if (!m) throw new Error(`${file}: expected "# NNN — Title" as the first heading`);
  const [, number, title] = m;
  const rest = [];
  const meta = {};
  let inMeta = true;
  for (const l of lines.slice(h1 + 1)) {
    const mm = inMeta && l.match(/^- \*\*(Status|Date):\*\*\s*(.+)$/);
    if (mm) {
      meta[mm[1].toLowerCase()] = mm[2].trim();
      continue;
    }
    if (inMeta && l.trim() !== '' && !/^- \*\*Updates:\*\*/.test(l)) inMeta = false;
    rest.push(l);
  }
  if (!meta.status || !meta.date) throw new Error(`${file}: missing Status or Date`);
  if (!file.startsWith(`${number}-`)) throw new Error(`${file}: heading says ${number}`);
  // the status is shown as plain text: "[004](004-ksops.md)" becomes "ADR 004"
  const status = meta.status
    .replace(/\[(\d{3})\]\([^)]*\)/g, 'ADR $1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*`]/g, '');
  return (
    fm({ number, title, status, date: meta.date }) +
    transformBody(rest.join('\n').trim(), 'docs/adr') +
    '\n'
  );
}

function convertPostMortem(file, text) {
  const t = text.replace(/\r\n/g, '\n');
  const m = t.match(/^---\n([\s\S]*?)\n---\n/);
  const data = {};
  for (const l of (m?.[1] ?? '').split('\n')) {
    const kv = l.match(/^(\w+):\s*(.*)$/);
    if (kv) data[kv[1]] = kv[2].replace(/^["']|["']$/g, '');
  }
  const body = t.slice(m ? m[0].length : 0);
  const h1 = body.match(/^\s*# (.+)$/m);
  if (!h1) throw new Error(`${file}: no H1 to use as the title`);
  const date = data.date || file.slice(0, 10);
  const rest = body.replace(h1[0], '').trim();
  return (
    fm({
      title: h1[1].trim(),
      date,
      author: data.author ?? '',
      status: data.status ?? 'published',
    }) +
    transformBody(rest, 'docs/post-mortem') +
    '\n'
  );
}

async function main() {
  const src = await getSource();
  try {
    await rm(path.join(OUT), { recursive: true, force: true });
    const counts = {};
    for (const kind of KINDS) {
      const files = (await readdir(path.join(src.dir, kind.dir)).catch(() => []))
        .filter((f) => kind.pattern.test(f))
        .sort();
      if (files.length === 0) throw new Error(`no documents found in ${kind.dir}`);
      await mkdir(path.join(OUT, kind.out), { recursive: true });
      for (const file of files) {
        const text = await readFile(path.join(src.dir, kind.dir, file), 'utf8');
        const md = kind.out === 'adr' ? convertAdr(file, text) : convertPostMortem(file, text);
        await writeFile(path.join(OUT, kind.out, file), md);
      }
      counts[kind.out] = files.length;
    }
    await mkdir(path.dirname(SOURCE_JSON), { recursive: true });
    await writeFile(
      SOURCE_JSON,
      `${JSON.stringify({ repo: REPO, branch: BRANCH, sha: src.sha }, null, 2)}\n`,
    );
    console.log(
      `homelab docs: ${counts.adr} ADRs, ${counts['post-mortem']} post mortems from ${REPO}@${src.sha.slice(0, 7)}`,
    );
  } finally {
    await src.cleanup();
  }
}

main().catch((err) => {
  console.error(`homelab docs: ${err.message}`);
  process.exit(1);
});
