import { runAll } from './harness.js';
import './suite.js';
import './answer-srs-suite.js';
import './content-suite.js';
import './engine-suite.js';
import './game-suite.js';
import './avatar-suite.js';

console.log('Brădut – Tests (Node)\n');
const { failed } = await runAll();
process.exit(failed.length ? 1 : 0);
