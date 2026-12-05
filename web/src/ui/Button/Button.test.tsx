import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('defaults to type button so it never submits a form by accident', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button');
  });

  it('is disabled and busy while pending', () => {
    render(<Button pending>Saving</Button>);
    const button = screen.getByRole('button', { name: 'Saving' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });

  it('does not fire onClick while pending', async () => {
    const onClick = vi.fn();
    render(
      <Button pending onClick={onClick}>
        Saving
      </Button>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Saving' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('fires onClick when idle and forwards className', async () => {
    const onClick = vi.fn();
    render(
      <Button className="extra" onClick={onClick}>
        Go
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Go' });
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(button).toHaveClass('extra');
  });

  it('keeps the width it had before going pending', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    spy.mockReturnValue({ width: 120 } as DOMRect);
    const { rerender } = render(<Button>Save</Button>);
    spy.mockReturnValue({ width: 150 } as DOMRect); // the pending label ("Saving") is wider
    rerender(<Button pending>Saving</Button>);
    expect(screen.getByRole('button', { name: 'Saving' }).style.minInlineSize).toBe('120px');
    spy.mockRestore();
  });
});
