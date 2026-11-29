// Runs the Next dev server and the job worker together (dev convenience).
import { spawn } from 'node:child_process';
const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', shell: true });
const procs = [run('pnpm', ['dev']), run('pnpm', ['jobs'])];
process.on('SIGINT', () => procs.forEach((p) => p.kill('SIGINT')));
