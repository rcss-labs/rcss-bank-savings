import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Dialog } from './Dialog';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Edit goal
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Rename"
        closeLabel="Close"
        footer={<button type="button">Save</button>}
      >
        <p>Body text</p>
      </Dialog>
    </>
  );
}

describe('Dialog', () => {
  it('opens as a modal, closes on Escape, and returns focus', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Edit goal' });
    expect(screen.queryByRole('dialog')).toBeNull();

    await userEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Rename' });
    expect(dialog).toHaveTextContent('Body text');
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('closes from the close button', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit goal' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('puts the content in a scrolling body, apart from the head and the footer', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit goal' }));
    const body = screen.getByText('Body text').parentElement;
    expect(body?.className).toMatch(/body/);
    expect(body).not.toContainElement(screen.getByRole('button', { name: 'Save' }));
    expect(body).not.toContainElement(screen.getByRole('heading', { name: 'Rename' }));
  });

  // Layout is not computed in jsdom, so the rules are read from the stylesheet.
  describe('stylesheet', () => {
    const css = readFileSync(`${import.meta.dirname}/Dialog.module.css`, 'utf8');
    const wide = css.slice(css.indexOf('@media (min-width: 720px)'));
    const rule = (source: string, selector: string) =>
      new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(source)?.[1] ?? '';

    it('centres the panel from 720px', () => {
      expect(rule(wide, '.dialog')).toMatch(/margin:\s*auto/);
    });

    it('sizes the desktop panel to its content from 720px', () => {
      expect(rule(wide, '.dialog')).toMatch(/block-size:\s*fit-content/);
    });

    it('makes the body the scroll container so the footer stays pinned on phones', () => {
      expect(rule(css, '.body')).toMatch(/overflow-block:\s*auto|overflow-y:\s*auto/);
      expect(rule(css, '.body')).toMatch(/min-block-size:\s*0/);
      expect(rule(css, '.panel')).toMatch(/block-size:\s*100%/);
    });

    it('keeps a footer confirm bar inside the panel', () => {
      expect(css).toMatch(/\.dialog \.foot > div\s*\{[^}]*position:\s*static/);
    });

    it('caps the panel to the dynamic viewport', () => {
      expect(rule(css, '.panel')).toMatch(/100dvh/);
    });
  });
});
