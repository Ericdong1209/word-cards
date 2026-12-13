// One-process entry point: the sandbox blocks the child-process spawning that
// `node --test` uses, so import every test file into a single runner process.
import './fsrs.test.mjs';
import './grading.test.mjs';
import './queue.test.mjs';
import './storage.test.mjs';
import './vocab.test.mjs';
