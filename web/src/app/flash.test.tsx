import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useNavigate } from '@/lib/router';
import { renderScreen } from '@/test/render';
import { FlashProvider, useFlash } from './flash';
import { Shell } from './Shell';

function Controls() {
  const flash = useFlash();
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => flash.show('Saved')}>
        show only
      </button>
      <button type="button" onClick={() => navigate('/parent/next')}>
        go
      </button>
      <button type="button" onClick={() => navigate('/parent')}>
        back
      </button>
      <button
        type="button"
        onClick={() => {
          flash.show('Saved');
          navigate('/parent/next');
        }}
      >
        show and go
      </button>
    </>
  );
}

function renderShell() {
  return renderScreen(
    <FlashProvider>
      <Shell>
        <Controls />
      </Shell>
    </FlashProvider>,
    { path: '/parent' },
  );
}

describe('flash notice', () => {
  it('a notice shown without navigating is gone after the next navigation', async () => {
    const { user } = renderShell();
    await user.click(screen.getByRole('button', { name: 'show only' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'go' }));
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });

  it('a notice raised just before a navigation shows on the destination page, then clears', async () => {
    const { user } = renderShell();
    await user.click(screen.getByRole('button', { name: 'show and go' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'back' }));
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });
});
