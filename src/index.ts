import LibrePad from './core/LibrePad.js';

if (typeof window !== 'undefined') {
  (window as Window & { LibrePad?: typeof LibrePad }).LibrePad = LibrePad;
}

export default LibrePad;
