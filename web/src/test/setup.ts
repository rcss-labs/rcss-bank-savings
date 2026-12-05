import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { takeUnmatched } from './mockApi';
import { clearViewportListeners, setViewport } from './viewport';

// jsdom lacks the dialog methods on some versions.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
}
if (!HTMLDialogElement.prototype.close) {
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

beforeEach(() => {
  setViewport('desktop');
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  clearViewportListeners();
  const unmatched = takeUnmatched();
  if (unmatched.length > 0) {
    throw new Error(`mockApi: requests with no configured reply: ${unmatched.join(', ')}`);
  }
});
