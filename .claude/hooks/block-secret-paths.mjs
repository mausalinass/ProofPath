// PreToolUse guard: refuses shell commands that name private key, certificate or environment files.
// A second barrier only. It does not replace keeping secrets out of the workspace.
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const secretPath = /\.(?:pem|pfx|p12|dpapi|recovery-key)\b|key-protection-password|[\\/]\.proofpath[\\/]credentials|[\\/]RecoveryKeys\b|(?:^|[\s'"=\\/<])\.env(?!\.example)(?:\.[\w-]+)?(?=$|[\s'";|&)>])/i;

/** Tells whether a shell command names a file that may hold secrets. */
export function namesSecretPath(command) {
  return secretPath.test(command);
}

/** Reads the hook payload from standard input and blocks the call with exit code 2 when needed. */
async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const command = JSON.parse(raw).tool_input?.command ?? '';
  if (!namesSecretPath(command)) return;
  console.error('Blocked: this command names a private key, certificate or environment file.');
  process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
