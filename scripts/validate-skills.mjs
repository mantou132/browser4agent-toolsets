// Validates skills/*/SKILL.md frontmatter and verifies declared toolsets exist in toolsets/.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';

const isToolset = (file) => /\.[cm]?[jt]s$/.test(file);
const moduleName = (content) => content.match(/@module\s+(.+)/)?.[1].trim();
const stripQuotes = (value) => value.trim().replace(/^["']|["']$/g, '');

const toolsetFiles = (await readdir('toolsets')).filter(isToolset);
const validModules = new Set(
  await Promise.all(toolsetFiles.map(async (file) => moduleName(await readFile(`toolsets/${file}`, 'utf8')))),
);

if (!existsSync('skills')) {
  console.log('No skills/ directory found.');
  process.exit(0);
}

const dirs = (await readdir('skills', { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

let failed = false;

for (const dir of dirs) {
  let skillFailed = false;
  const skillPath = `skills/${dir}/SKILL.md`;
  if (!existsSync(skillPath)) {
    console.error(`✗ ${dir}: missing SKILL.md`);
    failed = true;
    continue;
  }

  const content = await readFile(skillPath, 'utf8');
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) {
    console.error(`✗ ${skillPath}: missing YAML frontmatter`);
    failed = true;
    continue;
  }

  const fm = fmMatch[1];
  const rawName = fm.match(/^name:\s*(.+)$/m)?.[1];
  const name = rawName ? stripQuotes(rawName) : '';
  const hasDesc = /^description:\s*\S+/m.test(fm);
  const declaredToolsets = (fm.match(/^\s+toolsets:\s*(.+)$/m)?.[1] || '')
    .split(',')
    .map(stripQuotes)
    .filter(Boolean);

  if (!name || name !== dir || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
    console.error(
      `✗ ${skillPath}: frontmatter "name" (${name || 'missing'}) must match directory "${dir}" (lowercase kebab-case)`,
    );
    skillFailed = true;
  }
  if (!hasDesc) {
    console.error(`✗ ${skillPath}: missing frontmatter "description"`);
    skillFailed = true;
  }
  for (const ts of declaredToolsets) {
    if (!validModules.has(ts)) {
      console.error(`✗ ${skillPath}: declared toolset "${ts}" not found in toolsets/`);
      skillFailed = true;
    }
  }

  // Verify any --subscribe-toolset "<name>" command in the body matches a real toolset.
  for (const [, ref] of content.matchAll(/--subscribe-toolset\s+"([^"]+)"/g)) {
    if (!validModules.has(ref)) {
      console.error(`✗ ${skillPath}: --subscribe-toolset "${ref}" does not match any @module in toolsets/`);
      skillFailed = true;
    }
  }

  if (skillFailed) {
    failed = true;
  } else {
    console.log(`✓ ${skillPath} (toolsets: ${declaredToolsets.join(', ') || 'none'})`);
  }
}

if (!dirs.length) console.log('No skills found.');
if (failed) process.exit(1);
