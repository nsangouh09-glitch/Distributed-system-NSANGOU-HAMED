import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function fileExists(relativePath) {
  try { await access(path.join(repositoryRoot, relativePath), constants.F_OK); return true; } catch { return false; }
}

describe('Feature 4 — observability stack', () => {
  it('provides Docker Compose observability services', async () => {
    const composePath = path.join(repositoryRoot, 'docker-compose.yml');
    await access(composePath, constants.R_OK);
    const compose = await readFile(composePath, 'utf8');
    assert.match(compose, /prometheus:/);
    assert.match(compose, /grafana:/);
  });
  it('provides a Prometheus scrape configuration', async () => {
    const prometheusPath = path.join(repositoryRoot, 'prometheus', 'prometheus.yml');
    await access(prometheusPath, constants.R_OK);
    const prometheus = await readFile(prometheusPath, 'utf8');
    assert.match(prometheus, /scrape_configs:/);
  });
  it('provides a Grafana provisioning data source', async () => {
    const datasourcePath = path.join(repositoryRoot, 'grafana', 'provisioning', 'datasources', 'datasource.yml');
    await access(datasourcePath, constants.R_OK);
    const datasource = await readFile(datasourcePath, 'utf8');
    assert.match(datasource, /prometheus/i);
  });
  it('uses no placeholder Grafana credentials', async () => {
    if (!(await fileExists('docker-compose.yml'))) return;
    const compose = await readFile(path.join(repositoryRoot, 'docker-compose.yml'), 'utf8');
    assert.doesNotMatch(compose, /GF_SECURITY_ADMIN_PASSWORD=admin/i);
  });
});
