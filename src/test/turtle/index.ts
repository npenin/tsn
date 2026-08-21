/**
 * Turtle Graphics Statement Plugins
 * 
 * Each command is a separate StatementPlugin that integrates
 * with the existing compiler architecture.
 */

// Movement commands
export { ForwardCommandPlugin, type ForwardStatement } from './forward.js';
export { BackwardCommandPlugin, type BackwardStatement } from './backward.js';
export { RightCommandPlugin, type RightStatement } from './right.js';
export { LeftCommandPlugin, type LeftStatement } from './left.js';

// Pen commands
export { PenUpCommandPlugin, type PenUpStatement } from './penup.js';
export { PenDownCommandPlugin, type PenDownStatement } from './pendown.js';
export { PenColorCommandPlugin, type PenColorStatement } from './pencolor.js';

// Position commands
export { HomeCommandPlugin, type HomeStatement } from './home.js';

// Control flow
export { RepeatCommandPlugin, type RepeatStatement } from './repeat.js';
