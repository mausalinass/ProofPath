import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { namesSecretPath } from '../.claude/hooks/block-secret-paths.mjs';

test('commands naming keys, certificates or environment files are recognized', () => {
  for (const command of ['cat .env', 'type "C:\\work\\.env"', 'cat ./.env.local', 'cat ~/Downloads/app.private-key.pem',
    'cp cert.pfx /tmp', 'ls RecoveryKeys/x ; cat a/RecoveryKeys/key', 'grep x <.env'])
    assert.equal(namesSecretPath(command), true, command);
});
test('ordinary commands and the public example file are allowed', () => {
  for (const command of ['git status', 'cat .env.example', 'node -e "process.env.HOME"', 'cat src/environment.ts', 'npm test'])
    assert.equal(namesSecretPath(command), false, command);
});
test('the hook exits with code 2 only for a blocked command', () => {
  const run = command => spawnSync(process.execPath, ['.claude/hooks/block-secret-paths.mjs'],
    { cwd: new URL('../', import.meta.url), input: JSON.stringify({ tool_input: { command } }) }).status;
  assert.equal(run('cat .env'), 2);
  assert.equal(run('git status'), 0);
});
