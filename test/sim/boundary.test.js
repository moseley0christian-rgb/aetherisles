import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, it } from 'node:test';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

/**
 * @param {string} dir
 * @returns {string[]}
 */
function jsFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...jsFiles(path));
    else if (name.endsWith('.js')) out.push(path);
  }
  return out;
}

const forbidden = [
  { name: 'three import', re: /\b(?:from|import|require)\s*\(?\s*['"]three['"]/ },
  { name: 'aura-kit import', re: /aura-kit/ },
  { name: 'document', re: /\bdocument\b/ },
  { name: 'window', re: /\bwindow\b/ },
  { name: 'canvas', re: /\bcanvas\b/ },
  { name: 'Math.random', re: /Math\.random\b/ },
  { name: 'Date.now', re: /Date\.now\b/ },
  { name: 'performance.now', re: /performance\.now\b/ },
  { name: 'requestAnimationFrame', re: /\brequestAnimationFrame\b/ },
];

describe('sim boundary', () => {
  it('scans every sim js file and rejects renderer, DOM, and wall-clock calls', () => {
    const files = jsFiles(join(root, 'sim'));
    assert.ok(files.length > 0);
    const hits = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const rule of forbidden) {
        if (rule.re.test(text)) hits.push(`${file} matches ${rule.name}`);
      }
    }
    assert.deepEqual(hits, []);
  });

  it('package.json is ESM, has the node test script, and does not depend on Three.js', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    assert.equal(pkg.type, 'module');
    assert.equal(pkg.scripts.test, 'node --test test/sim/*.test.js');
    assert.equal(pkg.dependencies, undefined);
    assert.equal(pkg.devDependencies, undefined);
  });

  it('the sim workflow runs npm test on Node 22 and does not fetch unpkg', () => {
    const yml = readFileSync(join(root, '.github/workflows/sim.yml'), 'utf8');
    assert.match(yml, /pull_request:/);
    assert.match(yml, /push:/);
    assert.match(yml, /- main/);
    assert.match(yml, /node-version:\s*22/);
    assert.match(yml, /npm test/);
    assert.doesNotMatch(yml, /unpkg/);
    assert.doesNotMatch(yml, /three/);
  });
});
